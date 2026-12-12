import {
  recordRenewalChoice,
  sendEmail,
  sendTelegramMessage,
  signMoveoutToken,
  signRenewApproveToken,
  verifyRenewalToken,
} from "@/lib/apply";
import { SITE_URL } from "@/lib/site";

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

    #renewPanel { display: none; margin-top: 18px; background: #F5F1E8; border-radius: 12px; padding: 16px; }
    #renewPanel label { font-size: 13px; font-weight: 700; display: block; margin-bottom: 6px; }
    #renewPanel select { width: 100%; padding: 10px; border-radius: 8px; border: 1px solid #ccc; font-size: 15px; }
    #renewPanel .preview { margin-top: 10px; font-size: 14px; }
    #renewPanel .preview b { color: #7A9D7C; }
    #btnSendRenew { margin-top: 14px; background: #7A9D7C; color: #fff; }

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
    <div class="choices">
      <button id="btnRenew">🔄 재계약을 희망합니다</button>
      <button id="btnEnd">📤 계약 만료 — 퇴실하겠습니다</button>
    </div>

    <div id="renewPanel">
      <label>희망 재계약 기간</label>
      <select id="months">
        <option value="1">1개월 연장</option>
        <option value="3" selected>3개월 연장</option>
        <option value="6">6개월 연장</option>
        <option value="12">12개월 연장</option>
      </select>
      <div class="preview">새 종료일(희망) → <b id="proposedEndPreview"></b></div>
      <button id="btnSendRenew">재계약 요청 보내기</button>
    </div>

    <div class="note">선택 즉시 담당자에게 전달되며, 담당자가 확인 후 최종 확정 연락을 드립니다.</div>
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
    const formBox = document.getElementById('formBox');
    const doneBox = document.getElementById('doneBox');
    const errBox = document.getElementById('errBox');
    const renewPanel = document.getElementById('renewPanel');
    const monthsSel = document.getElementById('months');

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
      const newStart = addDays(endDate, 1);
      return addMonthsMinusDay(newStart, monthsSel.value);
    }
    function updatePreview() {
      document.getElementById('proposedEndPreview').textContent = computeProposedEnd();
    }
    monthsSel.addEventListener('change', updatePreview);

    function showErr(msg) {
      errBox.textContent = msg;
      errBox.style.display = 'block';
    }

    document.getElementById('btnRenew').addEventListener('click', () => {
      document.getElementById('btnRenew').style.display = 'none';
      document.getElementById('btnEnd').style.display = 'none';
      renewPanel.style.display = 'block';
      updatePreview();
    });

    document.getElementById('btnSendRenew').addEventListener('click', async () => {
      const btn = document.getElementById('btnSendRenew');
      btn.disabled = true;
      btn.textContent = '전송 중...';
      try {
        const res = await fetch('/api/apply/renewal', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token, choice: '재계약', desiredMonths: Number(monthsSel.value), proposedEndDate: computeProposedEnd() }),
        });
        const json = await res.json();
        if (res.ok && json.ok) {
          formBox.style.display = 'none';
          document.getElementById('doneTitle').textContent = '재계약 요청이 접수되었습니다';
          document.getElementById('doneDesc').textContent = '담당자 확인 후 새 계약 종료일이 확정되면 이메일로 안내드립니다.';
          doneBox.style.display = 'block';
        } else {
          showErr(json.error || '처리 중 오류가 발생했습니다.');
          btn.disabled = false;
          btn.textContent = '재계약 요청 보내기';
        }
      } catch (err) {
        showErr(String(err));
        btn.disabled = false;
        btn.textContent = '재계약 요청 보내기';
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
      const desiredMonths = Number(body?.desiredMonths || 0);
      const proposedEndDate = String(body?.proposedEndDate || "");
      if (!desiredMonths || !proposedEndDate) {
        return Response.json({ ok: false, error: "재계약 기간을 선택해주세요." }, { status: 400 });
      }

      await recordRenewalChoice(data.contractNo, choice, { desiredMonths, proposedEndDate });

      const approveToken = signRenewApproveToken(
        {
          contractNo: data.contractNo,
          tenantName: data.tenantName,
          tenantEmail: data.tenantEmail,
          currentEndDate: data.endDate,
          proposedEndDate,
        },
        14 * 24 * 60 * 60 * 1000,
      );
      const approveUrl = `${SITE_URL}/api/apply/renew-approve?token=${encodeURIComponent(approveToken)}`;

      await sendTelegramMessage(
        `<b>[재계약 요청] ${data.contractNo}</b>\n성명: ${data.tenantName}\n현재 종료일: ${data.endDate}\n희망: +${desiredMonths}개월 → ${proposedEndDate}\n\n승인: ${approveUrl}`,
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
