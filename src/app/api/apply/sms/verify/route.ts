import { NextResponse } from "next/server";
import { signVerifiedToken, verifyOtpTokenRaw } from "@/lib/apply";

export async function POST(req: Request) {
  try {
    const { token, phone, code } = (await req.json()) as {
      token?: string;
      phone?: string;
      code?: string;
    };
    if (!token || !phone || !code) {
      return NextResponse.json({ error: "입력값이 부족합니다." }, { status: 400 });
    }
    const payload = verifyOtpTokenRaw(token);
    if (!payload) {
      return NextResponse.json({ error: "인증번호가 만료되었거나 유효하지 않습니다. 다시 받아주세요." }, { status: 400 });
    }
    if (payload.phone !== phone || payload.code !== code) {
      return NextResponse.json({ error: "인증번호가 일치하지 않습니다." }, { status: 400 });
    }
    const verifiedToken = signVerifiedToken(phone);
    return NextResponse.json({ verifiedToken });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "인증 확인 중 오류가 발생했습니다." }, { status: 500 });
  }
}
