import chromium from "@sparticuz/chromium";
import puppeteer from "puppeteer-core";
import {
  getContractStatus,
  sendEmail,
  updateSheetStatus,
  urlToDataUrl,
  verifyApproveToken,
} from "@/lib/apply";
import { monthsBetween, renderMainDocsHtml, renderSubleaseHtml } from "@/lib/renderContractHtml";
import { SITE_URL } from "@/lib/site";

export const maxDuration = 60;

const OFFICE_DEPOSIT = 50000;

// 승인 전 상태만 여기서 처리를 허용한다 — 관리자 2명이 같은 알림을 받고 동시에 승인을 눌러도
// 두 번째 요청은 "이미 승인됨"으로 막힌다.
const PENDING_STATUSES = ["신청접수(담당자 확인 대기)", "⚠️SMS우회 신청접수(담당자 확인 대기)"];

function alreadyProcessedHtml(contractNo: string, status: string) {
  return `<!DOCTYPE html><html lang="ko"><head><meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>이미 처리됨 — ${contractNo}</title></head>
  <body style="font-family:'Malgun Gothic',sans-serif;max-width:420px;margin:60px auto;padding:0 20px;text-align:center;color:#3C332A;">
  <h2>이미 승인 처리된 계약입니다</h2>
  <p style="color:#6B6155;line-height:1.6;">계약번호 ${contractNo}<br>현재 상태: ${status}</p>
  <p style="color:#6B6155;">다른 관리자가 먼저 승인했을 수 있습니다. 중복 발송을 막기 위해 다시 처리하지 않습니다.</p>
  </body></html>`;
}

function confirmPageHtml(token: string, data: ReturnType<typeof verifyApproveToken>) {
  if (!data) {
    return `<html><body style="font-family:sans-serif;text-align:center;padding:60px;">
      <h2>링크가 만료되었거나 유효하지 않습니다</h2></body></html>`;
  }
  const couponDiscount = data.couponDiscount || 0; // 이 필드가 생기기 전에 발급된 승인링크도 안전하게 처리
  const months = monthsBetween(data.startDate, data.endDate);
  const lump = data.monthlyRent * months;
  const discountedLump = Math.max(0, lump - couponDiscount);
  const vat = Math.round(discountedLump * 0.1);
  const rentWithVat = discountedLump + vat;
  const calcTotal = rentWithVat + OFFICE_DEPOSIT;
  const matches = calcTotal === data.totalPaid;
  return `<!DOCTYPE html><html lang="ko"><head><meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>계약 승인 — ${data.contractNo}</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: 'Malgun Gothic', sans-serif; max-width: 480px; margin: 40px auto; padding: 0 16px; color: #3C332A; }
    table { width: 100%; border-collapse: collapse; margin: 16px 0; }
    th, td { border: 1px solid #ddd; padding: 8px; font-size: 14px; text-align: left; }
    th { background: #F5F1E8; width: 110px; }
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

    .revision-link { text-align: center; margin-top: 14px; }
    .revision-link a { color: #B08A3C; font-size: 13px; }
    #revisionBox { display: none; }
    #revisionBox textarea { width: 100%; padding: 10px; border: 1px solid #ccc; border-radius: 6px; font-size: 14px; font-family: inherit; }
    #revisionBox button { background: #B08A3C; }
    #revisionDoneBox { display: none; text-align: center; padding: 36px 10px; }
  </style></head><body>

  <div id="formBox">
    <h2>계약 승인 — ${data.contractNo}</h2>
    <table>
      <tr><th>성명</th><td>${data.tenantName} (${data.tenantBirth})</td></tr>
      <tr><th>연락처</th><td>${data.phone}</td></tr>
      <tr><th>이메일</th><td>${data.tenantEmail}</td></tr>
      <tr><th>플랜</th><td>${data.planLabel}</td></tr>
      <tr><th>기간</th><td>${data.startDate} ~ ${data.endDate}</td></tr>
      <tr><th>환급계좌</th><td>${data.refundBank} ${data.refundAccountNo} (${data.depositorName})</td></tr>
      <tr><th>월 차임</th><td>${data.monthlyRent.toLocaleString("ko-KR")}원 × ${months}개월 = ${lump.toLocaleString("ko-KR")}원</td></tr>
      ${couponDiscount > 0 ? `<tr><th>🎟️ 쿠폰 할인</th><td>-${couponDiscount.toLocaleString("ko-KR")}원 → ${discountedLump.toLocaleString("ko-KR")}원</td></tr>` : ""}
      <tr><th>부가가치세(10%)</th><td>${vat.toLocaleString("ko-KR")}원</td></tr>
      <tr><th>차임(부가세 포함)</th><td>${rentWithVat.toLocaleString("ko-KR")}원</td></tr>
      <tr><th>이용보증금</th><td>${OFFICE_DEPOSIT.toLocaleString("ko-KR")}원</td></tr>
      <tr class="paid-row"><th>계산된 총액</th><td>${calcTotal.toLocaleString("ko-KR")}원</td></tr>
      <tr class="paid-row"><th>💰 신고 입금액</th><td>${data.totalPaid.toLocaleString("ko-KR")}원 ${matches ? "✅ 계산 일치" : "⚠️ 계산과 불일치 — 확인 필요"}</td></tr>
    </table>
    <form id="step1Form">
      <label>배정 호실</label>
      <input type="text" id="roomNo" placeholder="예: 94" required>
      <label class="check-line">
        <input type="checkbox" id="depositChecked" required>
        <span>은행 앱에서 위 금액(<b>${data.totalPaid.toLocaleString("ko-KR")}원</b>)이 실제로 입금된 것을 확인했습니다.</span>
      </label>
      <button type="submit" id="nextBtn">다음 — 최종 확인</button>
    </form>
    <div class="revision-link"><a href="#" id="toRevisionLink">서류에 문제가 있나요? 보완요청 보내기</a></div>
  </div>

  <div id="revisionBox">
    <h2>서류 보완 요청 — ${data.contractNo}</h2>
    <p style="color:#6B6155;font-size:14px;">해당하는 항목을 선택하세요 (복수 선택 가능). 체크한 내용 그대로 고객 메일에 들어갑니다.</p>
    <label class="check-line"><input type="checkbox" class="revItem" value="신분증 사본이 흐릿하거나 식별이 어렵습니다. 더 선명하게 다시 촬영해 제출해주세요."><span>신분증 사본 불량(흐림/식별불가)</span></label>
    <label class="check-line"><input type="checkbox" class="revItem" value="서명이 비어있거나 확인이 어렵습니다. 다시 서명해 제출해주세요."><span>서명 누락/불량</span></label>
    <label class="check-line"><input type="checkbox" class="revItem" value="신고하신 입금액과 실제 입금액이 일치하지 않습니다. 확인 후 다시 제출해주세요."><span>입금액 불일치</span></label>
    <label class="check-line"><input type="checkbox" class="revItem" value="환급계좌 정보(은행/계좌번호/예금주)를 다시 확인해주세요."><span>환급계좌 정보 확인 필요</span></label>
    <label class="check-line"><input type="checkbox" class="revItem" value="사업자등록번호(또는 외국인등록번호) 정보를 다시 확인해주세요."><span>사업자등록번호 확인 필요</span></label>
    <label style="display:block;margin-top:16px;">기타 사유(선택)</label>
    <textarea id="revisionExtra" rows="3" placeholder="위 항목에 없는 내용이 있으면 적어주세요"></textarea>
    <button id="revisionBackBtn" class="ghost">← 뒤로</button>
    <button id="revisionSendBtn">📨 보완요청 메일 발송</button>
  </div>

  <div id="revisionDoneBox">
    <div class="check" style="width:84px;height:84px;margin:0 auto 20px;border-radius:50%;background:#B08A3C;display:flex;align-items:center;justify-content:center;">
      <svg viewBox="0 0 24 24" fill="none" width="46" height="46"><path d="M5 13l4 4L19 7" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>
    </div>
    <h1>보완요청 메일 발송 완료</h1>
    <p><span id="revisionDoneEmail" style="font-weight:700;color:#3C332A;"></span> 로<br>보완요청 안내를 발송했습니다.</p>
  </div>

  <div id="confirmBox">
    <h2>최종 확인</h2>
    <div class="warn-card">⚠️ 승인하면 계약서 PDF가 즉시 생성되어 고객 이메일로 발송됩니다. 되돌릴 수 없습니다.</div>
    <table>
      <tr><th>성명</th><td>${data.tenantName}</td></tr>
      <tr><th>이메일</th><td>${data.tenantEmail}</td></tr>
      <tr><th>배정 호실</th><td id="cfRoom"></td></tr>
      <tr class="paid-row"><th>입금액</th><td>${data.totalPaid.toLocaleString("ko-KR")}원</td></tr>
    </table>
    <button id="backBtn" class="ghost">← 뒤로</button>
    <button id="finalBtn">✅ 최종 승인 — 계약서 발송</button>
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
    let roomNo = "";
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
      { pct: 20, label: '계약서 PDF 생성 중...', at: 1500 },
      { pct: 55, label: '전대동의서 PDF 생성 중...', at: 5000 },
      { pct: 78, label: '이메일 발송 중...', at: 10000 },
      { pct: 92, label: '마무리 처리 중...', at: 16000 },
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

    document.getElementById('step1Form').addEventListener('submit', (e) => {
      e.preventDefault();
      roomNo = document.getElementById('roomNo').value.trim();
      if (!roomNo || !document.getElementById('depositChecked').checked) return;
      document.getElementById('cfRoom').textContent = roomNo + '호';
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
      confirmBox.style.display = 'block';
      document.getElementById('finalBtn').disabled = false;
      document.getElementById('backBtn').disabled = false;
    });

    const revisionBox = document.getElementById('revisionBox');
    const revisionDoneBox = document.getElementById('revisionDoneBox');

    document.getElementById('toRevisionLink').addEventListener('click', (e) => {
      e.preventDefault();
      formBox.style.display = 'none';
      revisionBox.style.display = 'block';
    });

    document.getElementById('revisionBackBtn').addEventListener('click', () => {
      revisionBox.style.display = 'none';
      formBox.style.display = 'block';
    });

    document.getElementById('revisionSendBtn').addEventListener('click', async () => {
      const checked = Array.from(document.querySelectorAll('.revItem:checked')).map((el) => el.value);
      const extra = document.getElementById('revisionExtra').value.trim();
      const parts = checked.slice();
      if (extra) parts.push(extra);
      if (parts.length === 0) {
        alert('보완이 필요한 항목을 하나 이상 선택하거나 입력해주세요.');
        return;
      }
      const reason = parts.join('\\n');
      const btn = document.getElementById('revisionSendBtn');
      btn.disabled = true;
      btn.textContent = '발송 중...';
      try {
        const res = await fetch('/api/apply/request-revision', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token, reason }),
        });
        const json = await res.json();
        if (res.ok && json.ok) {
          revisionBox.style.display = 'none';
          document.getElementById('revisionDoneEmail').textContent = json.email;
          revisionDoneBox.style.display = 'block';
        } else {
          alert(json.error || ('오류 (status ' + res.status + ')'));
          btn.disabled = false;
          btn.textContent = '📨 보완요청 메일 발송';
        }
      } catch (err) {
        alert(String(err));
        btn.disabled = false;
        btn.textContent = '📨 보완요청 메일 발송';
      }
    });
  </script>
  </body></html>`;
}

export async function GET(req: Request) {
  const token = new URL(req.url).searchParams.get("token") || "";
  const data = verifyApproveToken(token);
  if (data) {
    const status = await getContractStatus(data.contractNo).catch(() => null);
    if (status !== null && !PENDING_STATUSES.includes(status)) {
      return new Response(alreadyProcessedHtml(data.contractNo, status), {
        status: 200,
        headers: { "Content-Type": "text/html; charset=utf-8" },
      });
    }
  }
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
  const currentStatus = await getContractStatus(data.contractNo).catch(() => null);
  if (currentStatus !== null && !PENDING_STATUSES.includes(currentStatus)) {
    return Response.json(
      { ok: false, error: `이미 승인 처리된 계약입니다 (현재 상태: ${currentStatus}). 중복 발송을 막기 위해 다시 처리하지 않습니다.` },
      { status: 409 },
    );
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

    const refundRequestUrl = `${SITE_URL}/refund-request.html?contractNo=${encodeURIComponent(data.contractNo)}`;
    const taxInvoiceUrl = `${SITE_URL}/tax-invoice.html?contractNo=${encodeURIComponent(data.contractNo)}`;

    await sendEmail({
      to: data.tenantEmail,
      subject: `[OASIS] 비상주오피스 계약서 (${data.contractNo})`,
      html: `<p>${data.tenantName}님, OASIS 비상주오피스 계약이 승인되었습니다.</p>
        <p>첨부된 계약서와 전대동의서를 확인해주세요. 이용보증금은 계약 종료 후 퇴실 처리가 완료되면 등록하신 환급계좌로 반환됩니다.</p>
        <p>📌 사업자등록증이 나오면 아래 링크에서 세금계산서를 신청해주세요 (이 메일을 보관해두시면 편합니다).<br>
        <a href="${taxInvoiceUrl}">${taxInvoiceUrl}</a></p>
        <p>⚠️ 혹시 사업자등록이 반려되었다면, 아래 링크에서 이용보증금을 포함한 전액환불을 신청해주세요.<br>
        <a href="${refundRequestUrl}">${refundRequestUrl}</a></p>
        <p>📅 계약 종료일이 다가오면(10일 전, 3일 전) 재계약 또는 퇴실 절차 안내 메일을 별도로 다시 보내드립니다 — 지금 따로 신청하실 건 없습니다.</p>
        <p>문의: 카카오톡 채널 또는 010-2356-8836</p>`,
      attachments: [
        { filename: `OASIS_계약서_${data.contractNo}.pdf`, content: Buffer.from(mainPdf) },
        { filename: `전대동의서_${data.contractNo}.pdf`, content: Buffer.from(subleasePdf) },
      ],
    });

    await updateSheetStatus(data.contractNo, {
      status: "계약서 발송완료",
      roomNo,
      depositConfirmed: `${data.totalPaid.toLocaleString("ko-KR")}원 확인(담당자)`,
    });

    return Response.json({ ok: true, email: data.tenantEmail, contractNo: data.contractNo });
  } catch (err) {
    console.error(err);
    return Response.json({ ok: false, error: String(err) }, { status: 500 });
  }
}
