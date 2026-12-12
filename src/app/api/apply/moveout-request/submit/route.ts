import { NextResponse } from "next/server";
import {
  findContractForMoveout,
  sendEmail,
  sendTelegramMessage,
  signMoveoutToken,
} from "@/lib/apply";
import { SITE_URL } from "@/lib/site";

export async function POST(req: Request) {
  try {
    const { contractNo, identifier } = (await req.json()) as { contractNo?: string; identifier?: string };
    if (!contractNo?.trim() || !identifier?.trim()) {
      return NextResponse.json({ error: "계약번호와 연락처(또는 이메일)를 입력해주세요." }, { status: 400 });
    }

    const found = await findContractForMoveout(contractNo.trim(), identifier.trim());
    if (!found.ok) {
      return NextResponse.json({ error: found.error || "확인에 실패했습니다." }, { status: 400 });
    }

    const moveoutToken = signMoveoutToken(
      {
        contractNo: contractNo.trim(),
        tenantName: found.tenantName || "",
        tenantEmail: found.tenantEmail || "",
        endDate: found.endDate || "",
      },
      30 * 24 * 60 * 60 * 1000,
    );
    const moveoutUrl = `${SITE_URL}/api/apply/moveout?token=${encodeURIComponent(moveoutToken)}`;

    await sendEmail({
      to: found.tenantEmail || "",
      subject: `[OASIS] 퇴실 절차 안내 — 사업자등록 주소 이전/폐업 증빙 제출 (${contractNo.trim()})`,
      html: `<p>${found.tenantName}님, 요청하신 퇴실(계약종료) 절차 안내입니다.</p>
        <p>계약 종료 후 <b>7일 이내</b> 사업자등록 주소 이전 또는 폐업 증빙 서류를 아래 링크에서 제출해주세요.
        기한을 넘기면 지연일수(최초 7일 포함)만큼 이용보증금에서 1일당 보증금의 30분의 1이 차감되며,
        초과 시 지연이자가 별도 청구됩니다.</p>
        <p><a href="${moveoutUrl}">${moveoutUrl}</a></p>
        <p>문의: 카카오톡 채널 또는 010-2356-8836</p>`,
    });

    await sendTelegramMessage(
      `<b>[홈페이지 퇴실/계약종료 신청]</b>\n계약번호: ${contractNo.trim()}\n성명: ${found.tenantName}\n종료일: ${found.endDate}\n퇴실 증빙 제출 안내 이메일을 발송했습니다.`,
    );

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "처리 중 오류가 발생했습니다. 카카오톡으로 문의해주세요." }, { status: 500 });
  }
}
