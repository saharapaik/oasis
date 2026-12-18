/** 짧은 링크 리다이렉터 — 카카오톡 알림용 단축 URL(/s/<id>)을 원래의 긴 서명 토큰 URL로 바꿔 이동시킨다. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const gasUrl = process.env.GAS_WEBHOOK_URL;
  if (!gasUrl) {
    return new Response("서버에 GAS_WEBHOOK_URL 환경변수가 설정되지 않았습니다.", { status: 500 });
  }

  const res = await fetch(gasUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "resolveShortLink", id }),
    redirect: "follow",
  });
  const json = (await res.json().catch(() => ({}))) as { ok?: boolean; url?: string };
  if (!res.ok || !json.ok || !json.url) {
    return new Response("링크를 찾을 수 없습니다. 링크가 만료되었거나 잘못되었을 수 있습니다.", { status: 404 });
  }

  return Response.redirect(json.url, 302);
}
