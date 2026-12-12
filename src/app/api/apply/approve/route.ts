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
    body { font-family: 'Malgun Gothic', sans-serif; max-width: 480px; margin: 40px auto; padding: 0 16px; color: #3C332A; }
    table { width: 100%; border-collapse: collapse; margin: 16px 0; }
    th, td { border: 1px solid #ddd; padding: 8px; font-size: 14px; text-align: left; }
    th { background: #F5F1E8; width: 110px; }
    input[type=text] { width: 100%; padding: 10px; border: 1px solid #ccc; border-radius: 6px; font-size: 16px; }
    button { width: 100%; padding: 14px; margin-top: 16px; background: #7A9D7C; color: #fff; border: none; border-radius: 8px; font-size: 15px; font-weight: 700; cursor: pointer; }
  </style></head><body>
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
  <form method="POST" action="/api/apply/approve">
    <input type="hidden" name="token" value="${token}">
    <label>배정 호실</label>
    <input type="text" name="roomNo" placeholder="예: 94" required>
    <button type="submit">✅ 승인 — 계약서 생성 및 발송</button>
  </form>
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
  const form = await req.formData();
  const token = String(form.get("token") || "");
  const roomNo = String(form.get("roomNo") || "").trim();
  const data = verifyApproveToken(token);

  if (!data) {
    return new Response("<h2>링크가 만료되었거나 유효하지 않습니다.</h2>", {
      status: 403,
      headers: { "Content-Type": "text/html; charset=utf-8" },
    });
  }
  if (!roomNo) {
    return new Response("<h2>호실 번호를 입력해주세요.</h2>", {
      status: 400,
      headers: { "Content-Type": "text/html; charset=utf-8" },
    });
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

    return new Response(
      `<h2>완료되었습니다</h2><p>${data.tenantEmail} 로 계약서 2건(계약서+서약서+확인서, 전대동의서)을 발송했습니다.</p>`,
      { headers: { "Content-Type": "text/html; charset=utf-8" } },
    );
  } catch (err) {
    console.error(err);
    return new Response(`<h2>처리 중 오류가 발생했습니다</h2><pre>${String(err)}</pre>`, {
      status: 500,
      headers: { "Content-Type": "text/html; charset=utf-8" },
    });
  }
}
