import { verifyLinkToken } from "@/lib/apply";
import { CONTRACT_LINK_EXPIRED_HTML, CONTRACT_SAMPLE_HTML } from "@/lib/contractSampleHtml";

export async function GET(req: Request) {
  const token = new URL(req.url).searchParams.get("token") || "";
  const valid = verifyLinkToken(token, "contract-sample");
  const html = valid ? CONTRACT_SAMPLE_HTML : CONTRACT_LINK_EXPIRED_HTML;
  return new Response(html, {
    status: valid ? 200 : 403,
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
}
