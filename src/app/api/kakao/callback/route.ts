import { saveKakaoToken, sendKakaoMemo } from "@/lib/apply";
import { SITE_URL } from "@/lib/site";

function resultHtml(title: string, message: string): string {
  return `<!DOCTYPE html><html lang="ko"><head><meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${title}</title>
  <style>
    body { font-family: 'Malgun Gothic', sans-serif; max-width: 420px; margin: 60px auto; padding: 0 20px; text-align: center; color: #3C332A; }
    h2 { color: #3C332A; margin-bottom: 14px; }
    p { color: #6B6155; line-height: 1.6; font-size: 15px; white-space: pre-wrap; word-break: break-all; }
  </style></head>
  <body><h2>${title}</h2><p>${message}</p></body></html>`;
}

function htmlResponse(title: string, message: string, status = 200): Response {
  return new Response(resultHtml(title, message), {
    status,
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
}

/** 카카오 로그인 동의 후 돌아오는 콜백. code 를 refresh token 으로 바꿔 시트에 저장하고,
 * 바로 "나와의 채팅"으로 확인 메시지를 보내 연결이 실제로 됐는지 그 자리에서 보여준다. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const label = url.searchParams.get("state");
  const error = url.searchParams.get("error");

  if (error) {
    return htmlResponse(
      "로그인이 취소되었습니다",
      "카카오 로그인 동의를 완료하지 않아 연결되지 않았습니다. 받으신 링크를 다시 열어 로그인해주세요.",
      400,
    );
  }
  if (!code || !label) {
    return htmlResponse("잘못된 접근", "링크가 올바르지 않습니다. 전달받은 링크를 다시 확인해주세요.", 400);
  }

  try {
    const clientId = process.env.KAKAO_REST_API_KEY;
    if (!clientId) throw new Error("서버에 KAKAO_REST_API_KEY 환경변수가 설정되지 않았습니다.");

    const clientSecret = process.env.KAKAO_CLIENT_SECRET;
    const tokenRes = await fetch("https://kauth.kakao.com/oauth/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        client_id: clientId,
        redirect_uri: `${SITE_URL}/api/kakao/callback`,
        code,
        ...(clientSecret ? { client_secret: clientSecret } : {}),
      }),
    });
    if (!tokenRes.ok) throw new Error(await tokenRes.text().catch(() => "토큰 교환 실패"));
    const tokenJson = (await tokenRes.json()) as { access_token: string; refresh_token: string };

    await saveKakaoToken(label, tokenJson.refresh_token);
    await sendKakaoMemo(
      tokenJson.access_token,
      `[OASIS] 카카오톡 알림 연결 완료 (${label})\n이제부터 계약 관련 주요 알림이 이 채팅으로도 전달됩니다.`,
    );

    return htmlResponse(
      "연결 완료",
      `${label}님, 카카오톡 알림 연결이 완료되었습니다.\n방금 "나와의 채팅"으로 확인 메시지를 보냈으니 카카오톡에서 확인해보세요.`,
    );
  } catch (err) {
    console.error(err);
    return htmlResponse("연결 실패", `오류가 발생했습니다:\n${String(err)}`, 500);
  }
}
