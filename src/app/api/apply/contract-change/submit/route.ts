import { NextResponse } from "next/server";
import { notifyAdmins, sendTelegramPhoto } from "@/lib/apply";

/**
 * 비표준 건(계약자 명의 법인전환 등) 전용 1회성 제출 엔드포인트.
 * 구글시트/GAS 쪽은 전혀 건드리지 않는다 — 신분증·서명류와 동일하게 텔레그램으로만 담당자에게 전달하고
 * 서버/시트에는 저장하지 않는다(lib/apply.ts 상단 주석 참고). 최종 PDF 작성·발송은 담당자가 수동으로 한다.
 */
export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => null)) as {
      contractNo?: string;
      companyName?: string;
      stampDataUrl?: string;
    } | null;

    const contractNo = String(body?.contractNo || "").trim();
    const companyName = String(body?.companyName || "").trim();
    const stampDataUrl = String(body?.stampDataUrl || "");

    if (!contractNo || !stampDataUrl) {
      return NextResponse.json({ error: "필수 항목이 비어 있습니다." }, { status: 400 });
    }
    if (!/^data:image\/\w+;base64,/.test(stampDataUrl)) {
      return NextResponse.json({ error: "이미지 파일만 첨부할 수 있습니다." }, { status: 400 });
    }

    await notifyAdmins(
      [
        `<b>[계약자 변경 — 법인전환] ${contractNo}</b>`,
        companyName ? `법인명: ${companyName}` : "",
        "고객이 계약서 내용을 확인하고 법인 인감 날인 사진을 제출했습니다.",
        "확인 후 기존 도구로 최종 서명본 PDF를 만들어 발송해주세요.",
      ]
        .filter(Boolean)
        .join("\n"),
    );
    await sendTelegramPhoto(stampDataUrl, `[${contractNo}] 법인 인감 날인 — ${companyName || "계약자 변경"}`);

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "제출 처리 중 오류가 발생했습니다. 카카오톡으로 문의해주세요." }, { status: 500 });
  }
}
