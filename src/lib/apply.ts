import crypto from "crypto";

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

/** 네이버클라우드 SENS 로 문자 발송. 발신번호는 NCP 콘솔에 사전등록된 번호여야 한다. */
export async function sendSms(to: string, content: string): Promise<void> {
  const accessKey = must("NCP_ACCESS_KEY");
  const secretKey = must("NCP_SECRET_KEY");
  const serviceId = must("NCP_SMS_SERVICE_ID");
  const from = must("NCP_SMS_FROM");

  const timestamp = Date.now().toString();
  const method = "POST";
  const url = `/sms/v2/services/${serviceId}/messages`;
  const message = `${method} ${url}\n${timestamp}\n${accessKey}`;
  const signature = crypto.createHmac("sha256", secretKey).update(message).digest("base64");

  const res = await fetch(`https://sens.apigw.ntruss.com${url}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "x-ncp-apigw-timestamp": timestamp,
      "x-ncp-iam-access-key": accessKey,
      "x-ncp-apigw-signature-v2": signature,
    },
    body: JSON.stringify({
      type: "SMS",
      from,
      content,
      messages: [{ to: to.replace(/-/g, "") }],
    }),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`SENS 발송 실패 (${res.status}): ${text}`);
  }
}

/** 텔레그램으로 텍스트 알림. 기존 Tailscale 알림봇 토큰을 재사용해도 되고, 새 봇이어도 된다. */
export async function sendTelegramMessage(text: string): Promise<void> {
  const token = must("TELEGRAM_BOT_TOKEN");
  const chatId = must("TELEGRAM_CHAT_ID");
  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text, parse_mode: "HTML" }),
  });
  if (!res.ok) throw new Error(`텔레그램 메시지 전송 실패: ${await res.text().catch(() => "")}`);
}

/** 텔레그램으로 사진(신분증 사본, 서명 등) 전송 — base64 dataURL을 그대로 받는다. */
export async function sendTelegramPhoto(dataUrl: string, caption: string): Promise<void> {
  const token = must("TELEGRAM_BOT_TOKEN");
  const chatId = must("TELEGRAM_CHAT_ID");
  const match = /^data:(image\/\w+);base64,(.+)$/.exec(dataUrl || "");
  if (!match) throw new Error("잘못된 이미지 데이터입니다.");
  const [, mime, b64] = match;
  const buf = Buffer.from(b64, "base64");
  const ext = mime.split("/")[1] || "png";

  const form = new FormData();
  form.append("chat_id", chatId);
  form.append("caption", caption);
  form.append("photo", new Blob([buf], { type: mime }), `upload.${ext}`);

  const res = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, {
    method: "POST",
    body: form,
  });
  if (!res.ok) throw new Error(`텔레그램 사진 전송 실패: ${await res.text().catch(() => "")}`);
}

/**
 * Google Apps Script 웹앱으로 구조화된 데이터 한 줄을 전달한다.
 * sheetName 을 null 로 두면 기본 시트(비대면 계약 신청대장)에 쌓이고,
 * 이름을 주면 그 이름의 탭(없으면 Apps Script 쪽에서 자동 생성)에 쌓인다.
 */
export async function postToSheet(
  sheetName: string | null,
  row: Record<string, string | number | boolean>,
): Promise<void> {
  const url = must("GAS_WEBHOOK_URL");
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(sheetName ? { _sheet: sheetName, ...row } : row),
    redirect: "follow",
  });
  if (!res.ok) throw new Error(`구글시트 기록 실패: ${await res.text().catch(() => "")}`);
}

export function makeContractNo(): string {
  const now = new Date();
  const mmdd = `${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}`;
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `OASIS-신청-${mmdd}-${rand}`;
}
