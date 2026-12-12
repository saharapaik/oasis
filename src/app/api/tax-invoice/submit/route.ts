import { NextResponse } from "next/server";
import { sendTelegramMessage, signTaxInvoiceApproveToken } from "@/lib/apply";
import { SITE_URL } from "@/lib/site";

type Payload = {
  contractNo?: string;
  companyName?: string;
  repName?: string;
  bizRegNo?: string;
  email?: string;
  bizCertDataUrl?: string;
};

function must(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`환경변수 ${name} 이(가) 설정되지 않았습니다.`);
  return v;
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as Payload;

    const required: (keyof Payload)[] = [
      "contractNo",
      "companyName",
      "repName",
      "bizRegNo",
      "email",
      "bizCertDataUrl",
    ];
    for (const key of required) {
      if (!body[key]) {
        return NextResponse.json({ error: `필수 항목이 비어 있습니다: ${key}` }, { status: 400 });
      }
    }

    const url = must("TAX_INVOICE_GAS_URL");
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contractNo: body.contractNo,
        receivedAt: new Date().toISOString(),
        companyName: body.companyName,
        repName: body.repName,
        bizRegNo: body.bizRegNo,
        email: body.email,
        bizCertDataUrl: body.bizCertDataUrl,
        status: "신청접수(발급 대기)",
      }),
      redirect: "follow",
    });
    if (!res.ok) {
      throw new Error(`구글시트 기록 실패: ${await res.text().catch(() => "")}`);
    }
    const result = (await res.json().catch(() => ({}))) as { fileUrl?: string };

    const approveToken = signTaxInvoiceApproveToken(
      { contractNo: body.contractNo!, companyName: body.companyName!, email: body.email! },
      30 * 24 * 60 * 60 * 1000,
    );
    const approveUrl = `${SITE_URL}/api/tax-invoice/approve?token=${encodeURIComponent(approveToken)}`;

    await sendTelegramMessage(
      [
        `<b>[세금계산서 신청] ${body.contractNo}</b>`,
        `상호: ${body.companyName}`,
        `대표자: ${body.repName}`,
        `사업자등록번호: ${body.bizRegNo}`,
        `이메일: ${body.email}`,
        result.fileUrl ? `사업자등록증: ${result.fileUrl}` : "",
        `\n발급완료 처리: ${approveUrl}`,
      ]
        .filter(Boolean)
        .join("\n"),
    );

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "신청 처리 중 오류가 발생했습니다. 카카오톡으로 문의해주세요." }, { status: 500 });
  }
}
