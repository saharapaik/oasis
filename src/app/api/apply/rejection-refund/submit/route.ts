import { NextResponse } from "next/server";
import { sendTelegramMessage, submitRejectionRefund } from "@/lib/apply";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      contractNo?: string;
      identifier?: string;
      reasonNote?: string;
      noticeDataUrl?: string;
    };
    if (!body.contractNo?.trim() || !body.identifier?.trim() || !body.noticeDataUrl) {
      return NextResponse.json({ error: "계약번호, 연락처(또는 이메일), 반려통지서를 모두 입력해주세요." }, { status: 400 });
    }

    const result = await submitRejectionRefund({
      contractNo: body.contractNo.trim(),
      identifier: body.identifier.trim(),
      reasonNote: body.reasonNote || "",
      noticeDataUrl: body.noticeDataUrl,
    });
    if (!result.ok) {
      return NextResponse.json({ error: result.error || "신청에 실패했습니다." }, { status: 400 });
    }

    await sendTelegramMessage(
      [
        `<b>[사업자등록 반려 환불 신청] ${body.contractNo.trim()}</b>`,
        `성명: ${result.tenantName}`,
        `환불 예정액: ${(result.totalPaid || 0).toLocaleString("ko-KR")}원`,
        body.reasonNote ? `반려사유 메모: ${body.reasonNote}` : "",
        result.noticeUrl ? `반려통지서: ${result.noticeUrl}` : "",
        "",
        "시트에서 반려통지서 확인 후 메뉴 \"⑤ 사업자등록 반려환불 처리\"로 처리해주세요.",
      ]
        .filter(Boolean)
        .join("\n"),
    );

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "처리 중 오류가 발생했습니다. 카카오톡으로 문의해주세요." }, { status: 500 });
  }
}
