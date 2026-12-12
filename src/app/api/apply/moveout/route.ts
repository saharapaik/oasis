import {
  sendEmail,
  sendTelegramMessage,
  signDepositApproveToken,
  submitMoveoutProof,
  verifyMoveoutToken,
} from "@/lib/apply";
import { SITE_URL } from "@/lib/site";

function pageHtml(token: string, data: ReturnType<typeof verifyMoveoutToken>) {
  if (!data) {
    return `<html><body style="font-family:sans-serif;text-align:center;padding:60px;">
      <h2>링크가 만료되었거나 유효하지 않습니다</h2>
      <p>문의: 010-2356-8836</p></body></html>`;
  }
  return `<!DOCTYPE html><html lang="ko"><head><meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>이전증빙 제출 — ${data.contractNo}</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: 'Malgun Gothic', sans-serif; max-width: 460px; margin: 40px auto; padding: 0 16px; color: #3C332A; }
    .card { background: #F5F1E8; border-radius: 12px; padding: 18px; margin: 16px 0; font-size: 14px; line-height: 1.7; }
    .card b { color: #3C332A; }
    input[type=file] { width: 100%; padding: 10px; border: 1px dashed #ccc; border-radius: 8px; margin: 10px 0; }
    img#preview { max-width: 100%; border-radius: 8px; margin: 10px 0; display: none; }
    button { width: 100%; padding: 16px; margin-top: 12px; background: #7A9D7C; color: #fff; border: none; border-radius: 10px; font-size: 16px; font-weight: 700; cursor: pointer; }
    button:disabled { background: #B9C7BA; cursor: not-allowed; }
    .note { font-size: 12px; color: #8A8070; margin-top: 10px; }

    #doneBox { display: none; text-align: center; padding: 36px 10px; }
    #doneBox .check { width: 84px; height: 84px; margin: 0 auto 20px; border-radius: 50%; background: #7A9D7C; display: flex; align-items: center; justify-content: center; }
    #doneBox .check svg { width: 46px; height: 46px; }
    #doneBox h1 { font-size: 22px; margin: 0 0 10px; }
    #doneBox p { font-size: 15px; color: #6B6155; line-height: 1.6; }
    #doneBox .amount { font-size: 20px; font-weight: 800; color: #7A9D7C; }

    #errBox { display: none; text-align: center; padding: 20px 10px; color: #C0564E; }
  </style></head><body>

  <div id="formBox">
    <h2>사업자등록 이전/폐업 증빙 제출</h2>
    <div class="card">
      <div><b>계약번호</b> ${data.contractNo}</div>
      <div><b>성명</b> ${data.tenantName}</div>
      <div><b>계약 종료일</b> ${data.endDate}</div>
    </div>
    <p>사업자등록 정정신고서, 폐업신고 확인서, 또는 변경된 사업자등록증 사본을 사진/PDF로 첨부해주세요.</p>
    <input type="file" id="proofFile" accept="image/*,application/pdf">
    <img id="preview">
    <button id="submitBtn" disabled>제출</button>
    <div class="note">계약 종료일로부터 7일 이내 제출하면 지연손해금이 발생하지 않습니다.</div>
  </div>

  <div id="doneBox">
    <div class="check"><svg viewBox="0 0 24 24" fill="none"><path d="M5 13l4 4L19 7" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg></div>
    <h1>제출 완료</h1>
    <p id="doneDesc"></p>
  </div>

  <div id="errBox"></div>

  <script>
    const token = ${JSON.stringify(token)};
    let proofDataUrl = null;
    const fileInput = document.getElementById('proofFile');
    const preview = document.getElementById('preview');
    const submitBtn = document.getElementById('submitBtn');

    fileInput.addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        proofDataUrl = reader.result;
        submitBtn.disabled = false;
        if (file.type.startsWith('image/')) {
          preview.src = proofDataUrl;
          preview.style.display = 'block';
        } else {
          preview.style.display = 'none';
        }
      };
      reader.readAsDataURL(file);
    });

    submitBtn.addEventListener('click', async () => {
      if (!proofDataUrl) return;
      submitBtn.disabled = true;
      submitBtn.textContent = '제출 중...';
      try {
        const res = await fetch('/api/apply/moveout', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token, proofDataUrl }),
        });
        const json = await res.json();
        if (res.ok && json.ok) {
          document.getElementById('formBox').style.display = 'none';
          let desc = '';
          if (json.delayDays > 0) {
            desc = '지연일수 ' + json.delayDays + '일 — 이용보증금에서 ' + json.penalty.toLocaleString() + '원이 차감되어 ' +
              '<span class="amount">' + json.refundAmount.toLocaleString() + '원</span> 반환될 예정입니다.';
            if (json.interest > 0) desc += ' (초과 지연이자 ' + json.interest.toLocaleString() + '원 별도 청구)';
          } else {
            desc = '기한 내 제출 확인 — 이용보증금 <span class="amount">50,000원</span> 전액 반환될 예정입니다.';
          }
          desc += ' 담당자 확인 후 반환 처리됩니다.';
          document.getElementById('doneDesc').innerHTML = desc;
          document.getElementById('doneBox').style.display = 'block';
        } else {
          document.getElementById('errBox').textContent = json.error || '처리 중 오류가 발생했습니다.';
          document.getElementById('errBox').style.display = 'block';
          submitBtn.disabled = false;
          submitBtn.textContent = '제출';
        }
      } catch (err) {
        document.getElementById('errBox').textContent = String(err);
        document.getElementById('errBox').style.display = 'block';
        submitBtn.disabled = false;
        submitBtn.textContent = '제출';
      }
    });
  </script>
  </body></html>`;
}

export async function GET(req: Request) {
  const token = new URL(req.url).searchParams.get("token") || "";
  const data = verifyMoveoutToken(token);
  return new Response(pageHtml(token, data), {
    status: data ? 200 : 403,
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const token = String(body?.token || "");
  const proofDataUrl = String(body?.proofDataUrl || "");
  const data = verifyMoveoutToken(token);

  if (!data) {
    return Response.json({ ok: false, error: "링크가 만료되었거나 유효하지 않습니다." }, { status: 403 });
  }
  if (!proofDataUrl.startsWith("data:")) {
    return Response.json({ ok: false, error: "첨부파일을 선택해주세요." }, { status: 400 });
  }

  try {
    const result = await submitMoveoutProof(data.contractNo, proofDataUrl);
    if (!result.ok) {
      return Response.json({ ok: false, error: result.error || "처리 중 오류가 발생했습니다." }, { status: 500 });
    }

    const depositApproveToken = signDepositApproveToken(
      {
        contractNo: data.contractNo,
        tenantName: result.tenantName || data.tenantName,
        tenantEmail: result.tenantEmail || data.tenantEmail,
        refundBank: result.refundBank || "",
        refundAccountNo: result.refundAccountNo || "",
        depositorName: result.depositorName || "",
        penalty: result.penalty || 0,
        interest: result.interest || 0,
        refundAmount: result.refundAmount ?? 50000,
      },
      30 * 24 * 60 * 60 * 1000,
    );
    const depositApproveUrl = `${SITE_URL}/api/apply/deposit-approve?token=${encodeURIComponent(depositApproveToken)}`;

    await sendTelegramMessage(
      [
        `<b>[이전증빙 제출] ${data.contractNo}</b>`,
        `지연일수: ${result.delayDays ?? 0}일`,
        `차감액: ${(result.penalty ?? 0).toLocaleString()}원 / 지연이자: ${(result.interest ?? 0).toLocaleString()}원`,
        `반환예정액: ${(result.refundAmount ?? 50000).toLocaleString()}원`,
        result.fileUrl ? `증빙파일: ${result.fileUrl}` : "",
        `\n보증금 반환 처리: ${depositApproveUrl}`,
      ]
        .filter(Boolean)
        .join("\n"),
    );

    return Response.json({
      ok: true,
      delayDays: result.delayDays ?? 0,
      penalty: result.penalty ?? 0,
      interest: result.interest ?? 0,
      refundAmount: result.refundAmount ?? 50000,
    });
  } catch (err) {
    console.error(err);
    return Response.json({ ok: false, error: String(err) }, { status: 500 });
  }
}
