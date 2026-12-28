import crypto from "crypto";
import { SITE_URL } from "@/lib/site";

/**
 * 비대면 계약 신청(/apply) 공용 유틸.
 * - OTP 토큰은 서버에 아무것도 저장하지 않고 HMAC 서명으로 상태를 통째로 토큰에 담는다
 *   (Vercel 서버리스 함수는 호출마다 인스턴스가 바뀔 수 있어 메모리에 저장하면 유실된다).
 * - 사진(신분증·서명)은 텔레그램으로만 전송하고 서버/시트에 저장하지 않는다.
 * - 구조화된 데이터는 Google Apps Script 웹앱(GAS_WEBHOOK_URL)으로 보내 스프레드시트 한 줄로 쌓는다.
 */

function must(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`환경변수 ${name} 이(가) 설정되지 않았습니다.`);
  return v;
}

function hmac(payload: string): string {
  return crypto.createHmac("sha256", must("OTP_SECRET")).update(payload).digest("hex");
}

function b64url(input: string): string {
  return Buffer.from(input, "utf8").toString("base64url");
}
function fromB64url(input: string): string {
  return Buffer.from(input, "base64url").toString("utf8");
}

export type OtpPayload = { phone: string; code: string; exp: number };

/** 인증번호 발송 직후: {phone, code, exp} 를 서명해 토큰으로 돌려준다. 코드 자체는 SMS로만 전달. */
export function signOtpToken(payload: OtpPayload): string {
  const json = JSON.stringify(payload);
  const body = b64url(json);
  const sig = hmac(body);
  return `${body}.${sig}`;
}

export function verifyOtpTokenRaw(token: string): OtpPayload | null {
  const [body, sig] = (token || "").split(".");
  if (!body || !sig) return null;
  if (hmac(body) !== sig) return null;
  try {
    const payload = JSON.parse(fromB64url(body)) as OtpPayload;
    if (Date.now() > payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}

export type VerifiedPayload = { phone: string; verified: true; exp: number };

/** 인증번호 확인 성공 시 발급: 이후 제출 단계에서 "이 번호는 SMS로 확인됨"을 증명하는 토큰. */
export function signVerifiedToken(phone: string): string {
  const payload: VerifiedPayload = { phone, verified: true, exp: Date.now() + 30 * 60 * 1000 };
  const body = b64url(JSON.stringify(payload));
  const sig = hmac(body);
  return `${body}.${sig}`;
}

export function verifyVerifiedToken(token: string, phone: string): boolean {
  const [body, sig] = (token || "").split(".");
  if (!body || !sig) return false;
  if (hmac(body) !== sig) return false;
  try {
    const payload = JSON.parse(fromB64url(body)) as VerifiedPayload;
    return payload.verified === true && payload.phone === phone && Date.now() <= payload.exp;
  } catch {
    return false;
  }
}

export type LinkPayload = { purpose: string; exp: number };

/** 범용 서명 링크 토큰 — 홈페이지에 공개하지 않고, 신청 흐름 중에만 발급하는 열람 링크용. */
export function signLinkToken(purpose: string, ttlMs: number): string {
  const payload: LinkPayload = { purpose, exp: Date.now() + ttlMs };
  const body = b64url(JSON.stringify(payload));
  const sig = hmac(body);
  return `${body}.${sig}`;
}

export function verifyLinkToken(token: string, purpose: string): boolean {
  const [body, sig] = (token || "").split(".");
  if (!body || !sig) return false;
  if (hmac(body) !== sig) return false;
  try {
    const payload = JSON.parse(fromB64url(body)) as LinkPayload;
    return payload.purpose === purpose && Date.now() <= payload.exp;
  } catch {
    return false;
  }
}

/** 네이버클라우드 SENS 로 문자 발송. 발신번호는 NCP 콘솔에 사전등록된 번호여야 한다.
 *  SMS(단문)는 90바이트 남짓이면 잘릴 수 있으므로, 링크가 들어가는 긴 안내문은
 *  opts.type: "LMS" 로 보낸다(최대 2000바이트, subject 를 함께 넣을 수 있다). */
export async function sendSms(
  to: string,
  content: string,
  opts?: { type?: "SMS" | "LMS"; subject?: string },
): Promise<void> {
  const accessKey = must("NCP_ACCESS_KEY");
  const secretKey = must("NCP_SECRET_KEY");
  const serviceId = must("NCP_SMS_SERVICE_ID");
  const from = must("NCP_SMS_FROM").replace(/-/g, ""); // SENS는 발신번호에 하이픈이 있으면 400으로 거부한다

  const timestamp = Date.now().toString();
  const method = "POST";
  const url = `/sms/v2/services/${serviceId}/messages`;
  const message = `${method} ${url}\n${timestamp}\n${accessKey}`;
  const signature = crypto.createHmac("sha256", secretKey).update(message).digest("base64");

  const type = opts?.type || "SMS";
  const res = await fetch(`https://sens.apigw.ntruss.com${url}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "x-ncp-apigw-timestamp": timestamp,
      "x-ncp-iam-access-key": accessKey,
      "x-ncp-apigw-signature-v2": signature,
    },
    body: JSON.stringify({
      type,
      from,
      content,
      ...(type === "LMS" && opts?.subject ? { subject: opts.subject } : {}),
      messages: [{ to: to.replace(/-/g, "") }],
    }),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`SENS 발송 실패 (${res.status}): ${text}`);
  }
}

/** TELEGRAM_CHAT_ID 는 "123,456" 처럼 쉼표로 여러 id 를 넣을 수 있다 — 관리자를 더 추가하고 싶으면
 *  코드 수정 없이 Vercel 환경변수에 id 만 추가하면 된다. */
function telegramChatIds(): string[] {
  return must("TELEGRAM_CHAT_ID")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
}

/** 텔레그램으로 텍스트 알림. 기존 Tailscale 알림봇 토큰을 재사용해도 되고, 새 봇이어도 된다.
 *  TELEGRAM_CHAT_ID 에 등록된 모든 id 로 보낸다. */
export async function sendTelegramMessage(text: string): Promise<void> {
  const token = must("TELEGRAM_BOT_TOKEN");
  const results = await Promise.allSettled(
    telegramChatIds().map((chatId) =>
      fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chat_id: chatId, text, parse_mode: "HTML" }),
      }).then(async (res) => {
        if (!res.ok) throw new Error(`chat_id=${chatId}: ${await res.text().catch(() => "")}`);
      }),
    ),
  );
  const failed = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
  if (failed.length === results.length) {
    throw new Error(`텔레그램 메시지 전송 실패: ${failed.map((f) => f.reason).join(" / ")}`);
  }
}

/** 텔레그램으로 사진(신분증 사본, 서명 등) 전송 — base64 dataURL을 그대로 받는다.
 *  TELEGRAM_CHAT_ID 에 등록된 모든 id 로 보낸다. */
export async function sendTelegramPhoto(dataUrl: string, caption: string): Promise<void> {
  const token = must("TELEGRAM_BOT_TOKEN");
  const match = /^data:(image\/\w+);base64,(.+)$/.exec(dataUrl || "");
  if (!match) throw new Error("잘못된 이미지 데이터입니다.");
  const [, mime, b64] = match;
  const ext = mime.split("/")[1] || "png";

  const results = await Promise.allSettled(
    telegramChatIds().map((chatId) => {
      const form = new FormData();
      form.append("chat_id", chatId);
      form.append("caption", caption);
      form.append("photo", new Blob([Buffer.from(b64, "base64")], { type: mime }), `upload.${ext}`);
      return fetch(`https://api.telegram.org/bot${token}/sendPhoto`, { method: "POST", body: form }).then(
        async (res) => {
          if (!res.ok) throw new Error(`chat_id=${chatId}: ${await res.text().catch(() => "")}`);
        },
      );
    }),
  );
  const failed = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
  if (failed.length === results.length) {
    throw new Error(`텔레그램 사진 전송 실패: ${failed.map((f) => f.reason).join(" / ")}`);
  }
}

/** 관리자가 "나에게 보내기" 동의 로그인을 마쳤을 때 그 refresh token 을 구글시트(카카오토큰 탭)에 저장한다.
 *  같은 label 로 다시 로그인하면 덮어쓴다(토큰 재발급/재동의 시 자연스럽게 갱신됨). */
export async function saveKakaoToken(label: string, refreshToken: string): Promise<void> {
  const url = must("GAS_WEBHOOK_URL");
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "kakaoSaveToken", label, refreshToken }),
    redirect: "follow",
  });
  if (!res.ok) throw new Error(`카카오 토큰 저장 실패: ${await res.text().catch(() => "")}`);
}

async function kakaoTokens(): Promise<{ label: string; refreshToken: string }[]> {
  const url = must("GAS_WEBHOOK_URL");
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "kakaoGetTokens" }),
    redirect: "follow",
  });
  if (!res.ok) throw new Error(`카카오 토큰 조회 실패: ${await res.text().catch(() => "")}`);
  const json = (await res.json()) as { ok: boolean; tokens?: { label: string; refreshToken: string }[] };
  return json.tokens || [];
}

/** refresh token 으로 access token 을 새로 발급받는다. 카카오는 만료가 임박하면 refresh token 도
 *  함께 새로 내려주므로(응답에 refresh_token 이 있으면), 그 경우 호출부에서 시트에 다시 저장해야 한다. */
async function refreshKakaoAccessToken(
  refreshToken: string,
): Promise<{ accessToken: string; newRefreshToken?: string }> {
  const clientId = must("KAKAO_REST_API_KEY");
  const clientSecret = process.env.KAKAO_CLIENT_SECRET;
  const res = await fetch("https://kauth.kakao.com/oauth/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      client_id: clientId,
      refresh_token: refreshToken,
      ...(clientSecret ? { client_secret: clientSecret } : {}),
    }),
  });
  if (!res.ok) throw new Error(`카카오 토큰 갱신 실패: ${await res.text().catch(() => "")}`);
  const json = (await res.json()) as { access_token: string; refresh_token?: string };
  return { accessToken: json.access_token, newRefreshToken: json.refresh_token };
}

/** access token 하나로 "나와의 채팅"에 바로 보낸다 — 로그인 콜백에서 연결 확인용 메시지를 보낼 때도 쓴다.
 *  탭하면 이동할 링크(link)를 지정할 수 있다 — 안 주면 사이트 홈으로 간다. */
export async function sendKakaoMemo(accessToken: string, text: string, link?: string): Promise<void> {
  const url = link || SITE_URL;
  const templateObject = {
    object_type: "text",
    text,
    link: { web_url: url, mobile_web_url: url },
  };
  const res = await fetch("https://kapi.kakao.com/v2/api/talk/memo/default/send", {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ template_object: JSON.stringify(templateObject) }),
  });
  if (!res.ok) throw new Error(await res.text().catch(() => ""));
}

/** 아주 긴 서명 토큰 URL(승인 링크 등)을 GAS 시트(단축링크 탭)에 등록하고 짧은 주소를 돌려준다.
 *  카카오 "나에게 보내기"는 link/button_title 을 넣어도 실제 기기에서 버튼이 안 뜨는 것을 실측 확인했다
 *  (2026-12-18) — 그래서 짧은 URL을 메시지 본문에 "그냥 텍스트로" 넣어 카톡이 자동으로 링크화하게 한다. */
export async function shortenUrl(url: string): Promise<string> {
  const gasUrl = must("GAS_WEBHOOK_URL");
  const res = await fetch(gasUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "createShortLink", url }),
    redirect: "follow",
  });
  if (!res.ok) throw new Error(`단축링크 생성 실패: ${await res.text().catch(() => "")}`);
  const json = (await res.json()) as { ok: boolean; id?: string };
  if (!json.ok || !json.id) throw new Error("단축링크 생성 실패: 응답에 id 가 없습니다.");
  return `${SITE_URL}/s/${json.id}`;
}

/** 카카오 "나에게 보내기" text 타입은 최대 200자라서, 텔레그램용으로 쓴 긴 HTML 요약(승인 링크 포함)을
 *  그대로 보내면 잘리거나 거부당한다. 본문의 긴 URL들은 각각 짧은 링크로 바꿔 원래 자리에 그대로 남기고
 *  (카톡이 자동으로 파랗게 링크화한다), 나머지 텍스트는 HTML 태그를 지우고 길이를 맞춘다.
 *
 *  2026-12-28 버그 2건 (URL 2개짜리 메시지 — 사업자등록증 링크 + 발급완료 처리 링크 — 로 실측):
 *  1) URL이 2개 이상이면 첫 번째만 남기고 나머지를 통째로 지워버림 — 승인 링크가 사라지고
 *     그 자리에 엉뚱한 링크가 들어갔었다.
 *  2) 1)을 고치고 글자 수로만 길이를 잘랐더니, 자르는 지점이 두 번째 URL 한가운데를 관통해서
 *     링크가 깨졌다. 그래서 "줄" 단위로만 자른다: URL이 있는 줄은 항상 통째로 보존하고,
 *     모자라면 URL이 없는 줄(상호·대표자 등 설명 줄)부터 뒤에서 하나씩 지운다 — 글자를 반으로
 *     자르거나 URL끼리 공백 없이 들러붙는 일이 없다. */
async function shapeForKakao(text: string): Promise<{ text: string; link: string }> {
  const urls = Array.from(new Set(text.match(/https?:\/\/\S+/g) ?? []));
  const shortUrls = await Promise.all(urls.map((u) => shortenUrl(u).catch(() => u)));
  let withShortUrls = text;
  urls.forEach((longUrl, i) => {
    withShortUrls = withShortUrls.split(longUrl).join(shortUrls[i]);
  });
  const cleaned = withShortUrls
    .replace(/<\/?[^>]+>/g, "")
    .replace(/\n{2,}/g, "\n")
    .trim();

  const MAX = 195;
  const link = shortUrls[shortUrls.length - 1] ?? SITE_URL;
  if (cleaned.length <= MAX) return { text: cleaned, link };

  const lines = cleaned.split("\n");
  const hasUrl = (line: string) => /https?:\/\//.test(line);
  const kept = [...lines];
  while (kept.join("\n").length > MAX) {
    const dropAt = kept.map(hasUrl).lastIndexOf(false);
    if (dropAt === -1) break; // URL 있는 줄만 남았으면 더 줄이지 않고 그대로 보낸다
    kept.splice(dropAt, 1);
  }
  return { text: kept.join("\n"), link };
}

/** 등록된(로그인 동의를 마친) 관리자 전원에게 각자의 토큰을 갱신해가며 같은 동작을 수행한다.
 *  등록된 관리자가 없으면 조용히 아무 일도 하지 않고, 일부 관리자만 실패해도 나머지는 계속 보낸다. */
async function broadcastToKakaoAdmins(send: (accessToken: string) => Promise<void>): Promise<void> {
  const tokens = await kakaoTokens();
  if (tokens.length === 0) return;
  const results = await Promise.allSettled(
    tokens.map(async ({ label, refreshToken }) => {
      const { accessToken, newRefreshToken } = await refreshKakaoAccessToken(refreshToken);
      if (newRefreshToken && newRefreshToken !== refreshToken) {
        await saveKakaoToken(label, newRefreshToken).catch(() => {});
      }
      try {
        await send(accessToken);
      } catch (err) {
        throw new Error(`label=${label}: ${err}`);
      }
    }),
  );
  const failed = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
  if (failed.length > 0) {
    console.error(`카카오 알림 일부 실패: ${failed.map((f) => f.reason).join(" / ")}`);
  }
}

/** 등록된 관리자 전원의 카카오톡 "나와의 채팅"으로 같은 텍스트 메시지를 보낸다. */
export async function sendKakaoMessage(text: string): Promise<void> {
  const { text: kakaoText, link } = await shapeForKakao(text);
  await broadcastToKakaoAdmins((accessToken) => sendKakaoMemo(accessToken, kakaoText, link));
}

/** 구글드라이브 "보기" 링크(saveImageFile_ 의 file.getUrl() 결과, /file/d/<id>/view 형태)에서 파일 id만 뽑는다. */
function driveFileId_(driveViewUrl: string): string | null {
  const m = /\/file\/d\/([^/]+)/.exec(driveViewUrl);
  return m ? m[1] : null;
}

/** 카카오 피드 카드에서 바로 렌더링되는 썸네일 URL. */
function driveThumbnailUrl(driveViewUrl: string): string {
  const id = driveFileId_(driveViewUrl);
  return id ? `https://drive.google.com/thumbnail?id=${id}&sz=w1000` : driveViewUrl;
}

/** 탭했을 때 열릴 "원본" 링크. /file/d/<id>/view 형태의 드라이브 뷰어 페이지는 카카오톡 인앱 브라우저에서
 *  구글 로그인/앱 선택 화면에 막혀 열리지 않는 경우가 많다 — 뷰어 페이지 대신 이미지 바이트를 그대로
 *  내려주는 uc?export=view 엔드포인트로 링크해야 탭하자마자 바로 사진이 보인다. */
function driveDirectImageUrl(driveViewUrl: string): string {
  const id = driveFileId_(driveViewUrl);
  return id ? `https://drive.google.com/uc?export=view&id=${id}` : driveViewUrl;
}

/** 등록된 관리자 전원의 카카오톡 "나와의 채팅"으로 사진 여러 장(신분증 사본, 서명 등)을 한 번에 보낸다.
 *  driveViewUrl 은 구글드라이브 공유 "보기" 링크 — 원본은 탭하면 바로 그 사진으로 이동한다.
 *  access token 갱신을 이미지마다 따로 하지 않고 한 번만 해서 공유하므로(카카오 refresh token이
 *  갱신 때마다 새로 발급되는 경우 연속 호출이 서로의 토큰을 무효화시키는 문제를 피한다), 사진 중
 *  하나가 실패해도 access token 문제로 나머지까지 같이 실패하지 않는다. */
export async function sendKakaoImages(items: { driveViewUrl: string; caption: string }[]): Promise<void> {
  if (items.length === 0) return;
  await broadcastToKakaoAdmins(async (accessToken) => {
    const errors: string[] = [];
    for (const { driveViewUrl, caption } of items) {
      const templateObject = {
        object_type: "feed",
        content: {
          title: caption,
          description: "탭하면 원본 보기",
          image_url: driveThumbnailUrl(driveViewUrl),
          image_width: 800,
          image_height: 800,
          link: { web_url: driveDirectImageUrl(driveViewUrl), mobile_web_url: driveDirectImageUrl(driveViewUrl) },
        },
      };
      const res = await fetch("https://kapi.kakao.com/v2/api/talk/memo/default/send", {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ template_object: JSON.stringify(templateObject) }),
      });
      if (!res.ok) errors.push(`${caption}: ${await res.text().catch(() => "")}`);
    }
    if (errors.length > 0) throw new Error(errors.join(" / "));
  });
}

/** 등록된 관리자 전원의 카카오톡 "나와의 채팅"으로 사진 한 장을 보낸다. */
export async function sendKakaoImage(driveViewUrl: string, caption: string): Promise<void> {
  await sendKakaoImages([{ driveViewUrl, caption }]);
}

/** 관리자 알림의 단일 진입점 — 텔레그램(필수, 실패 시 예외)과 카카오(있으면 보너스, 실패해도 무시)를 함께 보낸다.
 *  기존 호출부들이 sendTelegramMessage 에 의존하던 실패 시 동작(상위에서 500 처리)을 그대로 유지하면서
 *  카카오를 추가하기 위해 분리했다 — 카카오 설정이 아직 안 끝난 관리자가 있어도 핵심 흐름은 깨지지 않는다. */
export async function notifyAdmins(text: string): Promise<void> {
  await sendTelegramMessage(text);
  try {
    await sendKakaoMessage(text);
  } catch (err) {
    console.error("카카오 알림 전송 실패(무시하고 계속 진행):", err);
  }
}

/**
 * Google Apps Script 웹앱으로 구조화된 데이터 한 줄을 전달한다.
 * sheetName 을 null 로 두면 기본 시트(비대면 계약 신청대장)에 쌓이고,
 * 이름을 주면 그 이름의 탭(없으면 Apps Script 쪽에서 자동 생성)에 쌓인다.
 */
export async function postToSheet(
  sheetName: string | null,
  row: Record<string, string | number | boolean>,
): Promise<Record<string, unknown>> {
  const url = must("GAS_WEBHOOK_URL");
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(sheetName ? { _sheet: sheetName, ...row } : row),
    redirect: "follow",
  });
  if (!res.ok) throw new Error(`구글시트 기록 실패: ${await res.text().catch(() => "")}`);
  return (await res.json().catch(() => ({}))) as Record<string, unknown>;
}

export type ApprovePayload = {
  contractNo: string;
  tenantName: string;
  tenantBirth: string;
  phone: string;
  tenantAddress: string;
  tenantEmail: string;
  planLabel: string;
  startDate: string;
  endDate: string;
  monthlyRent: number;
  refundBank: string;
  refundAccountNo: string;
  depositorName: string;
  totalPaid: number;
  couponDiscount: number;
  idPhotoUrl: string;
  signatureUrl: string;
  exp: number;
};

/** 승인 링크 토큰 — 텔레그램 알림에 실어 보내고, 직원이 클릭하면 서버가 복호화해 PDF를 만든다. */
export function signApproveToken(data: Omit<ApprovePayload, "exp">, ttlMs: number): string {
  const payload: ApprovePayload = { ...data, exp: Date.now() + ttlMs };
  const body = b64url(JSON.stringify(payload));
  const sig = hmac(body);
  return `${body}.${sig}`;
}

export function verifyApproveToken(token: string): ApprovePayload | null {
  const [body, sig] = (token || "").split(".");
  if (!body || !sig) return null;
  if (hmac(body) !== sig) return null;
  try {
    const payload = JSON.parse(fromB64url(body)) as ApprovePayload;
    if (Date.now() > payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}

/** 승인류 링크(계약승인/재계약승인/보증금반환)를 두 번 눌러 중복 처리되는 걸 막기 위한 현재 상태 조회.
 *  계약번호를 못 찾으면 null. */
export async function getContractStatus(contractNo: string): Promise<string | null> {
  const url = must("GAS_WEBHOOK_URL");
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "getContractStatus", contractNo }),
    redirect: "follow",
  });
  if (!res.ok) throw new Error(`계약 상태 조회 실패: ${await res.text().catch(() => "")}`);
  const json = (await res.json()) as { ok: boolean; status?: string };
  return json.ok ? json.status ?? "" : null;
}

/** 승인 전 서류가 미비할 때 반려 대신 "보완요청" 상태로 바꾸고 사유를 기록한다.
 *  실제 안내 메일 발송은 호출부(approve route)에서 반환된 tenantEmail/tenantName 으로 한다. */
export async function requestRevision(
  contractNo: string,
  reason: string,
): Promise<{ tenantName: string; tenantEmail: string }> {
  const url = must("GAS_WEBHOOK_URL");
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "requestRevision", contractNo, reason }),
    redirect: "follow",
  });
  if (!res.ok) throw new Error(`보완요청 처리 실패: ${await res.text().catch(() => "")}`);
  const json = (await res.json()) as { ok: boolean; error?: string; tenantName?: string; tenantEmail?: string };
  if (!json.ok) throw new Error(json.error || "보완요청 처리 실패");
  return { tenantName: json.tenantName || "", tenantEmail: json.tenantEmail || "" };
}

/** 구글시트에서 계약번호로 행을 찾아 상태/배정호실/입금확인 등을 갱신한다. */
export async function updateSheetStatus(
  contractNo: string,
  fields: { status?: string; roomNo?: string; depositConfirmed?: string },
): Promise<void> {
  const url = must("GAS_WEBHOOK_URL");
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "updateStatus", contractNo, ...fields }),
    redirect: "follow",
  });
  if (!res.ok) throw new Error(`구글시트 상태 갱신 실패: ${await res.text().catch(() => "")}`);
}

/** ADMIN_EMAIL 환경변수(쉼표로 여러 명 가능, 비워도 됨)에 적힌 주소를 모든 발송 메일의 참조(cc)로 자동으로 끼워 넣는다.
 *  bcc(숨은 참조)가 아니라 cc 로 넣는 이유: 계약자도 관리자가 같이 받는다는 걸 투명하게 알 수 있고,
 *  관리자가 "회신"이 아니라 "전체 회신"만 눌러도 계약자에게 바로 답장이 가게 하기 위함(사용자 요청, 2026-12-18). */
function adminCc(): string[] {
  return (process.env.ADMIN_EMAIL || "")
    .split(",")
    .map((e) => e.trim())
    .filter(Boolean);
}

/** Resend 로 이메일(첨부파일 포함) 발송. ADMIN_EMAIL 이 설정되어 있으면 항상 cc 로 함께 받는다. */
export async function sendEmail(params: {
  to: string;
  subject: string;
  html: string;
  attachments?: { filename: string; content: Buffer }[];
  cc?: string | string[];
}): Promise<void> {
  const apiKey = must("RESEND_API_KEY");
  const from = must("EMAIL_FROM");
  const extraCc = params.cc ? (Array.isArray(params.cc) ? params.cc : [params.cc]) : [];
  const cc = Array.from(new Set([...adminCc(), ...extraCc]));
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from,
      to: [params.to],
      ...(cc.length > 0 ? { cc } : {}),
      subject: params.subject,
      html: params.html,
      attachments: (params.attachments || []).map((a) => ({
        filename: a.filename,
        content: a.content.toString("base64"),
      })),
    }),
  });
  if (!res.ok) throw new Error(`이메일 발송 실패: ${await res.text().catch(() => "")}`);
}

export type RenewalPayload = {
  contractNo: string;
  tenantName: string;
  tenantEmail: string;
  endDate: string;
  monthlyRent: number;
  roomNo: string;
  bizType: string;
  which: string;
  exp: number;
};

/** 계약 종료 10일전/3일전 알림 링크 토큰 — 재계약/만료확인 선택 페이지용. */
export function signRenewalToken(data: Omit<RenewalPayload, "exp">, ttlMs: number): string {
  const payload: RenewalPayload = { ...data, exp: Date.now() + ttlMs };
  const body = b64url(JSON.stringify(payload));
  const sig = hmac(body);
  return `${body}.${sig}`;
}

export function verifyRenewalToken(token: string): RenewalPayload | null {
  const [body, sig] = (token || "").split(".");
  if (!body || !sig) return null;
  if (hmac(body) !== sig) return null;
  try {
    const payload = JSON.parse(fromB64url(body)) as RenewalPayload;
    if (Date.now() > payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}

export type EndingSoonContract = {
  contractNo: string;
  name: string;
  email: string;
  phone: string;
  endDate: string;
  monthlyRent: number;
  roomNo: string;
  bizType: string;
  which: string;
};

/** 구글시트에서 종료 10일전/3일전이고 아직 알림을 보내지 않은 계약 목록을 받아온다. */
export async function findEndingSoonContracts(): Promise<EndingSoonContract[]> {
  const url = must("GAS_WEBHOOK_URL");
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "findEndingSoon" }),
    redirect: "follow",
  });
  if (!res.ok) throw new Error(`종료예정 계약 조회 실패: ${await res.text().catch(() => "")}`);
  const json = (await res.json().catch(() => ({ results: [] }))) as { results?: EndingSoonContract[] };
  return json.results || [];
}

/** 알림을 보냈다는 사실을 구글시트에 기록해 같은 알림이 중복 발송되지 않게 한다. */
export async function markReminderSent(contractNo: string, which: string): Promise<void> {
  const url = must("GAS_WEBHOOK_URL");
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "markReminderSent", contractNo, which }),
    redirect: "follow",
  });
  if (!res.ok) throw new Error(`알림발송 기록 실패: ${await res.text().catch(() => "")}`);
}

/** 임차인이 재계약/만료확인 중 선택한 결과를 구글시트에 기록한다. */
export async function recordRenewalChoice(
  contractNo: string,
  choice: string,
  extra?: { desiredMonths?: number; proposedEndDate?: string; totalPaid?: number; signatureDataUrl?: string },
): Promise<{ signatureUrl?: string }> {
  const url = must("GAS_WEBHOOK_URL");
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "recordRenewalChoice", contractNo, choice, ...extra }),
    redirect: "follow",
  });
  if (!res.ok) throw new Error(`갱신선택 기록 실패: ${await res.text().catch(() => "")}`);
  return (await res.json().catch(() => ({}))) as { signatureUrl?: string };
}

export type RenewApprovePayload = {
  contractNo: string;
  tenantName: string;
  tenantEmail: string;
  currentEndDate: string;
  proposedEndDate: string;
  monthlyRent: number;
  planLabel: string;
  roomNo: string;
  totalPaid: number;
  signatureUrl: string;
  exp: number;
};

/** 재계약 승인 링크 토큰 — 임차인이 희망기간을 제출한 뒤 담당자가 확정할 때 쓴다. */
export function signRenewApproveToken(data: Omit<RenewApprovePayload, "exp">, ttlMs: number): string {
  const payload: RenewApprovePayload = { ...data, exp: Date.now() + ttlMs };
  const body = b64url(JSON.stringify(payload));
  const sig = hmac(body);
  return `${body}.${sig}`;
}

export function verifyRenewApproveToken(token: string): RenewApprovePayload | null {
  const [body, sig] = (token || "").split(".");
  if (!body || !sig) return null;
  if (hmac(body) !== sig) return null;
  try {
    const payload = JSON.parse(fromB64url(body)) as RenewApprovePayload;
    if (Date.now() > payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}

/** 재계약이 담당자 승인으로 확정됐을 때: 종료일 갱신 + 알림/선택 기록 초기화. */
export async function confirmRenewal(
  contractNo: string,
  newEndDate: string,
  totalPaid: number,
  monthlyRent: number,
  planLabel: string,
): Promise<void> {
  const url = must("GAS_WEBHOOK_URL");
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "confirmRenewal", contractNo, newEndDate, totalPaid, monthlyRent, planLabel }),
    redirect: "follow",
  });
  if (!res.ok) throw new Error(`재계약 확정 처리 실패: ${await res.text().catch(() => "")}`);
}

export type MoveoutPayload = {
  contractNo: string;
  tenantName: string;
  tenantEmail: string;
  endDate: string;
  exp: number;
};

/** 퇴실 절차(사업자등록 이전/폐업 증빙 업로드) 링크 토큰. */
export function signMoveoutToken(data: Omit<MoveoutPayload, "exp">, ttlMs: number): string {
  const payload: MoveoutPayload = { ...data, exp: Date.now() + ttlMs };
  const body = b64url(JSON.stringify(payload));
  const sig = hmac(body);
  return `${body}.${sig}`;
}

export function verifyMoveoutToken(token: string): MoveoutPayload | null {
  const [body, sig] = (token || "").split(".");
  if (!body || !sig) return null;
  if (hmac(body) !== sig) return null;
  try {
    const payload = JSON.parse(fromB64url(body)) as MoveoutPayload;
    if (Date.now() > payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}

export type MoveoutProofResult = {
  ok: boolean;
  error?: string;
  fileUrl?: string;
  delayDays?: number;
  penalty?: number;
  interest?: number;
  refundAmount?: number;
  refundBank?: string;
  refundAccountNo?: string;
  depositorName?: string;
  tenantName?: string;
  tenantEmail?: string;
};

/** 임차인이 업로드한 사업자등록 이전/폐업 증빙을 저장하고, 지연일수·지연손해금·지연이자를 서버에서 자동계산한다. */
export async function submitMoveoutProof(contractNo: string, proofDataUrl: string): Promise<MoveoutProofResult> {
  const url = must("GAS_WEBHOOK_URL");
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "submitMoveoutProof", contractNo, proofDataUrl }),
    redirect: "follow",
  });
  if (!res.ok) throw new Error(`이전증빙 제출 실패: ${await res.text().catch(() => "")}`);
  return (await res.json()) as MoveoutProofResult;
}

export type DepositApprovePayload = {
  contractNo: string;
  tenantName: string;
  tenantEmail: string;
  refundBank: string;
  refundAccountNo: string;
  depositorName: string;
  penalty: number;
  interest: number;
  refundAmount: number;
  exp: number;
};

/** 보증금 반환 처리 승인 링크 토큰 — 담당자가 실제 이체 후 "반환완료"를 확정할 때 쓴다. */
export function signDepositApproveToken(data: Omit<DepositApprovePayload, "exp">, ttlMs: number): string {
  const payload: DepositApprovePayload = { ...data, exp: Date.now() + ttlMs };
  const body = b64url(JSON.stringify(payload));
  const sig = hmac(body);
  return `${body}.${sig}`;
}

export function verifyDepositApproveToken(token: string): DepositApprovePayload | null {
  const [body, sig] = (token || "").split(".");
  if (!body || !sig) return null;
  if (hmac(body) !== sig) return null;
  try {
    const payload = JSON.parse(fromB64url(body)) as DepositApprovePayload;
    if (Date.now() > payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}

/** 보증금 반환이 완료 처리됐을 때: 반환일/계약종료처리일 기록 + 상태를 계약종료로 전환. */
export async function returnDeposit(contractNo: string, returnedAt: string): Promise<void> {
  const url = must("GAS_WEBHOOK_URL");
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "returnDeposit", contractNo, returnedAt }),
    redirect: "follow",
  });
  if (!res.ok) throw new Error(`보증금 반환 처리 실패: ${await res.text().catch(() => "")}`);
}

export type TaxInvoiceApprovePayload = {
  contractNo: string;
  companyName: string;
  email: string;
  exp: number;
};

/** 세금계산서 발급완료 승인 링크 토큰. */
export function signTaxInvoiceApproveToken(data: Omit<TaxInvoiceApprovePayload, "exp">, ttlMs: number): string {
  const payload: TaxInvoiceApprovePayload = { ...data, exp: Date.now() + ttlMs };
  const body = b64url(JSON.stringify(payload));
  const sig = hmac(body);
  return `${body}.${sig}`;
}

export function verifyTaxInvoiceApproveToken(token: string): TaxInvoiceApprovePayload | null {
  const [body, sig] = (token || "").split(".");
  if (!body || !sig) return null;
  if (hmac(body) !== sig) return null;
  try {
    const payload = JSON.parse(fromB64url(body)) as TaxInvoiceApprovePayload;
    if (Date.now() > payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}

/** 세금계산서 발급을 완료 처리했을 때 상태를 갱신한다 (TAX_INVOICE_GAS_URL 시트). */
export async function updateTaxInvoiceStatus(contractNo: string, status: string): Promise<void> {
  const url = must("TAX_INVOICE_GAS_URL");
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "updateStatus", contractNo, status }),
    redirect: "follow",
  });
  if (!res.ok) throw new Error(`세금계산서 상태 갱신 실패: ${await res.text().catch(() => "")}`);
}

/** Google Drive "/file/d/<id>/view" 링크를 바이트를 직접 내려주는 다운로드 링크로 바꾼다. */
function toDriveDirectUrl(url: string): string {
  const m = /\/file\/d\/([^/]+)/.exec(url);
  if (!m) return url;
  return `https://drive.google.com/uc?export=download&id=${m[1]}`;
}

/** Drive 공유 링크 등 임의의 이미지 URL을 받아 data URL(base64)로 변환한다. */
export async function urlToDataUrl(url: string): Promise<string> {
  const res = await fetch(toDriveDirectUrl(url));
  if (!res.ok) throw new Error(`이미지 다운로드 실패 (${res.status}): ${url}`);
  const contentType = res.headers.get("content-type") || "image/png";
  const buf = Buffer.from(await res.arrayBuffer());
  return `data:${contentType};base64,${buf.toString("base64")}`;
}

export function makeContractNo(): string {
  const now = new Date();
  const mmdd = `${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}`;
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `OASIS-신청-${mmdd}-${rand}`;
}

export type CouponResult = { ok: boolean; error?: string; discount?: number };

/** 쿠폰 코드가 유효한지(존재+미사용)만 확인한다 — 소비(사용처리)는 하지 않는다. 신청서 작성 중 미리보기용. */
export async function validateCoupon(code: string): Promise<CouponResult> {
  const url = must("GAS_WEBHOOK_URL");
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "validateCoupon", code }),
    redirect: "follow",
  });
  if (!res.ok) throw new Error(`쿠폰 확인 실패: ${await res.text().catch(() => "")}`);
  return (await res.json()) as CouponResult;
}

/** 신청 제출 시점에 쿠폰을 실제로 소비(사용처리) 한다 — 서버가 다시 한번 미사용 여부를 확인한다. */
export async function useCoupon(code: string, contractNo: string): Promise<CouponResult> {
  const url = must("GAS_WEBHOOK_URL");
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "useCoupon", code, contractNo }),
    redirect: "follow",
  });
  if (!res.ok) throw new Error(`쿠폰 사용처리 실패: ${await res.text().catch(() => "")}`);
  return (await res.json()) as CouponResult;
}

export type MoveoutLookupResult = {
  ok: boolean;
  error?: string;
  tenantName?: string;
  tenantEmail?: string;
  endDate?: string;
};

/** 임차인이 홈페이지에서 직접 "퇴실/계약종료 신청"을 할 때 — 계약번호+연락처(또는 이메일)로 본인 계약인지 확인한다. */
export async function findContractForMoveout(contractNo: string, identifier: string): Promise<MoveoutLookupResult> {
  const url = must("GAS_WEBHOOK_URL");
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "findContractForMoveout", contractNo, identifier }),
    redirect: "follow",
  });
  if (!res.ok) throw new Error(`계약 조회 실패: ${await res.text().catch(() => "")}`);
  return (await res.json()) as MoveoutLookupResult;
}

export type RejectionRefundResult = {
  ok: boolean;
  error?: string;
  tenantName?: string;
  tenantEmail?: string;
  totalPaid?: number;
  noticeUrl?: string;
};

/** 사업자등록 반려로 인한 환불 신청 — 반려통지서를 Drive에 저장하고 상태를 "담당자 확인 필요"로 바꾼다. */
export async function submitRejectionRefund(params: {
  contractNo: string;
  identifier: string;
  reasonNote: string;
  noticeDataUrl: string;
}): Promise<RejectionRefundResult> {
  const url = must("GAS_WEBHOOK_URL");
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "submitRejectionRefund", ...params }),
    redirect: "follow",
  });
  if (!res.ok) throw new Error(`반려환불 신청 실패: ${await res.text().catch(() => "")}`);
  return (await res.json()) as RejectionRefundResult;
}
