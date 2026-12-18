import { getContractStatus, returnDeposit, sendEmail, verifyDepositApproveToken } from "@/lib/apply";

const PENDING_STATUS = "사업자등록 이전증빙 확인완료";

function alreadyProcessedHtml(contractNo: string, status: string) {
  return `<!DOCTYPE html><html lang="ko"><head><meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>이미 처리됨 — ${contractNo}</title></head>
  <body style="font-family:'Malgun Gothic',sans-serif;max-width:420px;margin:60px auto;padding:0 20px;text-align:center;color:#3C332A;">
  <h2>이미 반환 처리된 계약입니다</h2>
  <p style="color:#6B6155;line-height:1.6;">계약번호 ${contractNo}<br>현재 상태: ${status}</p>
  <p style="color:#6B6155;">다른 관리자가 먼저 처리했을 수 있습니다. 중복 발송을 막기 위해 다시 처리하지 않습니다.</p>
  </body></html>`;
}

function pageHtml(token: string, data: ReturnType<typeof verifyDepositApproveToken>) {
  if (!data) {
    return `<html><body style="font-family:sans-serif;text-align:center;padding:60px;">
      <h2>링크가 만료되었거나 유효하지 않습니다</h2></body></html>`;
  }
  return `<!DOCTYPE html><html lang="ko"><head><meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>보증금 반환 처리 — ${data.contractNo}</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: 'Malgun Gothic', sans-serif; max-width: 460px; margin: 40px auto; padding: 0 16px; color: #3C332A; }
    table { width: 100%; border-collapse: collapse; margin: 16px 0; }
    th, td { border: 1px solid #ddd; padding: 8px; font-size: 14px; text-align: left; }
    th { background: #F5F1E8; width: 120px; }
    .amount { font-size: 22px; font-weight: 800; color: #7A9D7C; }
    button { width: 100%; padding: 14px; margin-top: 16px; background: #7A9D7C; color: #fff; border: none; border-radius: 8px; font-size: 15px; font-weight: 700; cursor: pointer; }
    button:disabled { background: #B9C7BA; cursor: not-allowed; }
    #doneBox, #errorBox { display: none; text-align: center; padding: 36px 10px; }
    #doneBox .check { width: 84px; height: 84px; margin: 0 auto 20px; border-radius: 50%; background: #7A9D7C; display: flex; align-items: center; justify-content: center; }
    #doneBox .check svg { width: 46px; height: 46px; }
    #doneBox h1 { font-size: 24px; margin: 0 0 10px; }
    #doneBox p { font-size: 15px; color: #6B6155; line-height: 1.6; }
    #errorBox h2 { color: #C0564E; }
    .note { font-size: 12px; color: #8A8070; margin-top: 10px; }
  </style></head><body>

  <div id="formBox">
    <h2>보증금 반환·계약종료 처리</h2>
    <table>
      <tr><th>계약번호</th><td>${data.contractNo}</td></tr>
      <tr><th>성명</th><td>${data.tenantName}</td></tr>
      <tr><th>환급계좌</th><td>${data.refundBank} ${data.refundAccountNo} (${data.depositorName})</td></tr>
      <tr><th>지연손해금</th><td>${data.penalty.toLocaleString()}원</td></tr>
      <tr><th>지연이자(초과분)</th><td>${data.interest.toLocaleString()}원</td></tr>
      <tr><th>반환 예정액</th><td class="amount">${data.refundAmount.toLocaleString()}원</td></tr>
    </table>
    <p class="note">위 계좌로 실제 이체를 완료한 뒤 아래 버튼을 눌러주세요. 누르면 계약이 "계약종료"로 확정되고 임차인에게 안내 메일이 발송됩니다.</p>
    <button id="approveBtn">✅ 반환 완료 — 계약종료 확정</button>
  </div>

  <div id="doneBox">
    <div class="check"><svg viewBox="0 0 24 24" fill="none"><path d="M5 13l4 4L19 7" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg></div>
    <h1>계약종료 처리 완료</h1>
    <p><span id="doneEmail"></span> 로 안내 메일을 발송했습니다.</p>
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
        const res = await fetch('/api/apply/deposit-approve', {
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
      btn.textContent = '✅ 반환 완료 — 계약종료 확정';
    });
  </script>
  </body></html>`;
}

export async function GET(req: Request) {
  const token = new URL(req.url).searchParams.get("token") || "";
  const data = verifyDepositApproveToken(token);
  if (data) {
    const status = await getContractStatus(data.contractNo).catch(() => null);
    if (status !== null && status !== PENDING_STATUS) {
      return new Response(alreadyProcessedHtml(data.contractNo, status), {
        status: 200,
        headers: { "Content-Type": "text/html; charset=utf-8" },
      });
    }
  }
  return new Response(pageHtml(token, data), {
    status: data ? 200 : 403,
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const token = String(body?.token || "");
  const data = verifyDepositApproveToken(token);

  if (!data) {
    return Response.json({ ok: false, error: "링크가 만료되었거나 유효하지 않습니다." }, { status: 403 });
  }
  const currentStatus = await getContractStatus(data.contractNo).catch(() => null);
  if (currentStatus !== null && currentStatus !== PENDING_STATUS) {
    return Response.json(
      { ok: false, error: `이미 반환 처리된 계약입니다 (현재 상태: ${currentStatus}).` },
      { status: 409 },
    );
  }

  try {
    const returnedAt = new Date().toISOString().slice(0, 10);
    await returnDeposit(data.contractNo, returnedAt);

    await sendEmail({
      to: data.tenantEmail,
      subject: `[OASIS] 이용보증금 반환 완료 — 계약 종료 (${data.contractNo})`,
      html: `<p>${data.tenantName}님, 이용보증금 반환이 완료되어 계약이 종료 처리되었습니다.</p>
        <p>반환액: <b>${data.refundAmount.toLocaleString()}원</b> (보증금 50,000원 ${data.penalty > 0 ? `- 지연손해금 ${data.penalty.toLocaleString()}원` : ""})</p>
        ${data.interest > 0 ? `<p>⚠️ 보증금 초과분 지연이자 ${data.interest.toLocaleString()}원은 별도 청구됩니다.</p>` : ""}
        <p>이용해주셔서 감사합니다. 문의: 카카오톡 채널 또는 010-2356-8836</p>`,
    });

    return Response.json({ ok: true, email: data.tenantEmail });
  } catch (err) {
    console.error(err);
    return Response.json({ ok: false, error: String(err) }, { status: 500 });
  }
}
