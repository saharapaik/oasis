/**
 * OASIS 비대면 계약 신청(/apply.html) 접수 로그용 Google Apps Script.
 *
 * 설치 방법
 * 1. 새 구글시트를 하나 만든다 (예: "OASIS 비대면계약 신청대장").
 * 2. 시트 메뉴 "확장 프로그램 > Apps Script" 를 연다.
 * 3. 기본 코드를 지우고 이 파일 내용 전체를 붙여넣는다.
 * 4. 우측 상단 "배포 > 새 배포" → 유형 "웹 앱" 선택.
 *    - 실행 계정: 나 (본인)
 *    - 액세스 권한: 누구나 (Anyone) — Next.js 서버에서 호출해야 하므로 "로그인한 사용자만"으로 하면 안 됨.
 *    - 처음 배포할 때 "Drive 파일 생성/수정" 권한 승인 창이 뜨면 반드시 허용 (신분증·서명 보관용).
 * 5. 배포 후 나오는 웹 앱 URL을 복사해 Vercel 환경변수 GAS_WEBHOOK_URL 에 넣는다.
 * 6. 이 스크립트를 수정해서 다시 배포할 때는 "배포 관리 > 수정(연필) > 버전: 새 버전" 으로 올려야
 *    URL이 바뀌지 않는다(새 배포를 만들면 URL이 바뀌어 환경변수도 다시 바꿔야 한다).
 *
 * 주의: 서버(Next.js)에서 보내는 JSON은 일부러 영문 키만 쓴다(contractNo, name, phone ...).
 * 한글을 JSON 키로 쓰면 복사/붙여넣기 과정에서 유니코드 정규화(NFC/NFD)가 달라져
 * 겉보기엔 같은 글자인데 문자열 비교가 계속 실패하는 문제가 실제로 발생했다.
 * 시트에 보이는 한글 컬럼명은 COLUMNS 의 label 에서만 쓰고, 데이터 조회는 전부 영문 key 로 한다.
 */

const DRIVE_FOLDER_NAME = "OASIS 비대면신청 첨부파일";

const COLUMNS = [
  { key: "receivedAt", label: "접수일시" },
  { key: "contractNo", label: "계약번호" },
  { key: "name", label: "성명" },
  { key: "birth", label: "생년월일" },
  { key: "phone", label: "연락처" },
  { key: "address", label: "주소" },
  { key: "email", label: "이메일" },
  { key: "bizRegNo", label: "사업자등록번호" },
  { key: "planLabel", label: "선택플랜" },
  { key: "roomNo", label: "배정호실" }, // 담당자가 배정 후 승인 시 채워짐(updateStatus)
  { key: "startDate", label: "희망시작일" },
  { key: "endDate", label: "희망종료일" },
  { key: "rent", label: "희망월세" },
  { key: "bank", label: "환급은행" },
  { key: "accountNo", label: "환급계좌번호" },
  { key: "depositor", label: "예금주" },
  { key: "totalPaid", label: "입금신고액" },
  { key: "nameMatch", label: "예금주일치" },
  { key: "smsVerified", label: "SMS본인확인" },
  { key: "idPhotoUrl", label: "신분증사본" },
  { key: "signatureUrl", label: "서명" },
  { key: "status", label: "상태" },
  { key: "depositConfirmed", label: "입금확인" }, // 직원이 실제 입금 확인 후 시트에서 직접 체크/기록
  { key: "reminder10At", label: "10일전알림" }, // findEndingSoon/markReminderSent 가 채움
  { key: "reminder3At", label: "3일전알림" },
  { key: "renewalChoice", label: "갱신선택" }, // "재계약" | "계약만료" — recordRenewalChoice 가 채움
  { key: "renewalChoiceAt", label: "선택일시" },
];

function getOrCreateFolder_(name) {
  const it = DriveApp.getFoldersByName(name);
  if (it.hasNext()) return it.next();
  return DriveApp.createFolder(name);
}

function saveImageFile_(dataUrl, filenamePrefix) {
  if (!dataUrl) return "";
  const m = /^data:([^;]+);base64,(.+)$/.exec(dataUrl);
  if (!m) return "";
  const mime = m[1];
  const ext = mime.indexOf("png") >= 0 ? "png" : (mime.split("/")[1] || "jpg");
  const bytes = Utilities.base64Decode(m[2]);
  const blob = Utilities.newBlob(bytes, mime, `${filenamePrefix}.${ext}`);
  const folder = getOrCreateFolder_(DRIVE_FOLDER_NAME);
  const file = folder.createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return file.getUrl();
}

function findRowByContractNo_(sheet, contractNo) {
  const values = sheet.getDataRange().getValues();
  const headerRow = values[0] || [];
  const contractCol = headerRow.indexOf("계약번호");
  for (let i = 1; i < values.length; i++) {
    if (values[i][contractCol] === contractNo) return i + 1; // 1-based sheet row
  }
  return -1;
}

function updateStatus_(sheet, data) {
  const headerRow = sheet.getDataRange().getValues()[0] || [];
  const row = findRowByContractNo_(sheet, data.contractNo);
  if (row === -1) return { ok: false, error: "계약번호를 찾을 수 없습니다: " + data.contractNo };
  const updates = { 상태: data.status, 배정호실: data.roomNo, 입금확인: data.depositConfirmed };
  Object.keys(updates).forEach((label) => {
    if (updates[label] === undefined) return;
    const col = headerRow.indexOf(label);
    if (col >= 0) sheet.getRange(row, col + 1).setValue(updates[label]);
  });
  return { ok: true };
}

/** 헤더 행에 COLUMNS 의 라벨이 빠짐없이 있도록 맞춘다. 기존 시트에 새 컬럼(알림/갱신선택 등)을 추가할 때
 *  사용자가 직접 시트를 편집하지 않아도 되도록 끝에 자동으로 덧붙인다. */
function ensureHeader_(sheet) {
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(COLUMNS.map((c) => c.label));
    sheet.setFrozenRows(1);
    return;
  }
  const header = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  const missing = COLUMNS.map((c) => c.label).filter((label) => header.indexOf(label) === -1);
  if (missing.length > 0) {
    sheet.getRange(1, sheet.getLastColumn() + 1, 1, missing.length).setValues([missing]);
  }
}

function parseDate_(s) {
  const parts = String(s || "").split("-");
  if (parts.length !== 3) return null;
  const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  return isNaN(d.getTime()) ? null : d;
}

function daysBetween_(from, to) {
  const MS = 24 * 60 * 60 * 1000;
  const a = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  const b = new Date(to.getFullYear(), to.getMonth(), to.getDate());
  return Math.round((b - a) / MS);
}

/** 상태가 "계약서 발송완료"이고 아직 갱신선택이 없는 계약 중,
 *  오늘로부터 종료일까지 정확히 10일 또는 3일 남았고 해당 알림을 아직 안 보낸 것을 찾는다. */
function findEndingSoon_(sheet) {
  const values = sheet.getDataRange().getValues();
  const header = values[0] || [];
  const idx = {};
  COLUMNS.forEach((c) => { idx[c.key] = header.indexOf(c.label); });
  const today = new Date();
  const results = [];
  for (let i = 1; i < values.length; i++) {
    const row = values[i];
    if (row[idx.status] !== "계약서 발송완료") continue;
    if (idx.renewalChoice >= 0 && row[idx.renewalChoice]) continue; // 이미 선택 완료
    const endDate = parseDate_(row[idx.endDate]);
    if (!endDate) continue;
    const d = daysBetween_(today, endDate);
    let which = "";
    if (d === 10 && !(idx.reminder10At >= 0 && row[idx.reminder10At])) which = "10일전";
    else if (d === 3 && !(idx.reminder3At >= 0 && row[idx.reminder3At])) which = "3일전";
    if (!which) continue;
    results.push({
      contractNo: row[idx.contractNo],
      name: row[idx.name],
      email: row[idx.email],
      endDate: row[idx.endDate],
      which,
    });
  }
  return results;
}

function markReminderSent_(sheet, data) {
  const header = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  const row = findRowByContractNo_(sheet, data.contractNo);
  if (row === -1) return { ok: false, error: "계약번호를 찾을 수 없습니다: " + data.contractNo };
  const label = data.which === "10일전" ? "10일전알림" : "3일전알림";
  const col = header.indexOf(label);
  if (col >= 0) sheet.getRange(row, col + 1).setValue(new Date().toISOString());
  return { ok: true };
}

function recordRenewalChoice_(sheet, data) {
  const header = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  const row = findRowByContractNo_(sheet, data.contractNo);
  if (row === -1) return { ok: false, error: "계약번호를 찾을 수 없습니다: " + data.contractNo };
  const updates = { 갱신선택: data.choice, 선택일시: new Date().toISOString() };
  Object.keys(updates).forEach((label) => {
    const col = header.indexOf(label);
    if (col >= 0) sheet.getRange(row, col + 1).setValue(updates[label]);
  });
  return { ok: true };
}

function doPost(e) {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getActiveSheet();
  // V8 런타임은 e.postData.contents 를 이미 올바른 UTF-8 문자열로 준다.
  const data = JSON.parse(e.postData.contents);
  ensureHeader_(sheet);

  if (data.action === "updateStatus") {
    const result = updateStatus_(sheet, data);
    return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
  }
  if (data.action === "findEndingSoon") {
    const results = findEndingSoon_(sheet);
    return ContentService.createTextOutput(JSON.stringify({ ok: true, results })).setMimeType(ContentService.MimeType.JSON);
  }
  if (data.action === "markReminderSent") {
    const result = markReminderSent_(sheet, data);
    return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
  }
  if (data.action === "recordRenewalChoice") {
    const result = recordRenewalChoice_(sheet, data);
    return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
  }

  const idPhotoUrl = saveImageFile_(data.idPhotoDataUrl, `${data.contractNo}_신분증`);
  const signatureUrl = saveImageFile_(data.signatureDataUrl, `${data.contractNo}_서명`);

  const row = COLUMNS.map((c) => {
    if (c.key === "receivedAt") return data.receivedAt || new Date().toISOString();
    if (c.key === "idPhotoUrl") return idPhotoUrl;
    if (c.key === "signatureUrl") return signatureUrl;
    return data[c.key] !== undefined ? data[c.key] : "";
  });
  sheet.appendRow(row);

  return ContentService.createTextOutput(JSON.stringify({ ok: true, idPhotoUrl, signatureUrl }))
    .setMimeType(ContentService.MimeType.JSON);
}

function doGet() {
  return ContentService.createTextOutput("OASIS apply-log webhook is alive.");
}

/**
 * 드라이브 권한을 승인받기 위한 1회용 함수.
 * 편집기 상단 드롭다운에서 이 함수(_forceAuth)를 선택하고 ▶ 실행 → 권한 승인 창에서 허용.
 * 승인 후에는 그대로 둬도 되고 지워도 상관없다(실제 동작에 영향 없음).
 */
function _forceAuth() {
  getOrCreateFolder_(DRIVE_FOLDER_NAME);
}
