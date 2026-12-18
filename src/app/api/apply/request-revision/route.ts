import { getContractStatus, requestRevision, sendEmail, verifyApproveToken } from "@/lib/apply";
import { SITE_URL } from "@/lib/site";

// approve/route.ts 와 같은 승인 토큰·같은 "대기" 상태 목록을 쓴다 — 이미 승인됐거나
// 이미 보완요청을 보낸 계약에는 다시 처리하지 않는다.
const PENDING_STATUSES = ["신청접수(담당자 확인 대기)", "⚠️SMS우회 신청접수(담당자 확인 대기)"];

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const token = String(body?.token || "");
  const reason = String(body?.reason || "").trim();
  const data = verifyApproveToken(token);

  if (!data) {
    return Response.json({ ok: false, error: "링크가 만료되었거나 유효하지 않습니다." }, { status: 403 });
  }
  if (!reason) {
    return Response.json({ ok: false, error: "보완이 필요한 항목을 하나 이상 선택하거나 입력해주세요." }, { status: 400 });
  }
  const currentStatus = await getContractStatus(data.contractNo).catch(() => null);
  if (currentStatus !== null && !PENDING_STATUSES.includes(currentStatus)) {
    return Response.json(
      { ok: false, error: `이미 처리된 계약입니다 (현재 상태: ${currentStatus}).` },
      { status: 409 },
    );
  }

  try {
    const result = await requestRevision(data.contractNo, reason);
    await sendEmail({
      to: result.tenantEmail,
      subject: `[OASIS] 신청 서류 보완 요청 (${data.contractNo})`,
      html: `<p>${result.tenantName}님, 제출해주신 비대면 계약 신청서(계약번호 ${data.contractNo})를 확인하는 중
        아래 내용의 보완이 필요합니다.</p>
        <blockquote style="border-left:3px solid #7A9D7C;margin:12px 0;padding:8px 16px;color:#5D4E37;background:#F5F1E8;white-space:pre-wrap;">${reason}</blockquote>
        <p>번거로우시겠지만 아래 링크에서 안내드린 부분을 확인하여 다시 신청해주세요. 확인되는 대로 빠르게 처리해드리겠습니다.<br>
        <a href="${SITE_URL}/apply.html">${SITE_URL}/apply.html</a></p>
        <p>문의: 카카오톡 채널 또는 010-2356-8836</p>`,
    });
    return Response.json({ ok: true, email: result.tenantEmail });
  } catch (err) {
    console.error(err);
    return Response.json({ ok: false, error: String(err) }, { status: 500 });
  }
}
