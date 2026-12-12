import { confirmRenewal, sendEmail, verifyRenewApproveToken } from "@/lib/apply";

function pageHtml(token: string, data: ReturnType<typeof verifyRenewApproveToken>) {
  if (!data) {
    return `<html><body style="font-family:sans-serif;text-align:center;padding:60px;">
      <h2>링크가 만료되었거나 유효하지 않습니다</h2></body></html>`;
  }
  return `<!DOCTYPE html><html lang="ko"><head><meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>재계약 승인 — ${data.contractNo}</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: 'Malgun Gothic', sans-serif; max-width: 460px; margin: 40px auto; padding: 0 16px; color: #3C332A; }
    table { width: 100%; border-collapse: collapse; margin: 16px 0; }
    th, td { border: 1px solid #ddd; padding: 8px; font-size: 14px; text-align: left; }
    th { background: #F5F1E8; width: 120px; }
    input[type=text] { width: 100%; padding: 10px; border: 1px solid #ccc; border-radius: 6px; font-size: 16px; }
    button { width: 100%; padding: 14px; margin-top: 16px; background: #7A9D7C; color: #fff; border: none; border-radius: 8px; font-size: 15px; font-weight: 700; cursor: pointer; }
    button:disabled { background: #B9C7BA; cursor: not-allowed; }
    #doneBox, #errorBox { display: none; text-align: center; padding: 36px 10px; }
    #doneBox .check { width: 84px; height: 84px; margin: 0 auto 20px; border-radius: 50%; background: #7A9D7C; display: flex; align-items: center; justify-content: center; }
    #doneBox .check svg { width: 46px; height: 46px; }
    #doneBox h1 { font-size: 24px; margin: 0 0 10px; }
    #doneBox p { font-size: 15px; color: #6B6155; line-height: 1.6; }
    #errorBox h2 { color: #C0564E; }
  </style></head><body>

  <div id="formBox">
    <h2>재계약 승인 — ${data.contractNo}</h2>
    <table>
      <tr><th>성명</th><td>${data.tenantName}</td></tr>
      <tr><th>이메일</th><td>${data.tenantEmail}</td></tr>
      <tr><th>현재 종료일</th><td>${data.currentEndDate}</td></tr>
      <tr><th>희망 종료일</th><td>${data.proposedEndDate}</td></tr>
    </table>
    <form id="approveForm">
      <label>최종 확정 종료일 (필요 시 수정)</label>
      <input type="text" id="finalEndDate" value="${data.proposedEndDate}" required>
      <button type="submit" id="approveBtn">✅ 재계약 승인 — 종료일 확정</button>
    </form>
  </div>

  <div id="doneBox">
    <div class="check"><svg viewBox="0 0 24 24" fill="none"><path d="M5 13l4 4L19 7" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg></div>
    <h1>승인 완료</h1>
    <p>새 종료일 <b id="doneEndDate"></b> 로 확정되어<br><span id="doneEmail"></span> 로 안내 메일을 발송했습니다.</p>
  </div>

  <div id="errorBox">
    <h2>처리 중 오류가 발생했습니다</h2>
    <pre id="errorDetail" style="white-space:pre-wrap;text-align:left;background:#F5F1E8;padding:10px;border-radius:6px;font-size:12px;"></pre>
    <button id="retryBtn">다시 시도</button>
  </div>

  <script>
    const token = ${JSON.stringify(token)};
    document.getElementById('approveForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const finalEndDate = document.getElementById('finalEndDate').value.trim();
      if (!finalEndDate) return;
      document.getElementById('approveBtn').disabled = true;
      document.getElementById('approveBtn').textContent = '처리 중...';
      try {
        const res = await fetch('/api/apply/renew-approve', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token, finalEndDate }),
        });
        const json = await res.json();
        if (res.ok && json.ok) {
          document.getElementById('formBox').style.display = 'none';
          document.getElementById('doneEndDate').textContent = json.finalEndDate;
          document.getElementById('doneEmail').textContent = json.email;
          document.getElementById('doneBox').style.display = 'block';
        } else {
          document.getElementById('errorDetail').textContent = json.error || ('오류 (status ' + res.status + ')');
          document.getElementById('errorBox').style.display = 'block';
        }
      } catch (err) {
        document.getElementById('errorDetail').textContent = String(err);
        document.getElementById('errorBox').style.display = 'block';
      }
    });
    document.getElementById('retryBtn').addEventListener('click', () => {
      document.getElementById('errorBox').style.display = 'none';
      document.getElementById('approveBtn').disabled = false;
      document.getElementById('approveBtn').textContent = '✅ 재계약 승인 — 종료일 확정';
    });
  </script>
  </body></html>`;
}

export async function GET(req: Request) {
  const token = new URL(req.url).searchParams.get("token") || "";
  const data = verifyRenewApproveToken(token);
  return new Response(pageHtml(token, data), {
    status: data ? 200 : 403,
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const token = String(body?.token || "");
  const finalEndDate = String(body?.finalEndDate || "").trim();
  const data = verifyRenewApproveToken(token);

  if (!data) {
    return Response.json({ ok: false, error: "링크가 만료되었거나 유효하지 않습니다." }, { status: 403 });
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(finalEndDate)) {
    return Response.json({ ok: false, error: "날짜 형식이 올바르지 않습니다 (예: 2027-06-30)." }, { status: 400 });
  }

  try {
    await confirmRenewal(data.contractNo, finalEndDate);

    await sendEmail({
      to: data.tenantEmail,
      subject: `[OASIS] 재계약이 확정되었습니다 (${data.contractNo})`,
      html: `<p>${data.tenantName}님, 재계약이 확정되었습니다.</p>
        <p>새 계약 종료일: <b>${finalEndDate}</b></p>
        <p>문의: 카카오톡 채널 또는 010-2356-8836</p>`,
    });

    return Response.json({ ok: true, email: data.tenantEmail, finalEndDate });
  } catch (err) {
    console.error(err);
    return Response.json({ ok: false, error: String(err) }, { status: 500 });
  }
}
