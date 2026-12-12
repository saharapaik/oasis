import { NextResponse } from "next/server";
import { sendSms, signOtpToken } from "@/lib/apply";

const PHONE_RE = /^01[0-9]-?\d{3,4}-?\d{4}$/;

export async function POST(req: Request) {
  try {
    const { phone } = (await req.json()) as { phone?: string };
    if (!phone || !PHONE_RE.test(phone)) {
      return NextResponse.json({ error: "휴대전화 번호 형식이 올바르지 않습니다." }, { status: 400 });
    }
    const code = Math.floor(100000 + Math.random() * 900000).toString();
    const token = signOtpToken({ phone, code, exp: Date.now() + 5 * 60 * 1000 });

    // 발신번호(NCP_SMS_FROM) 승인 전 임시 테스트용. 운영 전환 시 반드시 SMS_BYPASS 를 끄거나 지워야 한다 —
    // 켜져 있으면 실제 문자 발송 없이 인증번호가 응답에 그대로 노출된다.
    const bypass = process.env.SMS_BYPASS === "true";
    if (bypass) {
      return NextResponse.json({ token, devCode: code, bypass: true });
    }

    await sendSms(phone, `[OASIS] 인증번호 ${code} (5분 이내 입력)`);

    return NextResponse.json({ token });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "인증번호 발송에 실패했습니다. 잠시 후 다시 시도해주세요." }, { status: 500 });
  }
}
