import { sendTelegramMessage } from "@/lib/apply";

/** 임시 1회용 유틸 — 자주 쓰는 링크 모음을 텔레그램으로 보낸다. 사용 후 삭제할 것. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret) {
    const auth = req.headers.get("authorization");
    if (auth !== `Bearer ${secret}`) {
      return new Response("Unauthorized", { status: 401 });
    }
  }

  const msg = [
    "📎 <b>OASIS 자주 쓰는 링크 모음</b>",
    "",
    "<b>[고객에게 보내는 링크]</b>",
    "• 비대면 계약 신청서\nhttps://oasis-study.vercel.app/apply.html",
    "• 세금계산서 신청\nhttps://oasis-study.vercel.app/tax-invoice.html",
    "• 리뷰 이벤트 쿠폰(번호만 바꿔서 발급, 예: ?no=003)\nhttps://oasis-study.vercel.app/coupon-template.html?no=001",
    "• 카카오톡 채널\nhttp://pf.kakao.com/_gpqxnK",
    "• 홈페이지(요금·시설 안내)\nhttps://oasis-study.vercel.app",
    "",
    "<b>[직원용 도구]</b>",
    "• 계약서 수동 생성기(특이 계약용)\nhttps://oasis-study.vercel.app/tools/oasis-contract-generator.html",
    "• 할인쿠폰 발급: 구글시트 메뉴 \"OASIS 관리 → ④ 쿠폰 발급\"",
    "",
    "※ 승인 링크, 재계약/퇴실 선택 링크, 계약서 전문 미리보기 링크는 건별로 자동 발급되는 1회용 링크라 따로 저장할 필요 없음(텔레그램·이메일로 자동 발송됨).",
  ].join("\n");

  await sendTelegramMessage(msg);
  return Response.json({ ok: true });
}
