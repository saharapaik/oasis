/**
 * OASIS 세금계산서 신청(/tax-invoice.html) 접수용 Google Apps Script.
 * apply.html 쪽 신청대장과는 별개의 구글시트에 붙인다 — 담당자가 다를 수 있고,
 * 사업자등록증 원본을 구글 드라이브에 보관하기 위해 완전히 분리했다.
 *
 * 설치 방법
 * 1. 이 시트(세금계산서 신청용)에서 확장 프로그램 > Apps Script 를 연다.
 * 2. 기본 코드를 지우고 이 파일 내용 전체를 붙여넣는다.
 * 3. 배포 > 새 배포 → 유형 "웹 앱"
 *    - 실행 계정: 나 (본인)
 *    - 액세스 권한: 누구나 (Anyone)
 * 4. 처음 배포할 때 "Drive 파일 생성/수정" 권한 승인 창이 뜬다 — 반드시 허용해야
 *    사업자등록증 파일을 저장할 수 있다.
 * 5. 나온 웹 앱 URL을 Vercel 환경변수 TAX_INVOICE_GAS_URL 에 넣는다.
 * 6. 수정 후 재배포는 "배포 관리 > 수정(연필) > 버전: 새 버전" 으로 — URL 유지됨.
 *
 * 사업자등록증 파일은 이 스크립트를 실행하는 구글 계정의 드라이브(폴더: "OASIS 사업자등록증")에
 * 저장되며, 기본적으로 비공개(소유자만 열람 가능)다. 다른 사람과 공유하려면 드라이브에서
 * 직접 공유 설정을 바꾸면 된다.
 */

const SHEET_NAME = "세금계산서신청";
const DRIVE_FOLDER_NAME = "OASIS 사업자등록증";

/** new Date().toISOString() 은 UTC("Z") 문자열이라 한국시간이 아닌 것처럼 보여서 항상 KST로 통일한다. */
function formatKstDateTime_(dateOrIsoString) {
  const d = dateOrIsoString instanceof Date ? dateOrIsoString : new Date(dateOrIsoString || Date.now());
  return Utilities.formatDate(d, "Asia/Seoul", "yyyy-MM-dd HH:mm:ss");
}

const COLUMNS = [
  { key: "receivedAt", label: "접수일시" },
  { key: "contractNo", label: "계약번호" },
  { key: "companyName", label: "상호" },
  { key: "repName", label: "대표자명" },
  { key: "bizRegNo", label: "사업자등록번호" },
  { key: "email", label: "이메일" },
  { key: "fileUrl", label: "사업자등록증" },
  { key: "status", label: "상태" },
];

function getOrCreateFolder_(name) {
  const it = DriveApp.getFoldersByName(name);
  if (it.hasNext()) return it.next();
  return DriveApp.createFolder(name);
}

function saveCertFile_(dataUrl, contractNo) {
  const m = /^data:([^;]+);base64,(.+)$/.exec(dataUrl || "");
  if (!m) throw new Error("잘못된 파일 데이터입니다.");
  const mime = m[1];
  const base64 = m[2];
  const ext = mime.indexOf("pdf") >= 0 ? "pdf" : (mime.split("/")[1] || "jpg");
  const bytes = Utilities.base64Decode(base64);
  const blob = Utilities.newBlob(bytes, mime, `${contractNo}_사업자등록증.${ext}`);
  const folder = getOrCreateFolder_(DRIVE_FOLDER_NAME);
  const file = folder.createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return file.getUrl();
}

function findRowByContractNo_(sheet, contractNo) {
  const values = sheet.getDataRange().getValues();
  const header = values[0] || [];
  const col = header.indexOf("계약번호");
  for (let i = 1; i < values.length; i++) {
    if (values[i][col] === contractNo) return i + 1;
  }
  return -1;
}

function updateStatus_(sheet, data) {
  const header = sheet.getDataRange().getValues()[0] || [];
  const row = findRowByContractNo_(sheet, data.contractNo);
  if (row === -1) return { ok: false, error: "계약번호를 찾을 수 없습니다: " + data.contractNo };
  const col = header.indexOf("상태");
  if (col >= 0) sheet.getRange(row, col + 1).setValue(data.status);
  return { ok: true };
}

function doPost(e) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(SHEET_NAME) || ss.insertSheet(SHEET_NAME);
  const data = JSON.parse(e.postData.contents);

  if (sheet.getLastRow() === 0) {
    sheet.appendRow(COLUMNS.map((c) => c.label));
    sheet.setFrozenRows(1);
  }

  if (data.action === "updateStatus") {
    const result = updateStatus_(sheet, data);
    return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
  }

  const fileUrl = data.bizCertDataUrl ? saveCertFile_(data.bizCertDataUrl, data.contractNo || "미상") : "";

  // 라벨로 실제 컬럼 위치를 찾아서 쓴다 (위치 기반 appendRow는 헤더 순서가 어긋나면
  // 값이 잘못된 칸에 들어가는 버그가 있었다 — apply-log.gs 쪽에서 실제로 발생 확인됨).
  const header = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  const rowValues = new Array(header.length).fill("");
  COLUMNS.forEach((c) => {
    const col = header.indexOf(c.label);
    if (col === -1) return;
    let value;
    if (c.key === "receivedAt") value = formatKstDateTime_(data.receivedAt);
    else if (c.key === "fileUrl") value = fileUrl;
    else value = data[c.key] !== undefined ? data[c.key] : "";
    rowValues[col] = value;
  });
  sheet.getRange(sheet.getLastRow() + 1, 1, 1, header.length).setValues([rowValues]);

  return ContentService.createTextOutput(JSON.stringify({ ok: true, fileUrl }))
    .setMimeType(ContentService.MimeType.JSON);
}

function doGet() {
  return ContentService.createTextOutput("OASIS tax-invoice webhook is alive.");
}
