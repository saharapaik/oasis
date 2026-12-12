import { NextResponse } from "next/server";
import { validateCoupon } from "@/lib/apply";

export async function POST(req: Request) {
  try {
    const { code } = (await req.json()) as { code?: string };
    if (!code || !code.trim()) {
      return NextResponse.json({ ok: false, error: "쿠폰 코드를 입력해주세요." }, { status: 400 });
    }
    const result = await validateCoupon(code.trim());
    return NextResponse.json(result, { status: result.ok ? 200 : 400 });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ ok: false, error: "쿠폰 확인 중 오류가 발생했습니다." }, { status: 500 });
  }
}
