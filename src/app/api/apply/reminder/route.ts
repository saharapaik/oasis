import {
  findEndingSoonContracts,
  markReminderSent,
  sendEmail,
  sendSms,
  notifyAdmins,
  signRenewalToken,
} from "@/lib/apply";
import { SITE_URL } from "@/lib/site";

export const maxDuration = 30;

/**
 * Vercel Cron 이 매일 호출 — 계약 종료 10일전/3일전인 계약에 재계약/만료확인 선택 링크를 발송한다.
 * CRON_SECRET 환경변수가 설정되어 있으면 Vercel이 자동으로 보내는 Authorization 헤더로 검증한다.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret) {
    const auth = req.headers.get("authorization");
    if (auth !== `Bearer ${secret}`) {
      return new Response("Unauthorized", { status: 401 });
    }
  }

  const contracts = await findEndingSoonContracts();
  const sent: string[] = [];
  const failed: { contractNo: string; error: string }[] = [];

  for (const c of contracts) {
    try {
      const token = signRenewalToken(
        {
          contractNo: c.contractNo,
          tenantName: c.name,
          tenantEmail: c.email,
          endDate: c.endDate,
          monthlyRent: c.monthlyRent,
          roomNo: c.roomNo,
          bizType: c.bizType,
          which: c.which,
        },
        14 * 24 * 60 * 60 * 1000,
      );
      const link = `${SITE_URL}/api/apply/renewal?token=${encodeURIComponent(token)}`;

      await sendEmail({
        to: c.email,
        subject: `[OASIS] 계약 종료 ${c.which} 안내 (${c.contractNo})`,
        html: `<p>${c.name}님, OASIS 비상주오피스 계약(계약번호 ${c.contractNo})의 종료일(${c.endDate})이 ${c.which} 다가옵니다.</p>
          <p>재계약을 원하시는지, 계약을 종료(퇴실)하실지 아래 링크에서 선택해주세요.</p>
          <p><a href="${link}">${link}</a></p>
          <p>계약 종료 후 7일 이내 사업자등록 주소 이전(또는 폐업) 증빙을 제출하지 않으면 이용보증금에서 지연손해금이 차감될 수 있습니다.</p>
          <p>문의: 카카오톡 채널 또는 010-2356-8836</p>`,
      });

      // 이메일을 잘 안 보는 임차인이 많아 문자도 같이 보낸다. 번호가 없거나 SENS 발송이
      // 실패해도 이메일은 이미 나갔으니 여기서는 조용히 넘어가고 관리자 알림에만 표시한다.
      let smsOk = true;
      if (c.phone) {
        try {
          await sendSms(
            c.phone,
            `[OASIS] ${c.name}님, 계약(${c.contractNo}) 종료일(${c.endDate})이 ${c.which} 다가옵니다. ` +
              `재계약/종료 선택: ${link}\n문의 010-2356-8836`,
            { type: "LMS", subject: `OASIS 계약 종료 ${c.which} 안내` },
          );
        } catch (err) {
          smsOk = false;
          console.error(`SMS 발송 실패 (${c.contractNo}):`, err);
        }
      } else {
        smsOk = false;
      }

      await markReminderSent(c.contractNo, c.which);

      await notifyAdmins(
        `<b>[계약만료 ${c.which} 알림 발송]</b>\n계약번호: ${c.contractNo}\n성명: ${c.name}\n이메일: ${c.email}\n` +
          `문자: ${smsOk ? "발송완료" : "실패/번호없음"}\n종료일: ${c.endDate}`,
      );

      sent.push(c.contractNo);
    } catch (err) {
      console.error(err);
      failed.push({ contractNo: c.contractNo, error: String(err) });
    }
  }

  return Response.json({ ok: true, checked: contracts.length, sent, failed });
}
