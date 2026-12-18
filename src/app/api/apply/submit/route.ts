import { NextResponse } from "next/server";
import {
  makeContractNo,
  postToSheet,
  notifyAdmins,
  sendKakaoImages,
  sendTelegramPhoto,
  signApproveToken,
  useCoupon,
  verifyVerifiedToken,
} from "@/lib/apply";

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

type ApplyPayload = {
  verifiedToken?: string;
  tenantName?: string;
  tenantBirth?: string;
  phone?: string;
  tenantAddress?: string;
  tenantEmail?: string;
  bizRegNo?: string;
  foreignRegNo?: string;
  bizType?: string;
  planLabel?: string;
  startDate?: string;
  endDate?: string;
  monthlyRent?: string;
  refundBank?: string;
  refundAccountNo?: string;
  depositorName?: string;
  idPhotoDataUrl?: string;
  signatureDataUrl?: string;
  totalPaid?: number;
  couponCode?: string;
  agreePaid?: boolean;
  agreePrivacy?: boolean;
  agreeDeposit?: boolean;
  agreePledge?: boolean;
};

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as ApplyPayload;

    const required: (keyof ApplyPayload)[] = [
      "verifiedToken",
      "tenantName",
      "tenantBirth",
      "phone",
      "tenantEmail",
      "refundBank",
      "refundAccountNo",
      "depositorName",
      "idPhotoDataUrl",
      "signatureDataUrl",
    ];
    for (const key of required) {
      if (!body[key]) {
        return NextResponse.json({ error: `필수 항목이 비어 있습니다: ${key}` }, { status: 400 });
      }
    }
    if (!body.agreePaid || !body.agreePrivacy || !body.agreeDeposit || !body.agreePledge) {
      return NextResponse.json({ error: "필수 동의 항목에 모두 체크해주세요." }, { status: 400 });
    }
    if (
      body.bizType === "법인사업자" &&
      ((body.planLabel || "").startsWith("베이직") || (body.planLabel || "").startsWith("단기형"))
    ) {
      return NextResponse.json(
        { error: "법인사업자는 베이직·단기형 플랜으로 사업자등록이 불가능합니다. 스탠다드(법인) 이상 플랜을 선택해주세요." },
        { status: 400 },
      );
    }
    if (!verifyVerifiedToken(body.verifiedToken!, body.phone!)) {
      return NextResponse.json(
        { error: "휴대전화 본인확인이 완료되지 않았습니다. 인증번호를 다시 확인해주세요." },
        { status: 400 },
      );
    }
    const contractNo = makeContractNo();
    const nameMatch = body.depositorName!.trim() === body.tenantName!.trim();
    const smsBypassed = process.env.SMS_BYPASS === "true";

    // 쿠폰은 클라이언트가 보낸 할인액을 신뢰하지 않고, 제출 시점에 서버가 다시 한번
    // 유효성(존재+미사용)을 확인하고 그 즉시 소비(사용처리)한다 — 재사용 방지.
    let couponDiscount = 0;
    const couponCode = (body.couponCode || "").trim();
    if (couponCode) {
      const result = await useCoupon(couponCode, contractNo);
      if (!result.ok) {
        return NextResponse.json({ error: result.error || "쿠폰 코드를 확인해주세요." }, { status: 400 });
      }
      couponDiscount = result.discount || 0;
    }

    const summary = [
      smsBypassed ? `⚠️ <b>SMS 인증 우회(테스트) 모드</b>` : "",
      `<b>[비대면 계약 신청] ${contractNo}</b>`,
      `성명: ${body.tenantName} (${body.tenantBirth})`,
      `연락처: ${body.phone}`,
      `플랜: ${body.planLabel || "-"}`,
      `기간: ${body.startDate || "-"} ~ ${body.endDate || "-"}`,
      couponCode ? `🎟️ 쿠폰 적용: ${couponCode} (-${couponDiscount.toLocaleString("ko-KR")}원)` : "",
      `💰 신고 입금액: <b>${(body.totalPaid || 0).toLocaleString("ko-KR")}원</b>`,
      `환급계좌: ${body.refundBank} ${body.refundAccountNo} (${body.depositorName}) ${nameMatch ? "✅일치" : "⚠️불일치"}`,
    ]
      .filter(Boolean)
      .join("\n");

    // 구글 Apps Script 쪽으로 가는 키는 한글 깨짐 이슈를 피하려고 영문 키만 쓴다.
    // 시트에 표시되는 한글 컬럼명은 scripts/google-apps-script-apply-log.gs 쪽에서 매핑한다.
    // 신분증·서명 이미지는 Apps Script 가 구글 드라이브에 저장하고 그 링크를 돌려준다
    // (링크는 승인 토큰에 실어 보내 나중에 PDF 생성 시 그대로 가져다 쓴다).
    const sheetResult = await postToSheet(null, {
      contractNo,
      receivedAt: new Date().toISOString(),
      name: body.tenantName!,
      birth: body.tenantBirth!,
      phone: body.phone!,
      address: body.tenantAddress || "",
      email: body.tenantEmail!,
      bizRegNo: body.bizRegNo || "",
      foreignRegNo: body.foreignRegNo || "",
      bizType: body.bizType || "개인사업자",
      planLabel: body.planLabel || "",
      roomNo: "",
      startDate: body.startDate || "",
      endDate: body.endDate || "",
      rent: body.monthlyRent || "",
      bank: body.refundBank!,
      accountNo: body.refundAccountNo!,
      depositor: body.depositorName!,
      totalPaid: body.totalPaid || 0,
      couponCode: couponCode,
      couponDiscount: couponDiscount,
      nameMatch: nameMatch ? "일치" : "불일치",
      smsVerified: smsBypassed ? "우회(테스트)" : "완료",
      status: smsBypassed ? "⚠️SMS우회 신청접수(담당자 확인 대기)" : "신청접수(담당자 확인 대기)",
      idPhotoDataUrl: body.idPhotoDataUrl!,
      signatureDataUrl: body.signatureDataUrl!,
    });
    const idPhotoUrl = String(sheetResult.idPhotoUrl || "");
    const signatureUrl = String(sheetResult.signatureUrl || "");

    const approveToken = signApproveToken(
      {
        contractNo,
        tenantName: body.tenantName!,
        tenantBirth: body.tenantBirth!,
        phone: body.phone!,
        tenantAddress: body.tenantAddress || "",
        tenantEmail: body.tenantEmail!,
        planLabel: body.planLabel || "",
        startDate: body.startDate || "",
        endDate: body.endDate || "",
        monthlyRent: Number(body.monthlyRent || 0),
        refundBank: body.refundBank!,
        refundAccountNo: body.refundAccountNo!,
        depositorName: body.depositorName!,
        totalPaid: body.totalPaid || 0,
        couponDiscount,
        idPhotoUrl,
        signatureUrl,
      },
      SEVEN_DAYS_MS,
    );
    const approveUrl = `https://oasis-study.vercel.app/api/apply/approve?token=${encodeURIComponent(approveToken)}`;

    await notifyAdmins(summary + `\n\n승인: ${approveUrl}`);
    await sendTelegramPhoto(body.idPhotoDataUrl!, `[${contractNo}] 신분증 사본 — ${body.tenantName}`);
    await sendTelegramPhoto(body.signatureDataUrl!, `[${contractNo}] 서명 — ${body.tenantName}`);
    const kakaoImages = [
      idPhotoUrl ? { driveViewUrl: idPhotoUrl, caption: `[${contractNo}] 신분증 사본 — ${body.tenantName}` } : null,
      signatureUrl ? { driveViewUrl: signatureUrl, caption: `[${contractNo}] 서명 — ${body.tenantName}` } : null,
    ].filter((v): v is { driveViewUrl: string; caption: string } => v !== null);
    if (kakaoImages.length > 0) await sendKakaoImages(kakaoImages);

    return NextResponse.json({ ok: true, contractNo });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "신청 처리 중 오류가 발생했습니다. 카카오톡으로 문의해주세요." }, { status: 500 });
  }
}
