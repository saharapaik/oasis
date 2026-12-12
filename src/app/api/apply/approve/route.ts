import chromium from "@sparticuz/chromium";
import puppeteer from "puppeteer-core";
import {
  sendEmail,
  updateSheetStatus,
  urlToDataUrl,
  verifyApproveToken,
} from "@/lib/apply";
import { renderMainDocsHtml, renderSubleaseHtml } from "@/lib/renderContractHtml";

export const maxDuration = 60;

function confirmPageHtml(token: string, data: ReturnType<typeof verifyApproveToken>) {
  if (!data) {
    return `<html><body style="font-family:sans-serif;text-align:center;padding:60px;">
      <h2>링크가 만료되었거나 유효하지 않습니다</h2></body></html>`;
  }
  return `<!DOCTYPE html><html lang="ko"><head><meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>계약 승인 — ${data.contractNo}</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: 'Malgun Gothic', sans-serif; max-width: 480px; margin: 40px auto; padding: 0 16px; color: #3C332A; }
    table { width: 100%; border-collapse: collapse; margin: 16px 0; }
    th, td { border: 1px solid #ddd; padding: 8px; font-size: 14px; text-align: left; }
    th { background: #F5F1E8; width: 110px; }
    input[type=text] { width: 100%; padding: 10px; border: 1px solid #ccc; border-radius: 6px; font-size: 16px; }
    button { width: 100%; padding: 14px; margin-top: 16px; background: #7A9D7C; color: #fff; border: none; border-radius: 8px; font-size: 15px; font-weight: 700; cursor: pointer; }
    button:disabled { background: #B9C7BA; cursor: not-allowed; }

    #sendingBox { display: none; text-align: center; padding: 50px 10px; }
    #sendingBox .spinner { width: 56px; height: 56px; margin: 0 auto 24px; border: 5px solid #E6E0D4; border-top-color: #7A9D7C; border-radius: 50%; animation: spin 0.9s linear infinite; }
    @keyframes spin { to { transform: rotate(360deg); } }
    #sendingBox .step { font-size: 16px; font-weight: 700; color: #3C332A; margin-bottom: 14px; }
    #sendingBox .bar-track { width: 100%; height: 10px; background: #E6E0D4; border-radius: 6px; overflow: hidden; }
    #sendingBox .bar-fill { height: 100%; width: 4%; background: #7A9D7C; border-radius: 6px; transition: width 0.5s ease; }
    #sendingBox .pct { margin-top: 10px; font-size: 13px; color: #8A8070; }
    #sendingBox .warn { margin-top: 24px; font-size: 13px; color: #B08A3C; }

    #doneBox { display: none; text-align: center; padding: 36px 10px; }
    #doneBox .check { width: 84px; height: 84px; margin: 0 auto 20px; border-radius: 50%; background: #7A9D7C; display: flex; align-items: center; justify-content: center; }
    #doneBox .check svg { width: 46px; height: 46px; }
    #doneBox h1 { font-size: 24px; margin: 0 0 10px; color: #3C332A; }
    #doneBox p { font-size: 15px; color: #6B6155; line-height: 1.6; }
    #doneBox .email { font-weight: 700; color: #3C332A; }

    #errorBox { display: none; text-align: center; padding: 30px 10px; }
    #errorBox .x { width: 72px; height: 72px; margin: 0 auto 18px; border-radius: 50%; background: #C0564E; display: flex; align-items: center; justify-content: center; color: #fff; font-size: 36px; font-weight: 700; }
    #errorBox h2 { color: #C0564E; margin-bottom: 8px; }
    #errorBox pre { white-space: pre-wrap; text-align: left; background: #F5F1E8; padding: 10px; border-radius: 6px; font-size: 12px; color: #6B6155; }
    #errorBox button { background: #C0564E; }
  </style></head><body>

  <div id="formBox">
    <h2>계약 승인 — ${data.contractNo}</h2>
    <p>아래 내용을 확인하고, 배정할 호실 번호를 입력한 뒤 승인해주세요. 승인 즉시 계약서 PDF가 생성되어 고객 이메일로 발송됩니다.</p>
    <table>
      <tr><th>성명</th><td>${data.tenantName} (${data.tenantBirth})</td></tr>
      <tr><th>연락처</th><td>${data.phone}</td></tr>
      <tr><th>이메일</th><td>${data.tenantEmail}</td></tr>
      <tr><th>주소</th><td>${data.tenantAddress}</td></tr>
      <tr><th>플랜</th><td>${data.planLabel}</td></tr>
      <tr><th>기간</th><td>${data.startDate} ~ ${data.endDate}</td></tr>
      <tr><th>월차임</th><td>${data.monthlyRent.toLocaleString("ko-KR")}원</td></tr>
      <tr><th>환급계좌</th><td>${data.refundBank} ${data.refundAccountNo} (${data.depositorName})</td></tr>
    </table>
    <form id="approveForm">
      <label>배정 호실</label>
      <input type="text" id="roomNo" placeholder="예: 94" required>
      <button type="submit" id="approveBtn">✅ 승인 — 계약서 생성 및 발송</button>
    </form>
  </div>

  <div id="sendingBox">
    <div class="spinner"></div>
    <div class="step" id="stepText">승인 처리 중...</div>
    <div class="bar-track"><div class="bar-fill" id="barFill"></div></div>
    <div class="pct" id="pctText">4%</div>
    <div class="warn">⚠️ 완료될 때까지 화면을 벗어나거나 다시 누르지 마세요 (약 10~30초 소요)</div>
  </div>

  <div id="doneBox">
    <div class="check"><svg viewBox="0 0 24 24" fill="none"><path d="M5 13l4 4L19 7" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg></div>
    <h1>전송 완료</h1>
    <p><span class="email" id="doneEmail"></span> 로<br>계약서 2건(계약서·서약서·확인서, 전대동의서)을<br>발송했습니다.</p>
  </div>

  <div id="errorBox">
    <div class="x">!</div>
    <h2>처리 중 오류가 발생했습니다</h2>
    <pre id="errorDetail"></pre>
    <button id="retryBtn">다시 시도</button>
  </div>

  <script>
    const token = ${JSON.stringify(token)};
    const formBox = document.getElementById('formBox');
    const sendingBox = document.getElementById('sendingBox');
    const doneBox = document.getElementById('doneBox');
    const errorBox = document.getElementById('errorBox');
    const stepText = document.getElementById('stepText');
    const barFill = document.getElementById('barFill');
    const pctText = document.getElementById('pctText');

    const STEPS = [
      { pct: 4,  label: '승인 처리 중...', at: 0 },
      { pct: 20, label: '계약서 PDF 생성 중...', at: 1500 },
      { pct: 55, label: '전대동의서 PDF 생성 중...', at: 5000 },
      { pct: 78, label: '이메일 발송 중...', at: 10000 },
      { pct: 92, label: '마무리 처리 중...', at: 16000 },
    ];
    let timers = [];

    function showSending() {
      formBox.style.display = 'none';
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

    function clearTimers() {
      timers.forEach(clearTimeout);
      timers = [];
    }

    function showDone(email) {
      clearTimers();
      barFill.style.width = '100%';
      pctText.textContent = '100%';
      sendingBox.style.display = 'none';
      document.getElementById('doneEmail').textContent = email;
      doneBox.style.display = 'block';
    }

    function showError(msg) {
      clearTimers();
      sendingBox.style.display = 'none';
      document.getElementById('errorDetail').textContent = msg;
      errorBox.style.display = 'block';
    }

    document.getElementById('approveForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const roomNo = document.getElementById('roomNo').value.trim();
      if (!roomNo) return;
      document.getElementById('approveBtn').disabled = true;
      showSending();
      try {
        const res = await fetch('/api/apply/approve', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token, roomNo }),
        });
        const json = await res.json();
        if (res.ok && json.ok) {
          showDone(json.email);
        } else {
          showError(json.error || ('오류 (status ' + res.status + ')'));
        }
      } catch (err) {
        showError(String(err));
      }
    });

    document.getElementById('retryBtn').addEventListener('click', () => {
      errorBox.style.display = 'none';
      formBox.style.display = 'block';
      document.getElementById('approveBtn').disabled = false;
    });
  </script>
  </body></html>`;
}

export async function GET(req: Request) {
  const token = new URL(req.url).searchParams.get("token") || "";
  const data = verifyApproveToken(token);
  return new Response(confirmPageHtml(token, data), {
    status: data ? 200 : 403,
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const token = String(body?.token || "");
  const roomNo = String(body?.roomNo || "").trim();
  const data = verifyApproveToken(token);

  if (!data) {
    return Response.json({ ok: false, error: "링크가 만료되었거나 유효하지 않습니다." }, { status: 403 });
  }
  if (!roomNo) {
    return Response.json({ ok: false, error: "호실 번호를 입력해주세요." }, { status: 400 });
  }

  try {
    const tenantSignatureDataUrl = await urlToDataUrl(data.signatureUrl);

    const contractData = {
      contractNo: data.contractNo,
      tenantName: data.tenantName,
      tenantBirth: data.tenantBirth,
      tenantPhone: data.phone,
      tenantAddress: data.tenantAddress,
      roomNo,
      startDate: data.startDate,
      endDate: data.endDate,
      monthlyRent: data.monthlyRent,
      refundBank: data.refundBank,
      refundAccountNo: data.refundAccountNo,
      depositorName: data.depositorName,
      tenantSignatureDataUrl,
    };

    const mainHtml = renderMainDocsHtml(contractData);
    const subleaseHtml = renderSubleaseHtml(contractData);

    const executablePath = await chromium.executablePath();
    const browser = await puppeteer.launch({ args: chromium.args, executablePath, headless: true });

    const page1 = await browser.newPage();
    await page1.setContent(mainHtml, { waitUntil: "load" });
    await page1.evaluateHandle("document.fonts.ready"); // data URL 폰트가 실제로 로드될 때까지 대기 — 안 하면 글자가 깨진다.
    const mainPdf = await page1.pdf({ format: "a4", printBackground: true });
    await page1.close();

    const page2 = await browser.newPage();
    await page2.setContent(subleaseHtml, { waitUntil: "load" });
    await page2.evaluateHandle("document.fonts.ready");
    const subleasePdf = await page2.pdf({ format: "a4", printBackground: true });
    await page2.close();

    await browser.close();

    await sendEmail({
      to: data.tenantEmail,
      subject: `[OASIS] 비상주오피스 계약서 (${data.contractNo})`,
      html: `<p>${data.tenantName}님, OASIS 비상주오피스 계약이 승인되었습니다.</p>
        <p>첨부된 계약서와 전대동의서를 확인해주세요. 이용보증금은 계약 종료 후 퇴실 처리가 완료되면 등록하신 환급계좌로 반환됩니다.</p>
        <p>문의: 카카오톡 채널 또는 010-2356-8836</p>`,
      attachments: [
        { filename: `OASIS_계약서_${data.contractNo}.pdf`, content: Buffer.from(mainPdf) },
        { filename: `전대동의서_${data.contractNo}.pdf`, content: Buffer.from(subleasePdf) },
      ],
    });

    await updateSheetStatus(data.contractNo, { status: "계약서 발송완료", roomNo });

    return Response.json({ ok: true, email: data.tenantEmail, contractNo: data.contractNo });
  } catch (err) {
    console.error(err);
    return Response.json({ ok: false, error: String(err) }, { status: 500 });
  }
}
