import {
  recordRenewalChoice,
  sendEmail,
  sendTelegramMessage,
  signMoveoutToken,
  signRenewApproveToken,
  verifyRenewalToken,
} from "@/lib/apply";
import { SITE_URL } from "@/lib/site";

const OASIS_BANK_INFO = "KB국민은행 824201-00-092851 (예금주: 주식회사 사하라)";

/**
 * apply.html 의 PLAN_OPTIONS 와 반드시 같은 값으로 유지한다 — 재계약 시에도 플랜/기간을
 * 새로 선택할 수 있어야 하므로 동일한 요금표를 그대로 복제해서 쓴다 (site.ts 쪽 OFFICE_PLANS
 * 는 마케팅 문구용이라 바로 쓸 수 있는 {months, rent} 쌍이 아니라서 apply.html 과 같은 방식으로 둔다).
 */
const PLAN_OPTIONS = [
  { label: "단기형 · 3개월 계약 (월 25,000원)", months: 3, rent: 25000 },
  { label: "단기형 · 2개월 계약 (월 29,000원)", months: 2, rent: 29000 },
  { label: "단기형 · 1개월 계약 (월 35,000원)", months: 1, rent: 35000 },
  { label: "베이직 · 2년 계약 (월 15,000원)", months: 24, rent: 15000 },
  { label: "베이직 · 1년 계약 (월 18,000원)", months: 12, rent: 18000 },
  { label: "베이직 · 6개월 계약 (월 22,000원)", months: 6, rent: 22000 },
  { label: "스탠다드(법인) · 2년 계약 (월 21,000원)", months: 24, rent: 21000 },
  { label: "스탠다드(법인) · 1년 계약 (월 25,000원)", months: 12, rent: 25000 },
  { label: "스탠다드(법인) · 6개월 계약 (월 29,000원)", months: 6, rent: 29000 },
  { label: "프리미엄 · 2년 계약 (월 30,000원)", months: 24, rent: 30000 },
  { label: "프리미엄 · 1년 계약 (월 35,000원)", months: 12, rent: 35000 },
  { label: "프리미엄 · 6개월 계약 (월 37,000원)", months: 6, rent: 37000 },
];

function choicePageHtml(token: string, data: ReturnType<typeof verifyRenewalToken>) {
  if (!data) {
    return `<html><body style="font-family:sans-serif;text-align:center;padding:60px;">
      <h2>링크가 만료되었거나 유효하지 않습니다</h2>
      <p>이미 선택을 완료하셨거나, 링크가 오래되었을 수 있습니다. 문의: 010-2356-8836</p>
      </body></html>`;
  }
  return `<!DOCTYPE html><html lang="ko"><head><meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>계약 만료 안내 — ${data.contractNo}</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: 'Malgun Gothic', sans-serif; max-width: 460px; margin: 40px auto; padding: 0 16px; color: #3C332A; }
    .card { background: #F5F1E8; border-radius: 12px; padding: 18px; margin: 16px 0; font-size: 14px; line-height: 1.7; }
    .card b { color: #3C332A; }
    .choices { display: flex; flex-direction: column; gap: 12px; margin-top: 20px; }
    button { width: 100%; padding: 18px; border: none; border-radius: 10px; font-size: 16px; font-weight: 700; cursor: pointer; }
    #btnRenew { background: #7A9D7C; color: #fff; }
    #btnEnd { background: #fff; color: #6B6155; border: 2px solid #D8CFBF; }
    button:disabled { opacity: 0.5; cursor: not-allowed; }
    .note { font-size: 12px; color: #8A8070; margin-top: 14px; text-align: center; }

    #renewPanel { display: none; }
    #renewPanel label { font-size: 13px; font-weight: 700; display: block; margin-bottom: 6px; margin-top: 14px; }
    #renewPanel select { width: 100%; padding: 10px; border-radius: 8px; border: 1px solid #ccc; font-size: 15px; }
    #renewPanel .preview { margin-top: 10px; font-size: 14px; }
    #renewPanel .preview b { color: #7A9D7C; }
    .pay-card { background: #FDF1E7; border: 1px solid #E8C9A3; border-radius: 10px; padding: 14px; margin-top: 14px; font-size: 14px; color: #8A5A2B; line-height: 1.6; }
    .pay-card .amount { font-size: 18px; font-weight: 800; color: #B45309; }
    .check-line { display: flex; align-items: flex-start; gap: 8px; margin-top: 14px; font-size: 14px; line-height: 1.5; }
    .check-line input { width: 18px; height: 18px; margin-top: 2px; flex: none; }
    .sigbox { border: 1px solid #ccc; border-radius: 8px; margin-top: 8px; background: #fff; }
    canvas#sigPad { width: 100%; height: 110px; touch-action: none; display: block; }
    .sig-actions { display: flex; justify-content: flex-end; margin-top: 6px; }
    .sig-actions button { width: auto; padding: 6px 12px; font-size: 12px; background: #fff; color: #6B6155; border: 1px solid #D8CFBF; margin: 0; }
    .btn-row { display: flex; gap: 10px; margin-top: 16px; }
    .btn-row button { margin-top: 0; }
    #btnBack { background: #fff; color: #6B6155; border: 2px solid #D8CFBF; flex: 1; }
    #btnSendRenew { background: #7A9D7C; flex: 2; }

    #doneBox { display: none; text-align: center; padding: 40px 10px; }
    #doneBox .check { width: 84px; height: 84px; margin: 0 auto 20px; border-radius: 50%; background: #7A9D7C; display: flex; align-items: center; justify-content: center; }
    #doneBox .check svg { width: 46px; height: 46px; }
    #doneBox h1 { font-size: 22px; margin: 0 0 10px; }
    #doneBox p { font-size: 15px; color: #6B6155; line-height: 1.6; }

    #errBox { display: none; text-align: center; padding: 20px 10px; color: #C0564E; }
  </style></head><body>

  <div id="formBox">
    <h2>계약 만료 ${data.which} 안내</h2>
    <div class="card">
      <div><b>계약번호</b> ${data.contractNo}</div>
      <div><b>성명</b> ${data.tenantName}</div>
      <div><b>계약 종료일</b> ${data.endDate}</div>
    </div>
    <p>계약 종료일이 ${data.which} 다가옵니다. 아래 중 하나를 선택해주세요.</p>
    <div class="choices" id="choiceBtns">
      <button id="btnRenew">🔄 재계약을 희망합니다</button>
      <button id="btnEnd">📤 계약 만료 — 퇴실하겠습니다</button>
    </div>

    <form id="renewPanel">
      <label>재계약 플랜</label>
      <select id="planSel"></select>
      <div class="preview">새 종료일(희망) → <b id="proposedEndPreview"></b></div>

      <div class="pay-card">
        재계약 기간 차임: <span class="amount" id="payAmount"></span><br>
        아래 계좌로 입금해주세요.<br>
        <b>${OASIS_BANK_INFO}</b>
      </div>
      <label class="check-line">
        <input type="checkbox" id="paidChecked" required>
        <span>위 계좌로 입금을 완료했습니다.</span>
      </label>

      <label>서명</label>
      <div class="sigbox"><canvas id="sigPad"></canvas></div>
      <div class="sig-actions"><button type="button" id="btnClearSig">지우기</button></div>

      <div class="btn-row">
        <button type="button" id="btnBack">← 뒤로</button>
        <button type="submit" id="btnSendRenew">재계약 신청</button>
      </div>
    </form>

    <div class="note">선택 즉시 담당자에게 전달되며, 담당자가 입금 확인 후 연장계약서를 발송합니다.</div>
  </div>

  <div id="doneBox">
    <div class="check"><svg viewBox="0 0 24 24" fill="none"><path d="M5 13l4 4L19 7" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg></div>
    <h1 id="doneTitle">접수되었습니다</h1>
    <p id="doneDesc"></p>
  </div>

  <div id="errBox"></div>

  <script>
    const token = ${JSON.stringify(token)};
    const endDate = ${JSON.stringify(data.endDate)};
    const bizType = ${JSON.stringify(data.bizType)};
    const PLAN_OPTIONS = ${JSON.stringify(PLAN_OPTIONS)};
    const formBox = document.getElementById('formBox');
    const doneBox = document.getElementById('doneBox');
    const errBox = document.getElementById('errBox');
    const choiceBtns = document.getElementById('choiceBtns');
    const renewPanel = document.getElementById('renewPanel');
    const planSel = document.getElementById('planSel');

    PLAN_OPTIONS.forEach((p, i) => {
      if (bizType === '법인사업자' && (p.label.startsWith('베이직') || p.label.startsWith('단기형'))) return; // 법인은 베이직·단기형 불가
      const opt = document.createElement('option');
      opt.value = i;
      opt.textContent = p.label;
      planSel.appendChild(opt);
    });

    function addDays(dateStr, days) {
      const d = new Date(dateStr + 'T00:00:00');
      d.setDate(d.getDate() + days);
      return d.toISOString().slice(0, 10);
    }
    function addMonthsMinusDay(dateStr, months) {
      const d = new Date(dateStr + 'T00:00:00');
      d.setMonth(d.getMonth() + Number(months));
      d.setDate(d.getDate() - 1);
      return d.toISOString().slice(0, 10);
    }
    function computeProposedEnd() {
      const plan = PLAN_OPTIONS[planSel.value];
      const newStart = addDays(endDate, 1);
      return addMonthsMinusDay(newStart, plan.months);
    }
    function updatePreview() {
      const plan = PLAN_OPTIONS[planSel.value];
      document.getElementById('proposedEndPreview').textContent = computeProposedEnd();
      const amount = Math.round(plan.rent * plan.months * 1.1);
      document.getElementById('payAmount').textContent = amount.toLocaleString('ko-KR') + '원 (부가세 포함)';
    }
    planSel.addEventListener('change', updatePreview);

    function showErr(msg) {
      errBox.textContent = msg;
      errBox.style.display = 'block';
    }

    // 서명 패드 (apply.html 과 동일 방식). renewPanel 이 display:none 인 동안은
    // getBoundingClientRect() 가 0을 반환해 캔버스가 0x0 으로 고정되는 문제가 있어,
    // 패널이 실제로 보일 때(버튼 클릭 시) 다시 리사이즈한다.
    const canvas = document.getElementById('sigPad');
    const ctx = canvas.getContext('2d');
    function resizeCanvas() {
      const rect = canvas.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      canvas.width = rect.width * 2;
      canvas.height = rect.height * 2;
      ctx.scale(2, 2);
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#1a1a1a';
    }
    let drawing = false;
    function pos(e) {
      const rect = canvas.getBoundingClientRect();
      const p = e.touches ? e.touches[0] : e;
      return { x: p.clientX - rect.left, y: p.clientY - rect.top };
    }
    canvas.addEventListener('mousedown', e => { drawing = true; const p = pos(e); ctx.beginPath(); ctx.moveTo(p.x, p.y); e.preventDefault(); });
    canvas.addEventListener('mousemove', e => { if (!drawing) return; const p = pos(e); ctx.lineTo(p.x, p.y); ctx.stroke(); e.preventDefault(); });
    window.addEventListener('mouseup', () => drawing = false);
    canvas.addEventListener('touchstart', e => { drawing = true; const p = pos(e); ctx.beginPath(); ctx.moveTo(p.x, p.y); e.preventDefault(); }, { passive: false });
    canvas.addEventListener('touchmove', e => { if (!drawing) return; const p = pos(e); ctx.lineTo(p.x, p.y); ctx.stroke(); e.preventDefault(); }, { passive: false });
    canvas.addEventListener('touchend', () => drawing = false);
    document.getElementById('btnClearSig').addEventListener('click', () => ctx.clearRect(0, 0, canvas.width, canvas.height));

    function isSigBlank() {
      const blank = document.createElement('canvas');
      blank.width = canvas.width;
      blank.height = canvas.height;
      return canvas.toDataURL() === blank.toDataURL();
    }

    document.getElementById('btnRenew').addEventListener('click', () => {
      choiceBtns.style.display = 'none';
      renewPanel.style.display = 'block';
      resizeCanvas();
      updatePreview();
    });

    document.getElementById('btnBack').addEventListener('click', () => {
      renewPanel.style.display = 'none';
      choiceBtns.style.display = 'flex';
    });

    document.getElementById('renewPanel').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!document.getElementById('paidChecked').checked) { showErr('입금 완료 체크박스를 확인해주세요.'); return; }
      if (isSigBlank()) { showErr('서명을 입력해주세요.'); return; }
      const btn = document.getElementById('btnSendRenew');
      btn.disabled = true;
      btn.textContent = '전송 중...';
      try {
        const res = await fetch('/api/apply/renewal', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            token,
            choice: '재계약',
            planIndex: Number(planSel.value),
            signatureDataUrl: canvas.toDataURL('image/png'),
          }),
        });
        const json = await res.json();
        if (res.ok && json.ok) {
          formBox.style.display = 'none';
          document.getElementById('doneTitle').textContent = '재계약 신청이 접수되었습니다';
          document.getElementById('doneDesc').textContent = '담당자가 입금 확인 후 연장계약서를 이메일로 발송해드립니다.';
          doneBox.style.display = 'block';
        } else {
          showErr(json.error || '처리 중 오류가 발생했습니다.');
          btn.disabled = false;
          btn.textContent = '재계약 신청';
        }
      } catch (err) {
        showErr(String(err));
        btn.disabled = false;
        btn.textContent = '재계약 신청';
      }
    });

    document.getElementById('btnEnd').addEventListener('click', async () => {
      document.getElementById('btnRenew').disabled = true;
      const btn = document.getElementById('btnEnd');
      btn.disabled = true;
      btn.textContent = '처리 중...';
      try {
        const res = await fetch('/api/apply/renewal', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token, choice: '계약만료' }),
        });
        const json = await res.json();
        if (res.ok && json.ok) {
          formBox.style.display = 'none';
          document.getElementById('doneTitle').textContent = '퇴실 안내가 접수되었습니다';
          document.getElementById('doneDesc').textContent = '사업자등록 이전/폐업 증빙 제출 링크를 이메일로 보내드렸습니다. 계약 종료 후 7일 이내 제출해주세요.';
          doneBox.style.display = 'block';
        } else {
          showErr(json.error || '처리 중 오류가 발생했습니다.');
          document.getElementById('btnRenew').disabled = false;
          btn.disabled = false;
          btn.textContent = '📤 계약 만료 — 퇴실하겠습니다';
        }
      } catch (err) {
        showErr(String(err));
        document.getElementById('btnRenew').disabled = false;
        btn.disabled = false;
        btn.textContent = '📤 계약 만료 — 퇴실하겠습니다';
      }
    });
  </script>
  </body></html>`;
}

export async function GET(req: Request) {
  const token = new URL(req.url).searchParams.get("token") || "";
  const data = verifyRenewalToken(token);
  return new Response(choicePageHtml(token, data), {
    status: data ? 200 : 403,
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const token = String(body?.token || "");
  const choice = String(body?.choice || "");
  const data = verifyRenewalToken(token);

  if (!data) {
    return Response.json({ ok: false, error: "링크가 만료되었거나 유효하지 않습니다." }, { status: 403 });
  }
  if (choice !== "재계약" && choice !== "계약만료") {
    return Response.json({ ok: false, error: "선택값이 올바르지 않습니다." }, { status: 400 });
  }

  try {
    if (choice === "재계약") {
      const planIndex = Number(body?.planIndex);
      const signatureDataUrl = String(body?.signatureDataUrl || "");
      const plan = PLAN_OPTIONS[planIndex];
      if (!plan) {
        return Response.json({ ok: false, error: "재계약 플랜을 선택해주세요." }, { status: 400 });
      }
      if (data.bizType === "법인사업자" && (plan.label.startsWith("베이직") || plan.label.startsWith("단기형"))) {
        return Response.json(
          { ok: false, error: "법인사업자는 베이직·단기형 플랜으로 사업자등록이 불가능합니다. 스탠다드(법인) 이상 플랜을 선택해주세요." },
          { status: 400 },
        );
      }
      if (!signatureDataUrl.startsWith("data:")) {
        return Response.json({ ok: false, error: "서명을 입력해주세요." }, { status: 400 });
      }
      // 금액·기간·종료일은 클라이언트 입력을 신뢰하지 않고, 서버가 가진 PLAN_OPTIONS 로 직접 계산한다.
      const newStart = new Date(data.endDate + "T00:00:00");
      newStart.setDate(newStart.getDate() + 1);
      const proposedEnd = new Date(newStart);
      proposedEnd.setMonth(proposedEnd.getMonth() + plan.months);
      proposedEnd.setDate(proposedEnd.getDate() - 1);
      const proposedEndDate = proposedEnd.toISOString().slice(0, 10);
      const totalPaid = Math.round(plan.rent * plan.months * 1.1);

      const { signatureUrl } = await recordRenewalChoice(data.contractNo, choice, {
        desiredMonths: plan.months,
        proposedEndDate,
        totalPaid,
        signatureDataUrl,
      });

      const approveToken = signRenewApproveToken(
        {
          contractNo: data.contractNo,
          tenantName: data.tenantName,
          tenantEmail: data.tenantEmail,
          currentEndDate: data.endDate,
          proposedEndDate,
          monthlyRent: plan.rent,
          planLabel: plan.label,
          roomNo: data.roomNo,
          totalPaid,
          signatureUrl: signatureUrl || "",
        },
        14 * 24 * 60 * 60 * 1000,
      );
      const approveUrl = `${SITE_URL}/api/apply/renew-approve?token=${encodeURIComponent(approveToken)}`;

      await sendTelegramMessage(
        `<b>[재계약 요청] ${data.contractNo}</b>\n성명: ${data.tenantName}\n현재 종료일: ${data.endDate}\n플랜: ${plan.label}\n새 종료일(희망): ${proposedEndDate}\n💰 신고 입금액: ${totalPaid.toLocaleString("ko-KR")}원\n\n승인: ${approveUrl}`,
      );

      return Response.json({ ok: true, choice });
    }

    // 계약만료
    await recordRenewalChoice(data.contractNo, choice);

    const moveoutToken = signMoveoutToken(
      { contractNo: data.contractNo, tenantName: data.tenantName, tenantEmail: data.tenantEmail, endDate: data.endDate },
      30 * 24 * 60 * 60 * 1000,
    );
    const moveoutUrl = `${SITE_URL}/api/apply/moveout?token=${encodeURIComponent(moveoutToken)}`;

    await sendEmail({
      to: data.tenantEmail,
      subject: `[OASIS] 퇴실 절차 안내 — 사업자등록 이전/폐업 증빙 제출 (${data.contractNo})`,
      html: `<p>${data.tenantName}님, 계약 종료(${data.endDate}) 확인이 접수되었습니다.</p>
        <p>계약 종료 후 <b>7일 이내</b> 사업자등록 주소 이전 또는 폐업 증빙 서류를 아래 링크에서 제출해주세요.
        기한을 넘기면 지연일수(최초 7일 포함)만큼 이용보증금에서 1일당 보증금의 30분의 1이 차감되며,
        초과 시 지연이자가 별도 청구됩니다.</p>
        <p><a href="${moveoutUrl}">${moveoutUrl}</a></p>
        <p>문의: 카카오톡 채널 또는 010-2356-8836</p>`,
    });

    await sendTelegramMessage(
      `<b>[계약만료 확인] ${data.contractNo}</b>\n성명: ${data.tenantName}\n종료일: ${data.endDate}\n퇴실 증빙 제출 안내 이메일을 발송했습니다.`,
    );

    return Response.json({ ok: true, choice, moveoutUrl });
  } catch (err) {
    console.error(err);
    return Response.json({ ok: false, error: String(err) }, { status: 500 });
  }
}
