import { SITE_URL } from "@/lib/site";

/**
 * 관리자가 "나에게 보내기"(talk_message) 동의 로그인을 시작하는 링크.
 * ?label=<이름> 으로 접속하면 그 이름으로 토큰이 저장된다(관리자별로 서로 다른 label 사용).
 * 예: https://oasis-study.vercel.app/api/kakao/login?label=홍길동
 */
export async function GET(req: Request) {
  const label = new URL(req.url).searchParams.get("label")?.trim();
  if (!label) {
    return new Response("label 파라미터가 필요합니다. 예: /api/kakao/login?label=홍길동", { status: 400 });
  }
  const clientId = process.env.KAKAO_REST_API_KEY;
  if (!clientId) {
    return new Response("서버에 KAKAO_REST_API_KEY 환경변수가 설정되지 않았습니다.", { status: 500 });
  }

  const authUrl = new URL("https://kauth.kakao.com/oauth/authorize");
  authUrl.searchParams.set("client_id", clientId);
  authUrl.searchParams.set("redirect_uri", `${SITE_URL}/api/kakao/callback`);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("scope", "talk_message");
  authUrl.searchParams.set("state", label);

  return Response.redirect(authUrl.toString(), 302);
}
