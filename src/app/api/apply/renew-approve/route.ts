import chromium from "@sparticuz/chromium";
import puppeteer from "puppeteer-core";
import { confirmRenewal, getContractStatus, sendEmail, urlToDataUrl, verifyRenewApproveToken } from "@/lib/apply";
import { renderRenewalHtml } from "@/lib/renderContractHtml";

export const maxDuration = 60;

const PENDING_STATUS = "재계약 요청(담당자 확인 필요)";

function alreadyProcessedHtml(contractNo: string, status: string) {
  return `<!DOCTYPE html><html lang="ko"><head><meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>이미 처리됨 — ${contractNo}</title></head>
  <body style="font-family:'Malgun Gothic',sans-serif;max-width:420px;margin:60px auto;padding:0 20px;text-align:center;color:#3C332A;">
  <h2>이미 승인 처리된 재계약입니다</h2>
  <p style="color:#6B6155;line-height:1.6;">계약번호 ${contractNo}<br>현재 상태: ${status}</p>
  <p style="color:#6B6155;">다른 관리자가 먼저 승인했을 수 있습니다. 중복 발송을 막기 위해 다시 처리하지 않습니다.</p>
  </body></html>`;
}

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
    .paid-row td { font-size: 17px; font-weight: 800; color: #B45309; }
    input[type=text] { width: 100%; padding: 10px; border: 1px solid #ccc; border-radius: 6px; font-size: 16px; }
    .check-line { display: flex; align-items: flex-start; gap: 8px; margin-top: 16px; font-size: 14px; line-height: 1.5; }
    .check-line input { width: 18px; height: 18px; margin-top: 2px; flex: none; }
    button { width: 100%; padding: 14px; margin-top: 16px; background: #7A9D7C; color: #fff; border: none; border-radius: 8px; font-size: 15px; font-weight: 700; cursor: pointer; }
    button:disabled { background: #B9C7BA; cursor: not-allowed; }
    .ghost { background: #fff; color: #6B6155; border: 2px solid #D8CFBF; }

    #confirmBox { display: none; }
    #confirmBox .warn-card { background: #FDF1E7; border: 1px solid #E8C9A3; border-radius: 10px; padding: 14px; font-size: 14px; color: #8A5A2B; margin-bottom: 14px; }

    #sendingBox { display: none; text-align: center; padding: 50px 10px; }
    #sendingBox .spinner { width: 56px; height: 56px; margin: 0 auto 24px; border: 5px solid #E6E0D4; border-top-color: #7A9D7C; border-radius: 50%; animation: spin 0.9s linear infinite; }
    @keyframes spin { to { transform: rotate(360deg); } }
    #sendingBox .step { font-size: 16px; font-weight: 700; margin-bottom: 14px; }
    #sendingBox .bar-track { width: 100%; height: 10px; background: #E6E0D4; border-radius: 6px; overflow: hidden; }
    #sendingBox .bar-fill { height: 100%; width: 4%; background: #7A9D7C; border-radius: 6px; transition: width 0.5s ease; }
    #sendingBox .pct { margin-top: 10px; font-size: 13px; color: #8A8070; }

    #doneBox { display: none; text-align: center; padding: 36px 10px; }
    #doneBox .check { width: 84px; height: 84px; margin: 0 auto 20px; border-radius: 50%; background: #7A9D7C; display: flex; align-items: center; justify-content: center; }
    #doneBox .check svg { width: 46px; height: 46px; }
    #doneBox h1 { font-size: 24px; margin: 0 0 10px; }
    #doneBox p { font-size: 15px; color: #6B6155; line-height: 1.6; }

    #errorBox { display: none; text-align: center; padding: 30px 10px; }
    #errorBox h2 { color: #C0564E; }
    #errorBox pre { white-space: pre-wrap; text-align: left; background: #F5F1E8; padding: 10px; border-radius: 6px; font-size: 12px; color: #6B6155; }
    #errorBox button { background: #C0564E; }
  </style></head><body>

  <div id="formBox">
    <h2>재계약 승인 — ${data.contractNo}</h2>
    <table>
      <tr><th>성명</th><td>${data.tenantName}</td></tr>
      <tr><th>이메일</th><td>${data.tenantEmail}</td></tr>
      <tr><th>현재 종료일</th><td>${data.currentEndDate}</td></tr>
      <tr><th>희망 종료일</th><td>${data.proposedEndDate}</td></tr>
      <tr><th>플랜</th><td>${data.planLabel}</td></tr>
      <tr class="paid-row"><th>💰 신고 입금액</th><td>${data.totalPaid.toLocaleString("ko-KR")}원</td></tr>
    </table>
    <form id="step1Form">
      <label>최종 확정 종료일 (필요 시 수정)</label>
      <input type="text" id="finalEndDate" value="${data.proposedEndDate}" required>
      <label class="check-line">
        <input type="checkbox" id="depositChecked" required>
        <span>은행 앱에서 위 금액(<b>${data.totalPaid.toLocaleString("ko-KR")}원</b>)이 실제로 입금된 것을 확인했습니다.</span>
      </label>
      <button type="submit" id="nextBtn">다음 — 최종 확인</button>
    </form>
  </div>

  <div id="confirmBox">
    <h2>최종 확인</h2>
    <div class="warn-card">⚠️ 승인하면 연장계약서 PDF가 즉시 생성되어 고객 이메일로 발송됩니다. 되돌릴 수 없습니다.</div>
    <table>
      <tr><th>성명</th><td>${data.tenantName}</td></tr>
      <tr><th>새 종료일</th><td id="cfEndDate"></td></tr>
      <tr class="paid-row"><th>입금액</th><td>${data.totalPaid.toLocaleString("ko-KR")}원</td></tr>
    </table>
    <button id="backBtn" class="ghost">← 뒤로</button>
    <button id="finalBtn">✅ 최종 승인 — 연장계약서 발송</button>
  </div>

  <div id="sendingBox">
    <div class="spinner"></div>
    <div class="step" id="stepText">승인 처리 중...</div>
    <div class="bar-track"><div class="bar-fill" id="barFill"></div></div>
    <div class="pct" id="pctText">4%</div>
  </div>

  <div id="doneBox">
    <div class="check"><svg viewBox="0 0 24 24" fill="none"><path d="M5 13l4 4L19 7" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg></div>
    <h1>승인 완료</h1>
    <p>새 종료일 <b id="doneEndDate"></b> 로 확정되어<br><span id="doneEmail"></span> 로 연장계약서를 발송했습니다.</p>
  </div>

  <div id="errorBox">
    <h2>처리 중 오류가 발생했습니다</h2>
    <pre id="errorDetail"></pre>
    <button id="retryBtn">다시 시도</button>
  </div>

  <script>
    const token = ${JSON.stringify(token)};
    let finalEndDate = "";
    const formBox = document.getElementById('formBox');
    const confirmBox = document.getElementById('confirmBox');
    const sendingBox = document.getElementById('sendingBox');
    const doneBox = document.getElementById('doneBox');
    const errorBox = document.getElementById('errorBox');
    const stepText = document.getElementById('stepText');
    const barFill = document.getElementById('barFill');
    const pctText = document.getElementById('pctText');

    const STEPS = [
      { pct: 4,  label: '승인 처리 중...', at: 0 },
      { pct: 30, label: '연장계약서 PDF 생성 중...', at: 1500 },
      { pct: 70, label: '이메일 발송 중...', at: 5000 },
      { pct: 90, label: '마무리 처리 중...', at: 9000 },
    ];
    let timers = [];
    function showSending() {
      confirmBox.style.display = 'none';
      errorBox.style.display = 'none';
      sendingBox.style.display = 'block';
      STEPS.forEach(s => {
        timers.push(setTimeout(() => {
          stepText.textContent = s.label;
          barFill.style.width = s.pct + '%';
          pctText.textContent = s.pct + '%';
        }, s.at));
      });
    }
    function clearTimers() { timers.forEach(clearTimeout); timers = []; }
    function showDone(email, endDate) {
      clearTimers();
      barFill.style.width = '100%';
      pctText.textContent = '100%';
      sendingBox.style.display = 'none';
      document.getElementById('doneEndDate').textContent = endDate;
      document.getElementById('doneEmail').textContent = email;
      doneBox.style.display = 'block';
    }
    function showError(msg) {
      clearTimers();
      sendingBox.style.display = 'none';
      document.getElementById('errorDetail').textContent = msg;
      errorBox.style.display = 'block';
    }

    document.getElementById('step1Form').addEventListener('submit', (e) => {
      e.preventDefault();
      finalEndDate = document.getElementById('finalEndDate').value.trim();
      if (!finalEndDate) return;
      document.getElementById('cfEndDate').textContent = finalEndDate;
      formBox.style.display = 'none';
      confirmBox.style.display = 'block';
    });

    document.getElementById('backBtn').addEventListener('click', () => {
      confirmBox.style.display = 'none';
      formBox.style.display = 'block';
    });

    document.getElementById('finalBtn').addEventListener('click', async () => {
      document.getElementById('finalBtn').disabled = true;
      document.getElementById('backBtn').disabled = true;
      showSending();
      try {
        const res = await fetch('/api/apply/renew-approve', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token, finalEndDate }),
        });
        const json = await res.json();
        if (res.ok && json.ok) {
          showDone(json.email, json.finalEndDate);
        } else {
          showError(json.error || ('오류 (status ' + res.status + ')'));
        }
      } catch (err) {
        showError(String(err));
      }
    });
    document.getElementById('retryBtn').addEventListener('click', () => {
      errorBox.style.display = 'none';
      confirmBox.style.display = 'block';
      document.getElementById('finalBtn').disabled = false;
      document.getElementById('backBtn').disabled = false;
    });
  </script>
  </body></html>`;
}

export async function GET(req: Request) {
  const token = new URL(req.url).searchParams.get("token") || "";
  const data = verifyRenewApproveToken(token);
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
  const finalEndDate = String(body?.finalEndDate || "").trim();
  const data = verifyRenewApproveToken(token);

  if (!data) {
    return Response.json({ ok: false, error: "링크가 만료되었거나 유효하지 않습니다." }, { status: 403 });
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(finalEndDate)) {
    return Response.json({ ok: false, error: "날짜 형식이 올바르지 않습니다 (예: 2027-06-30)." }, { status: 400 });
  }
  const currentStatus = await getContractStatus(data.contractNo).catch(() => null);
  if (currentStatus !== null && currentStatus !== PENDING_STATUS) {
    return Response.json(
      { ok: false, error: `이미 승인 처리된 재계약입니다 (현재 상태: ${currentStatus}).` },
      { status: 409 },
    );
  }

  try {
    const tenantSignatureDataUrl = await urlToDataUrl(data.signatureUrl);

    const html = renderRenewalHtml({
      contractNo: data.contractNo,
      tenantName: data.tenantName,
      roomNo: data.roomNo,
      oldEndDate: data.currentEndDate,
      newEndDate: finalEndDate,
      monthlyRent: data.monthlyRent,
      totalPaid: data.totalPaid,
      tenantSignatureDataUrl,
    });

    const executablePath = await chromium.executablePath();
    const browser = await puppeteer.launch({ args: chromium.args, executablePath, headless: true });
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: "load" });
    await page.evaluateHandle("document.fonts.ready");
    const pdf = await page.pdf({ format: "a4", printBackground: true });
    await page.close();
    await browser.close();

    await sendEmail({
      to: data.tenantEmail,
      subject: `[OASIS] 재계약(연장계약서) 승인 완료 (${data.contractNo})`,
      html: `<p>${data.tenantName}님, 재계약이 확정되었습니다.</p>
        <p>새 계약 종료일: <b>${finalEndDate}</b></p>
        <p>첨부된 연장계약서를 확인해주세요.</p>
        <p>문의: 카카오톡 채널 또는 010-2356-8836</p>`,
      attachments: [{ filename: `OASIS_연장계약서_${data.contractNo}.pdf`, content: Buffer.from(pdf) }],
    });

    await confirmRenewal(data.contractNo, finalEndDate, data.totalPaid, data.monthlyRent, data.planLabel);

    return Response.json({ ok: true, email: data.tenantEmail, finalEndDate });
  } catch (err) {
    console.error(err);
    return Response.json({ ok: false, error: String(err) }, { status: 500 });
  }
}
