import { recordRenewalChoice, sendTelegramMessage, verifyRenewalToken } from "@/lib/apply";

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
    <div class="note">선택 즉시 담당자에게 전달되며, 담당자가 연락드려 절차를 안내합니다.</div>
  </div>

  <div id="doneBox">
    <div class="check"><svg viewBox="0 0 24 24" fill="none"><path d="M5 13l4 4L19 7" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg></div>
    <h1 id="doneTitle">접수되었습니다</h1>
    <p id="doneDesc"></p>
  </div>

  <div id="errBox"></div>

  <script>
    const token = ${JSON.stringify(token)};
    const formBox = document.getElementById('formBox');
    const doneBox = document.getElementById('doneBox');
    const errBox = document.getElementById('errBox');

    async function submitChoice(choice, label, desc) {
      document.getElementById('btnRenew').disabled = true;
      document.getElementById('btnEnd').disabled = true;
      try {
        const res = await fetch('/api/apply/renewal', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token, choice }),
        });
        const json = await res.json();
        if (res.ok && json.ok) {
          formBox.style.display = 'none';
          document.getElementById('doneTitle').textContent = label;
          document.getElementById('doneDesc').textContent = desc;
          doneBox.style.display = 'block';
        } else {
          errBox.textContent = json.error || '처리 중 오류가 발생했습니다.';
          errBox.style.display = 'block';
          document.getElementById('btnRenew').disabled = false;
          document.getElementById('btnEnd').disabled = false;
        }
      } catch (err) {
        errBox.textContent = String(err);
        errBox.style.display = 'block';
        document.getElementById('btnRenew').disabled = false;
        document.getElementById('btnEnd').disabled = false;
      }
    }

    document.getElementById('btnRenew').addEventListener('click', () => {
      submitChoice('재계약', '재계약 요청이 접수되었습니다', '담당자가 곧 연락드려 재계약 절차를 안내합니다.');
    });
    document.getElementById('btnEnd').addEventListener('click', () => {
      submitChoice('계약만료', '퇴실 안내가 접수되었습니다', '계약 종료일에 맞춰 사업자등록 이전 등 안내사항을 확인해주세요.');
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
    await recordRenewalChoice(data.contractNo, choice);
    const label = choice === "재계약" ? "🔄 재계약 희망" : "📤 계약 만료(퇴실) 확인";
    await sendTelegramMessage(
      `<b>[계약 만료 ${data.which} 안내] 임차인 선택 접수</b>\n계약번호: ${data.contractNo}\n성명: ${data.tenantName}\n종료일: ${data.endDate}\n선택: ${label}`,
    );
    return Response.json({ ok: true });
  } catch (err) {
    console.error(err);
    return Response.json({ ok: false, error: String(err) }, { status: 500 });
  }
}
