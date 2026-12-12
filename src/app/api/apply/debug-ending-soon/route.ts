function must(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`환경변수 ${name} 이(가) 설정되지 않았습니다.`);
  return v;
}

/** 임시 진단용 — findEndingSoon_ 매칭 실패 원인을 확인하기 위한 라우트. 원인 확정 후 삭제할 것. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret) {
    const auth = req.headers.get("authorization");
    if (auth !== `Bearer ${secret}`) {
      return new Response("Unauthorized", { status: 401 });
    }
  }

  const url = must("GAS_WEBHOOK_URL");
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "debugEndingSoon" }),
    redirect: "follow",
  });
  const json = await res.json().catch(() => ({}));
  return Response.json(json);
}
