import { NextResponse } from "next/server";
import {
  makeContractNo,
  postToSheet,
  sendTelegramMessage,
  sendTelegramPhoto,
  signApproveToken,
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
  agreePaid?: boolean;
  agreePrivacy?: boolean;
  agreeDeposit?: boolean;
  agreePledge?: boolean;
};

const GENERATOR_BASE = "https://oasis-study.vercel.app/tools/oasis-contract-generator.html";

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
    if (!verifyVerifiedToken(body.verifiedToken!, body.phone!)) {
      return NextResponse.json(
        { error: "휴대전화 본인확인이 완료되지 않았습니다. 인증번호를 다시 확인해주세요." },
        { status: 400 },
      );
    }
    const contractNo = makeContractNo();
    const nameMatch = body.depositorName!.trim() === body.tenantName!.trim();
    const smsBypassed = process.env.SMS_BYPASS === "true";

    const generatorUrl =
      `${GENERATOR_BASE}?name=${encodeURIComponent(body.tenantName!)}` +
      `&phone=${encodeURIComponent(body.phone!)}` +
      `&address=${encodeURIComponent(body.tenantAddress || "")}` +
      `&start=${encodeURIComponent(body.startDate || "")}` +
      `&end=${encodeURIComponent(body.endDate || "")}` +
      `&rent=${encodeURIComponent(body.monthlyRent || "")}`;

    const summary = [
      smsBypassed ? `⚠️ <b>SMS 인증 우회(테스트) 모드로 접수됨 — 발신번호 승인 전 임시 상태</b>` : "",
      `<b>[비대면 계약 신청] ${contractNo}</b>`,
      `성명: ${body.tenantName} (${body.tenantBirth})`,
      `연락처: ${body.phone} (${smsBypassed ? "SMS 인증 우회됨 — 실제 본인확인 아님" : "SMS 본인확인 완료"})`,
      `주소: ${body.tenantAddress || "-"}`,
      `이메일(연락용): ${body.tenantEmail} / 사업자등록번호: ${body.bizRegNo || "미보유(등록 완료 후 안내 → 그때 세금계산서 발급)"}`,
      `선택 플랜: ${body.planLabel || "-"}`,
      `희망 기간: ${body.startDate || "-"} ~ ${body.endDate || "-"} (호실은 담당자 배정)`,
      `환급계좌: ${body.refundBank} ${body.refundAccountNo} (예금주 ${body.depositorName}) — 성명 일치: ${nameMatch ? "✅ 일치" : "⚠️ 불일치, 확인 필요"}`,
      `입금 신고액: ${(body.totalPaid || 0).toLocaleString("ko-KR")}원 (본인 신고 — 실제 입금 여부는 은행 앱에서 대조 확인 필요) ⚠️ 입금확인 전까지 계약 미확정`,
      ``,
      `계약서 생성기(값 자동입력): ${generatorUrl}`,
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
      planLabel: body.planLabel || "",
      roomNo: "",
      startDate: body.startDate || "",
      endDate: body.endDate || "",
      rent: body.monthlyRent || "",
      bank: body.refundBank!,
      accountNo: body.refundAccountNo!,
      depositor: body.depositorName!,
      totalPaid: body.totalPaid || 0,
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
        idPhotoUrl,
        signatureUrl,
      },
      SEVEN_DAYS_MS,
    );
    const approveUrl = `https://oasis-study.vercel.app/api/apply/approve?token=${encodeURIComponent(approveToken)}`;

    await sendTelegramMessage(
      summary + `\n\n입금 확인 후 승인: ${approveUrl}\n(승인 즉시 계약서 PDF 생성 + 고객 이메일 자동 발송)`,
    );
    await sendTelegramPhoto(body.idPhotoDataUrl!, `[${contractNo}] 신분증 사본 — ${body.tenantName}`);
    await sendTelegramPhoto(body.signatureDataUrl!, `[${contractNo}] 서명 — ${body.tenantName}`);

    return NextResponse.json({ ok: true, contractNo });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "신청 처리 중 오류가 발생했습니다. 카카오톡으로 문의해주세요." }, { status: 500 });
  }
}
