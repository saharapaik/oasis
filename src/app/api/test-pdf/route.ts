import chromium from "@sparticuz/chromium";
import puppeteer from "puppeteer-core";

export const maxDuration = 60;

export async function GET() {
  const t0 = Date.now();
  try {
    const executablePath = await chromium.executablePath();
    const browser = await puppeteer.launch({
      args: chromium.args,
      executablePath,
      headless: true,
    });
    const page = await browser.newPage();
    await page.setContent("<h1>OASIS PDF TEST</h1><p>" + new Date().toISOString() + "</p>");
    const pdf = await page.pdf({ format: "a4" });
    await browser.close();

    return new Response(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "X-Elapsed-Ms": String(Date.now() - t0),
      },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err), elapsedMs: Date.now() - t0 }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
