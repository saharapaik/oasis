import { sendEmail, updateTaxInvoiceStatus, verifyTaxInvoiceApproveToken } from "@/lib/apply";

function pageHtml(token: string, data: ReturnType<typeof verifyTaxInvoiceApproveToken>) {
  if (!data) {
    return `<html><body style="font-family:sans-serif;text-align:center;padding:60px;">
      <h2>링크가 만료되었거나 유효하지 않습니다</h2></body></html>`;
  }
  return `<!DOCTYPE html><html lang="ko"><head><meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>세금계산서 발급완료 처리 — ${data.contractNo}</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: 'Malgun Gothic', sans-serif; max-width: 420px; margin: 40px auto; padding: 0 16px; color: #3C332A; }
    table { width: 100%; border-collapse: collapse; margin: 16px 0; }
    th, td { border: 1px solid #ddd; padding: 8px; font-size: 14px; text-align: left; }
    th { background: #F5F1E8; width: 100px; }
    button { width: 100%; padding: 14px; margin-top: 16px; background: #7A9D7C; color: #fff; border: none; border-radius: 8px; font-size: 15px; font-weight: 700; cursor: pointer; }
    button:disabled { background: #B9C7BA; cursor: not-allowed; }
    #doneBox, #errorBox { display: none; text-align: center; padding: 30px 10px; }
    #doneBox .check { width: 72px; height: 72px; margin: 0 auto 16px; border-radius: 50%; background: #7A9D7C; display: flex; align-items: center; justify-content: center; }
    #doneBox .check svg { width: 40px; height: 40px; }
    #errorBox h2 { color: #C0564E; }
  </style></head><body>

  <div id="formBox">
    <h2>세금계산서 발급완료 처리</h2>
    <table>
      <tr><th>계약번호</th><td>${data.contractNo}</td></tr>
      <tr><th>상호</th><td>${data.companyName}</td></tr>
      <tr><th>이메일</th><td>${data.email}</td></tr>
    </table>
    <p>홈택스 등에서 세금계산서 발급을 완료했다면 아래 버튼을 눌러주세요.</p>
    <button id="approveBtn">✅ 발급완료 처리</button>
  </div>

  <div id="doneBox">
    <div class="check"><svg viewBox="0 0 24 24" fill="none"><path d="M5 13l4 4L19 7" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg></div>
    <h2>처리 완료</h2>
    <p><span id="doneEmail"></span> 로 발급완료 안내 메일을 발송했습니다.</p>
  </div>

  <div id="errorBox">
    <h2>처리 중 오류가 발생했습니다</h2>
    <pre id="errorDetail" style="white-space:pre-wrap;text-align:left;background:#F5F1E8;padding:10px;border-radius:6px;font-size:12px;"></pre>
    <button id="retryBtn">다시 시도</button>
  </div>

  <script>
    const token = ${JSON.stringify(token)};
    document.getElementById('approveBtn').addEventListener('click', async () => {
      const btn = document.getElementById('approveBtn');
      btn.disabled = true;
      btn.textContent = '처리 중...';
      try {
        const res = await fetch('/api/tax-invoice/approve', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token }),
        });
        const json = await res.json();
        if (res.ok && json.ok) {
          document.getElementById('formBox').style.display = 'none';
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
      const btn = document.getElementById('approveBtn');
      btn.disabled = false;
      btn.textContent = '✅ 발급완료 처리';
    });
  </script>
  </body></html>`;
}

export async function GET(req: Request) {
  const token = new URL(req.url).searchParams.get("token") || "";
  const data = verifyTaxInvoiceApproveToken(token);
  return new Response(pageHtml(token, data), {
    status: data ? 200 : 403,
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const token = String(body?.token || "");
  const data = verifyTaxInvoiceApproveToken(token);

  if (!data) {
    return Response.json({ ok: false, error: "링크가 만료되었거나 유효하지 않습니다." }, { status: 403 });
  }

  try {
    await updateTaxInvoiceStatus(data.contractNo, "발급완료");

    await sendEmail({
      to: data.email,
      subject: `[OASIS] 세금계산서 발급완료 (${data.contractNo})`,
      html: `<p>${data.companyName} 담당자님, 요청하신 세금계산서 발급이 완료되었습니다.</p>
        <p>문의: 카카오톡 채널 또는 010-2356-8836</p>`,
    });

    return Response.json({ ok: true, email: data.email });
  } catch (err) {
    console.error(err);
    return Response.json({ ok: false, error: String(err) }, { status: 500 });
  }
}
