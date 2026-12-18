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
const COUPON_SHEET_NAME = "쿠폰";
const KAKAO_TOKEN_SHEET_NAME = "카카오토큰";
const SHORT_LINK_SHEET_NAME = "단축링크";

/** 신청대장(메인) 시트를 항상 같은 탭으로 가리킨다. "쿠폰" 탭을 추가한 뒤로는
 *  getActiveSheet() 를 쓰면(마지막으로 보던 탭이 "쿠폰"이면) 신청 데이터가
 *  엉뚱한 탭에 쓰일 위험이 있어, 위치가 고정된 첫 번째 탭을 메인 시트로 삼는다. */
function getMainSheet_() {
  return SpreadsheetApp.getActiveSpreadsheet().getSheets()[0];
}

const COUPON_COLUMNS = [
  { key: "code", label: "쿠폰코드" },
  { key: "discount", label: "할인액" },
  { key: "issuedAt", label: "발급일시" },
  { key: "note", label: "비고" },
  { key: "used", label: "사용여부" },
  { key: "usedContractNo", label: "사용계약번호" },
  { key: "usedAt", label: "사용일시" },
];

function getCouponSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(COUPON_SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(COUPON_SHEET_NAME);
    sheet.appendRow(COUPON_COLUMNS.map((c) => c.label));
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function findCouponRow_(sheet, code) {
  const values = sheet.getDataRange().getValues();
  const header = values[0] || [];
  const col = header.indexOf("쿠폰코드");
  const norm = String(code || "").trim().toUpperCase();
  for (let i = 1; i < values.length; i++) {
    if (String(values[i][col] || "").trim().toUpperCase() === norm) return i + 1; // 1-based
  }
  return -1;
}

/** 쿠폰 코드가 유효하고(존재 + 미사용) 할인액을 얼마인지만 확인한다 — 소비(사용처리)는 하지 않는다. */
function validateCoupon_(data) {
  const sheet = getCouponSheet_();
  const row = findCouponRow_(sheet, data.code);
  if (row === -1) return { ok: false, error: "존재하지 않는 쿠폰 코드입니다." };
  const header = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  const get_ = (label) => sheet.getRange(row, header.indexOf(label) + 1).getValue();
  if (get_("사용여부")) return { ok: false, error: "이미 사용된 쿠폰입니다." };
  const discount = Number(get_("할인액")) || 0;
  return { ok: true, discount };
}

/** 신청 제출 시점에 쿠폰을 실제로 소비(사용처리) 한다 — 동시에 같은 코드가 다시 쓰이지 않도록
 *  여기서 한 번 더 미사용 여부를 확인하고(이중 검증), 사용 처리까지 한 번에 한다. */
function useCoupon_(data) {
  const sheet = getCouponSheet_();
  const row = findCouponRow_(sheet, data.code);
  if (row === -1) return { ok: false, error: "존재하지 않는 쿠폰 코드입니다." };
  const header = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  const get_ = (label) => sheet.getRange(row, header.indexOf(label) + 1).getValue();
  const set_ = (label, value) => {
    const col = header.indexOf(label);
    if (col >= 0) sheet.getRange(row, col + 1).setValue(value);
  };
  if (get_("사용여부")) return { ok: false, error: "이미 사용된 쿠폰입니다." };
  const discount = Number(get_("할인액")) || 0;
  set_("사용여부", "사용됨");
  set_("사용계약번호", data.contractNo || "");
  set_("사용일시", formatKstDateTime_(new Date()));
  return { ok: true, discount };
}

/** 관리자별 카카오 "나에게 보내기" refresh token 저장소 — 라벨(관리자 이름/식별자)로 1인당 1행.
 *  access token 은 짧게 만료되므로 저장하지 않고, 보낼 때마다 이 refresh token 으로 새로 발급받는다. */
function getKakaoTokenSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(KAKAO_TOKEN_SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(KAKAO_TOKEN_SHEET_NAME);
    sheet.appendRow(["관리자", "refreshToken", "등록일시"]);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function findKakaoTokenRow_(sheet, label) {
  const values = sheet.getDataRange().getValues();
  for (let i = 1; i < values.length; i++) {
    if (String(values[i][0] || "").trim() === String(label || "").trim()) return i + 1; // 1-based
  }
  return -1;
}

/** 로그인 콜백에서 처음 발급받거나, 발송 시 refresh token 이 교체됐을 때 갱신(upsert)한다. */
function saveKakaoToken_(data) {
  const sheet = getKakaoTokenSheet_();
  const row = findKakaoTokenRow_(sheet, data.label);
  if (row === -1) {
    sheet.appendRow([data.label, data.refreshToken, formatKstDateTime_(new Date())]);
  } else {
    sheet.getRange(row, 2).setValue(data.refreshToken);
    sheet.getRange(row, 3).setValue(formatKstDateTime_(new Date()));
  }
  return { ok: true };
}

/** 알림 발송 시 등록된 관리자 전원의 토큰을 한 번에 가져온다. */
function listKakaoTokens_() {
  const sheet = getKakaoTokenSheet_();
  const values = sheet.getDataRange().getValues();
  const tokens = [];
  for (let i = 1; i < values.length; i++) {
    const label = String(values[i][0] || "").trim();
    const refreshToken = String(values[i][1] || "").trim();
    if (label && refreshToken) tokens.push({ label, refreshToken });
  }
  return { ok: true, tokens };
}

/** 승인 링크처럼 아주 긴 서명 토큰 URL을 짧은 id 로 바꿔 저장해둔다 — 카카오 "나에게 보내기" 메시지는
 *  200자 제한이라 긴 URL을 그대로 넣으면 잘리거나, 버튼/링크가 아예 렌더링되지 않는 문제가 있어서
 *  (실측, 2026-12-18) 텍스트에 직접 넣을 수 있는 짧은 URL이 필요하다. */
function getShortLinkSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHORT_LINK_SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHORT_LINK_SHEET_NAME);
    sheet.appendRow(["id", "원본URL", "생성일시"]);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function createShortLink_(data) {
  const sheet = getShortLinkSheet_();
  const id = Utilities.getUuid().replace(/-/g, "").slice(0, 10);
  sheet.appendRow([id, data.url, formatKstDateTime_(new Date())]);
  return { ok: true, id };
}

function resolveShortLink_(data) {
  const sheet = getShortLinkSheet_();
  const values = sheet.getDataRange().getValues();
  for (let i = 1; i < values.length; i++) {
    if (String(values[i][0] || "").trim() === String(data.id || "").trim()) {
      return { ok: true, url: values[i][1] };
    }
  }
  return { ok: false, error: "단축링크를 찾을 수 없습니다: " + data.id };
}

const COLUMNS = [
  { key: "receivedAt", label: "접수일시" },
  { key: "contractNo", label: "계약번호" },
  { key: "name", label: "성명" },
  { key: "birth", label: "생년월일" },
  { key: "phone", label: "연락처" },
  { key: "address", label: "주소" },
  { key: "email", label: "이메일" },
  { key: "bizRegNo", label: "사업자등록번호" },
  { key: "foreignRegNo", label: "외국인등록번호" }, // 외국인인 경우만 입력 — 계약서 본문에는 인쇄하지 않고 직원 확인용으로만 보관
  { key: "bizType", label: "사업자유형" }, // "개인사업자" | "법인사업자" — 법인은 베이직 플랜 불가
  { key: "planLabel", label: "선택플랜" },
  { key: "roomNo", label: "배정호실" }, // 담당자가 배정 후 승인 시 채워짐(updateStatus)
  { key: "startDate", label: "희망시작일" },
  { key: "endDate", label: "희망종료일" },
  { key: "rent", label: "희망월세" },
  { key: "bank", label: "환급은행" },
  { key: "accountNo", label: "환급계좌번호" },
  { key: "depositor", label: "예금주" },
  { key: "totalPaid", label: "입금신고액" },
  { key: "couponCode", label: "쿠폰코드" },
  { key: "couponDiscount", label: "쿠폰할인액" },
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
  { key: "desiredMonths", label: "재계약희망개월수" },
  { key: "proposedEndDate", label: "재계약희망종료일" },
  { key: "renewalTotalPaid", label: "재계약입금신고액" },
  { key: "renewalSignatureUrl", label: "재계약서명" },
  { key: "proofSubmittedAt", label: "사업자이전증빙제출일" }, // 메뉴 "이전증빙 확인 처리" 가 채움
  { key: "delayDays", label: "지연일수" },
  { key: "penaltyAmount", label: "지연손해금(차감액)" },
  { key: "excessInterest", label: "지연이자(초과청구액)" },
  { key: "depositReturnedAt", label: "보증금반환일" }, // 메뉴 "보증금 반환 처리" 가 채움
  { key: "closedAt", label: "계약종료처리일" },
  { key: "rejectionNoticeAt", label: "반려통지제출일" }, // /refund-request.html 제출 시 채워짐
  { key: "rejectionNoticeUrl", label: "반려통지서" },
  { key: "rejectionReasonNote", label: "반려사유메모" },
  { key: "rejectionRefundedAt", label: "반려환불일" }, // 메뉴 "반려환불 처리" 가 채움
  { key: "revisionReason", label: "보완요청사유" }, // requestRevision_ 이 채움 — 승인 전 서류 미비 시
  { key: "revisionRequestedAt", label: "보완요청일시" },
  { key: "cancellationNoticeUrl", label: "계약취소통지서" }, // 계약 종료/환불 처리 시 자동 생성 — 임차인 발송용
  { key: "withdrawalNoticeUrl", label: "세무서철회통지서" }, // 계약 종료/환불 처리 시 자동 생성 — 세무서 제출용(직원이 직접 발송)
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

const NOTICE_DRIVE_FOLDER_NAME = "OASIS 계약종료 통지문서";

/** 0-based 컬럼 인덱스를 A1 표기 컬럼 문자로 바꾼다(조건부서식 수식 작성용). */
function colLetter_(index0) {
  let n = index0 + 1;
  let s = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    s = String.fromCharCode(65 + rem) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

/** 계약취소통지서 — 임차인에게 "계약이 취소/종료되어 환불 처리되었다"는 사실을 알리는 통지문.
 *  data: { contractNo, tenantName, tenantBirth, endDate, reason, refundAmount } */
function generateCancellationNoticePdf_(data) {
  const doc = DocumentApp.create(`계약취소통지서_${data.contractNo}`);
  const body = doc.getBody();
  body.appendParagraph("계약 취소(종료) 통지서").setHeading(DocumentApp.ParagraphHeading.TITLE).setAlignment(DocumentApp.HorizontalAlignment.CENTER);
  body.appendParagraph("");
  body.appendParagraph("발신: 주식회사 사하라(임대인) · 경기도 파주시 미래로 369-27 201호 · 010-2356-8836");
  body.appendParagraph("수신: " + data.tenantName + " 귀하");
  body.appendParagraph("");
  body.appendTable([
    ["계약번호", data.contractNo],
    ["임차인", data.tenantName + (data.tenantBirth ? " (생년월일: " + data.tenantBirth + ")" : "")],
    ["계약 취소(종료) 일자", data.endDate],
    ["취소(종료) 사유", data.reason],
    ["환불 금액", data.refundAmount != null ? Number(data.refundAmount).toLocaleString() + "원" : "-"],
  ]);
  body.appendParagraph("");
  body.appendParagraph(
    "위와 같이 귀하와 체결한 비상주오피스 이용계약(계약번호 " + data.contractNo + ")이 취소(종료)되어 환불 처리되었음을 통지합니다. " +
    "본 계약서 원본 및 사본은 이 통지와 동시에 효력을 상실하며, 귀하는 이를 사업자등록, 사업자등록 정정, 사업장 소재지 변경 등 " +
    "어떠한 목적으로도 다시 사용할 수 없습니다. 무효화된 계약서를 재사용하여 사업자등록 등을 시도하는 경우 이는 사문서의 " +
    "부정사용에 해당할 수 있으며, 이로 인하여 임대인에게 발생하는 손해에 대하여 귀하가 민형사상 책임을 집니다.",
  );
  body.appendParagraph("");
  body.appendParagraph(todayStr_() + "  주식회사 사하라").setAlignment(DocumentApp.HorizontalAlignment.RIGHT);
  doc.saveAndClose();
  return docToDriveFile_(doc.getId(), `계약취소통지서_${data.contractNo}.pdf`);
}

/** 사업장 사용동의 철회 통지서 — 관할 세무서 제출용(직원이 직접 발송). 임차인에게도 참고용으로 함께 보낸다.
 *  data: { contractNo, tenantName, tenantBirth, endDate, reason } */
function generateWithdrawalNoticePdf_(data) {
  const doc = DocumentApp.create(`사업장사용동의철회통지서_${data.contractNo}`);
  const body = doc.getBody();
  body.appendParagraph("사업장 사용동의 철회 통지서").setHeading(DocumentApp.ParagraphHeading.TITLE).setAlignment(DocumentApp.HorizontalAlignment.CENTER);
  body.appendParagraph("");
  body.appendParagraph("수신: 관할 세무서 (담당자 기재)");
  body.appendParagraph("발신: 주식회사 사하라(임대인) · 경기도 파주시 미래로 369-27 201호 · 010-2356-8836");
  body.appendParagraph("");
  body.appendParagraph("제목: 비상주오피스 임대차계약 무효화 및 사업장 사용동의 철회 통지");
  body.appendParagraph("");
  body.appendTable([
    ["계약번호", data.contractNo],
    ["임차인(신청인)", data.tenantName + (data.tenantBirth ? " (생년월일: " + data.tenantBirth + ")" : "")],
    ["사업장 소재지", "경기도 파주시 미래로 369-27 201호"],
    ["계약 종료(무효화) 일자", data.endDate],
    ["종료 사유", data.reason],
  ]);
  body.appendParagraph("");
  body.appendParagraph(
    "위 계약은 상기 일자로 환불 또는 종료·무효 처리되었으며, 이에 따라 임차인이 위 주소지를 사업장 소재지로 사용하는 것에 대한 " +
    "본인(임대인)의 동의는 전부 철회되었음을 통지합니다. 향후 위 임차인이 동일 계약서 또는 동일 주소지를 사업자등록, " +
    "사업자등록 정정, 사업장 소재지 변경 등의 목적으로 다시 사용하는 경우, 이는 본인의 동의 없이 이루어지는 것임을 알려드립니다.",
  );
  body.appendParagraph("");
  body.appendParagraph(todayStr_() + "  주식회사 사하라 (직인)").setAlignment(DocumentApp.HorizontalAlignment.RIGHT);
  doc.saveAndClose();
  return docToDriveFile_(doc.getId(), `사업장사용동의철회통지서_${data.contractNo}.pdf`);
}

/** DocumentApp 으로 만든 구글문서를 PDF로 변환해 Drive에 저장하고(원본 문서는 삭제), 공유 링크를 돌려준다. */
function docToDriveFile_(docId, pdfName) {
  const pdfBlob = DriveApp.getFileById(docId).getAs("application/pdf");
  const folder = getOrCreateFolder_(NOTICE_DRIVE_FOLDER_NAME);
  const pdfFile = folder.createFile(pdfBlob).setName(pdfName);
  pdfFile.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  DriveApp.getFileById(docId).setTrashed(true); // 원본 구글문서는 필요 없으니 지운다(PDF만 남김)
  return pdfFile.getUrl();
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

/** 승인 링크를 두 번 열어 중복 처리되는 걸 막기 위해, 처리 전 현재 상태를 조회한다.
 *  (관리자 2명이 같은 알림을 받고 동시에 승인 버튼을 누르는 경우 대비) */
function getContractStatus_(data) {
  const sheet = getMainSheet_();
  const header = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  const row = findRowByContractNo_(sheet, data.contractNo);
  if (row === -1) return { ok: false, error: "계약번호를 찾을 수 없습니다: " + data.contractNo };
  const get_ = (label) => String(sheet.getRange(row, header.indexOf(label) + 1).getValue() || "");
  return { ok: true, status: get_("상태"), idPhotoUrl: get_("신분증사본"), signatureUrl: get_("서명") };
}

/** 승인 전 서류(신분증·서명 등)가 미비할 때 반려 대신 쓴다 — 상태를 "서류보완요청"으로 바꾸고
 *  사유를 기록한다. 실제 안내 메일은 Next.js 쪽(requestRevision)에서 보낸다. */
function requestRevision_(sheet, data) {
  const header = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  const row = findRowByContractNo_(sheet, data.contractNo);
  if (row === -1) return { ok: false, error: "계약번호를 찾을 수 없습니다: " + data.contractNo };
  const get_ = (label) => sheet.getRange(row, header.indexOf(label) + 1).getValue();
  const set_ = (label, value) => {
    const col = header.indexOf(label);
    if (col >= 0) sheet.getRange(row, col + 1).setValue(value);
  };
  set_("상태", "서류보완요청(재제출 필요)");
  set_("보완요청사유", data.reason || "");
  set_("보완요청일시", formatKstDateTime_(new Date()));
  return { ok: true, tenantName: get_("성명"), tenantEmail: get_("이메일") };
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
  // 시트 셀 서식이 "자동"이면 "YYYY-MM-DD" 문자열을 써도 구글시트가 실제 Date 값으로
  // 바꿔버린다. getValues() 로 다시 읽으면 문자열이 아니라 Date 객체가 온다 — 두 경우 다 처리.
  if (s instanceof Date) {
    return isNaN(s.getTime()) ? null : new Date(s.getFullYear(), s.getMonth(), s.getDate());
  }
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
  const tz = Session.getScriptTimeZone();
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
      phone: String(row[idx.phone] || ""),
      endDate: Utilities.formatDate(endDate, tz, "yyyy-MM-dd"), // Date 객체일 수 있어 항상 깨끗한 문자열로 변환
      monthlyRent: Number(row[idx.rent]) || 0,
      roomNo: String(row[idx.roomNo] || ""),
      bizType: String(row[idx.bizType] || "개인사업자"),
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
  if (col >= 0) sheet.getRange(row, col + 1).setValue(formatKstDateTime_(new Date()));
  return { ok: true };
}

const RENEWAL_STATUS_BY_CHOICE = {
  "재계약": "재계약 요청(담당자 확인 필요)",
  "계약만료": "계약만료 확인(퇴실 절차 진행)",
};

function recordRenewalChoice_(sheet, data) {
  const header = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  const row = findRowByContractNo_(sheet, data.contractNo);
  if (row === -1) return { ok: false, error: "계약번호를 찾을 수 없습니다: " + data.contractNo };

  let signatureUrl = "";
  if (data.signatureDataUrl) {
    signatureUrl = saveImageFile_(data.signatureDataUrl, `${data.contractNo}_재계약서명`);
  }

  const updates = {
    갱신선택: data.choice,
    선택일시: formatKstDateTime_(new Date()),
    상태: RENEWAL_STATUS_BY_CHOICE[data.choice],
  };
  if (data.desiredMonths !== undefined) updates["재계약희망개월수"] = data.desiredMonths;
  if (data.proposedEndDate !== undefined) updates["재계약희망종료일"] = data.proposedEndDate;
  if (data.totalPaid !== undefined) updates["재계약입금신고액"] = data.totalPaid;
  if (signatureUrl) updates["재계약서명"] = signatureUrl;
  Object.keys(updates).forEach((label) => {
    if (updates[label] === undefined) return;
    const col = header.indexOf(label);
    if (col >= 0) sheet.getRange(row, col + 1).setValue(updates[label]);
  });
  return { ok: true, signatureUrl };
}

/** 임차인이 제출한 재계약 희망기간을 담당자가 승인·확정했을 때: 종료일 갱신 + 알림/선택 기록 초기화. */
function confirmRenewal_(sheet, data) {
  const header = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  const row = findRowByContractNo_(sheet, data.contractNo);
  if (row === -1) return { ok: false, error: "계약번호를 찾을 수 없습니다: " + data.contractNo };
  const set_ = (label, value) => {
    const col = header.indexOf(label);
    if (col >= 0) sheet.getRange(row, col + 1).setValue(value);
  };
  set_("희망종료일", data.newEndDate);
  set_("상태", "계약서 발송완료");
  if (data.monthlyRent !== undefined) set_("희망월세", data.monthlyRent);
  if (data.planLabel !== undefined) set_("선택플랜", data.planLabel);
  if (data.totalPaid !== undefined) {
    set_("입금확인", `${Number(data.totalPaid).toLocaleString()}원 확인(담당자, 재계약)`);
  }
  set_("10일전알림", "");
  set_("3일전알림", "");
  set_("갱신선택", "");
  set_("선택일시", "");
  set_("재계약희망개월수", "");
  set_("재계약희망종료일", "");
  set_("재계약입금신고액", "");
  set_("재계약서명", "");
  return { ok: true };
}

/** 임차인이 웹에서 업로드한 사업자등록 이전/폐업 증빙을 저장하고, 제10조 기준 지연손해금을 자동계산한다. */
function submitMoveoutProof_(sheet, data) {
  const header = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  const row = findRowByContractNo_(sheet, data.contractNo);
  if (row === -1) return { ok: false, error: "계약번호를 찾을 수 없습니다: " + data.contractNo };

  const endDateStr = sheet.getRange(row, header.indexOf("희망종료일") + 1).getValue();
  const endDate = parseDate_(endDateStr);
  if (!endDate) return { ok: false, error: "희망종료일을 읽을 수 없습니다." };

  const fileUrl = saveImageFile_(data.proofDataUrl, `${data.contractNo}_이전증빙`);
  const submittedDate = new Date();
  const submittedStr = Utilities.formatDate(submittedDate, Session.getScriptTimeZone(), "yyyy-MM-dd");

  const totalDelay = Math.max(0, daysBetween_(endDate, submittedDate));
  let delayDays = 0, penalty = 0, interest = 0;
  if (totalDelay > 7) {
    delayDays = totalDelay;
    const raw = Math.round((50000 / 30) * delayDays);
    penalty = Math.min(50000, raw);
    interest = Math.max(0, raw - 50000);
  }

  const set_ = (label, value) => {
    const col = header.indexOf(label);
    if (col >= 0) sheet.getRange(row, col + 1).setValue(value);
  };
  set_("사업자이전증빙제출일", submittedStr);
  set_("지연일수", delayDays);
  set_("지연손해금(차감액)", penalty);
  set_("지연이자(초과청구액)", interest);
  set_("상태", "사업자등록 이전증빙 확인완료");

  return {
    ok: true,
    fileUrl,
    delayDays,
    penalty,
    interest,
    refundAmount: 50000 - penalty,
    refundBank: sheet.getRange(row, header.indexOf("환급은행") + 1).getValue(),
    refundAccountNo: sheet.getRange(row, header.indexOf("환급계좌번호") + 1).getValue(),
    depositorName: sheet.getRange(row, header.indexOf("예금주") + 1).getValue(),
    tenantName: sheet.getRange(row, header.indexOf("성명") + 1).getValue(),
    tenantEmail: sheet.getRange(row, header.indexOf("이메일") + 1).getValue(),
  };
}

/** 담당자가 실제 보증금 이체를 마치고 "반환완료"를 확정했을 때: 반환일 기록 + 계약종료 상태로 전환. */
function returnDeposit_(sheet, data) {
  const header = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  const row = findRowByContractNo_(sheet, data.contractNo);
  if (row === -1) return { ok: false, error: "계약번호를 찾을 수 없습니다: " + data.contractNo };
  const returnedStr = data.returnedAt || Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyy-MM-dd");
  const set_ = (label, value) => {
    const col = header.indexOf(label);
    if (col >= 0) sheet.getRange(row, col + 1).setValue(value);
  };
  set_("보증금반환일", returnedStr);
  set_("계약종료처리일", returnedStr);
  set_("상태", "계약종료(완료)");
  return { ok: true };
}

/** 임차인이 홈페이지에서 직접 "퇴실/계약종료 신청"을 할 때 — 계약번호 + 연락처(또는 이메일)로
 *  본인 계약인지 가볍게 대조하고, 아직 진행 중(계약서 발송완료)인 계약인지 확인한다.
 *  실제 토큰 발급·메일 발송은 Next.js 쪽에서 이 결과를 받아 처리한다. */
function findContractForMoveout_(sheet, data) {
  const header = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  const row = findRowByContractNo_(sheet, data.contractNo);
  if (row === -1) return { ok: false, error: "계약번호를 찾을 수 없습니다. 다시 확인해주세요." };
  const get_ = (label) => sheet.getRange(row, header.indexOf(label) + 1).getValue();

  const status = get_("상태");
  if (status !== "계약서 발송완료") {
    return { ok: false, error: "진행 중인 계약이 아닙니다(상태: " + status + "). 문의: 010-2356-8836" };
  }

  const identifier = String(data.identifier || "").trim().toLowerCase();
  const phone = String(get_("연락처") || "").replace(/-/g, "");
  const email = String(get_("이메일") || "").trim().toLowerCase();
  const matchesPhone = identifier.replace(/-/g, "") === phone;
  const matchesEmail = identifier === email;
  if (!matchesPhone && !matchesEmail) {
    return { ok: false, error: "계약번호와 연락처(또는 이메일)가 일치하지 않습니다." };
  }

  return {
    ok: true,
    tenantName: get_("성명"),
    tenantEmail: email,
    endDate: get_("희망종료일") instanceof Date
      ? Utilities.formatDate(get_("희망종료일"), Session.getScriptTimeZone(), "yyyy-MM-dd")
      : String(get_("희망종료일") || ""),
  };
}

/** 사업자등록 반려로 전액 환불을 요청할 때 — 계약번호+연락처(또는 이메일)로 본인 계약 대조,
 *  반려통지서 파일을 Drive에 저장하고 상태를 "담당자 확인 필요"로 바꾼다.
 *  실제 환불 여부(제20조②의 임차인 귀책 예외 등)는 담당자가 반려통지서 내용을 보고 판단한다. */
function submitRejectionRefund_(sheet, data) {
  const header = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  const row = findRowByContractNo_(sheet, data.contractNo);
  if (row === -1) return { ok: false, error: "계약번호를 찾을 수 없습니다. 다시 확인해주세요." };
  const get_ = (label) => sheet.getRange(row, header.indexOf(label) + 1).getValue();
  const set_ = (label, value) => {
    const col = header.indexOf(label);
    if (col >= 0) sheet.getRange(row, col + 1).setValue(value);
  };

  const status = get_("상태");
  if (status !== "계약서 발송완료") {
    return { ok: false, error: "진행 중인 계약이 아닙니다(상태: " + status + "). 문의: 010-2356-8836" };
  }

  const identifier = String(data.identifier || "").trim().toLowerCase();
  const phone = String(get_("연락처") || "").replace(/-/g, "");
  const email = String(get_("이메일") || "").trim().toLowerCase();
  if (identifier.replace(/-/g, "") !== phone && identifier !== email) {
    return { ok: false, error: "계약번호와 연락처(또는 이메일)가 일치하지 않습니다." };
  }

  const noticeUrl = data.noticeDataUrl ? saveImageFile_(data.noticeDataUrl, `${data.contractNo}_반려통지서`) : "";
  set_("반려통지제출일", formatKstDateTime_(new Date()));
  set_("반려통지서", noticeUrl);
  set_("반려사유메모", data.reasonNote || "");
  set_("상태", "사업자등록반려 환불요청(담당자 확인 필요)");

  return {
    ok: true,
    tenantName: get_("성명"),
    tenantEmail: email,
    totalPaid: Number(get_("입금신고액")) || 0,
    noticeUrl,
  };
}

/* ========================================================================
 * 시트 메뉴 "OASIS 관리" — 담당자가 시트에서 직접 계약자 단계를 관리한다.
 * 사용법: 관리할 계약자의 "행 중 아무 셀"을 선택한 뒤 메뉴에서 실행.
 * ====================================================================== */

function onOpen() {
  ensureHeader_(getMainSheet_());
  SpreadsheetApp.getUi()
    .createMenu("OASIS 관리")
    .addItem("① 재계약 처리 (선택한 행)", "menuProcessRenewal_")
    .addItem("② 사업자등록 이전증빙 확인 (선택한 행)", "menuConfirmProof_")
    .addItem("③ 보증금 반환·계약종료 처리 (선택한 행)", "menuReturnDeposit_")
    .addItem("④ 쿠폰 발급", "menuIssueCoupon_")
    .addItem("⑤ 사업자등록 반려환불 처리 (선택한 행)", "menuProcessRejectionRefund_")
    .addToUi();
}

/** ④ 쿠폰 발급 — 할인액을 입력받아 랜덤 코드를 생성하고 "쿠폰" 탭에 기록한다. */
function menuIssueCoupon_() {
  const ui = SpreadsheetApp.getUi();
  try {
    const resp = ui.prompt("쿠폰 발급", "할인액을 입력하세요 (원, 숫자만)", ui.ButtonSet.OK_CANCEL);
    if (resp.getSelectedButton() !== ui.Button.OK) return;
    const discount = Number(resp.getResponseText().trim());
    if (!discount || discount <= 0) {
      ui.alert("올바른 할인액을 입력해주세요.");
      return;
    }
    const noteResp = ui.prompt("쿠폰 발급", "비고(발급 대상/사유 — 선택, 비워도 됨)", ui.ButtonSet.OK_CANCEL);
    if (noteResp.getSelectedButton() !== ui.Button.OK) return;
    const note = noteResp.getResponseText().trim();

    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // 혼동되는 0/O, 1/I 제외
    let code = "";
    for (let i = 0; i < 8; i++) code += chars[Math.floor(Math.random() * chars.length)];

    const sheet = getCouponSheet_();
    sheet.appendRow([code, discount, formatKstDateTime_(new Date()), note, "", "", ""]);

    ui.alert("쿠폰 발급 완료\n\n코드: " + code + "\n할인액: " + discount.toLocaleString() + "원\n\n이 코드를 고객에게 전달해주세요.");
  } catch (err) {
    ui.alert("오류: " + err.message);
  }
}

function getSelectedRow_() {
  const sheet = SpreadsheetApp.getActiveSheet();
  const row = sheet.getActiveCell().getRow();
  if (row <= 1) throw new Error("데이터가 있는 계약자 행의 셀을 하나 선택한 뒤 다시 실행해주세요 (헤더 행 제외).");
  const header = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  const contractNoCol = header.indexOf("계약번호");
  const contractNo = contractNoCol >= 0 ? sheet.getRange(row, contractNoCol + 1).getValue() : "";
  if (!contractNo) throw new Error("선택한 행에 계약번호가 없습니다. 계약자 데이터 행을 선택해주세요.");
  return { sheet, row, header, contractNo };
}

function setCellByLabel_(sheet, row, header, label, value) {
  const col = header.indexOf(label);
  if (col >= 0) sheet.getRange(row, col + 1).setValue(value);
}

function todayStr_() {
  return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyy-MM-dd");
}

/** new Date().toISOString() 은 항상 UTC("Z") 문자열이라 시트에 "...13:27:01.351Z" 처럼
 *  한국시간이 아닌 걸로 보여서 읍기 불편하다. 항상 한국시간(KST) "yyyy-MM-dd HH:mm:ss" 로 통일한다. */
function formatKstDateTime_(dateOrIsoString) {
  const d = dateOrIsoString instanceof Date ? dateOrIsoString : new Date(dateOrIsoString || Date.now());
  return Utilities.formatDate(d, "Asia/Seoul", "yyyy-MM-dd HH:mm:ss");
}

/** ① 재계약 처리 — 새 종료일을 입력받아 계약을 연장하고, 알림/선택 기록을 초기화해 다음 주기에도 알림이 다시 나가게 한다. */
function menuProcessRenewal_() {
  const ui = SpreadsheetApp.getUi();
  try {
    const { sheet, row, header, contractNo } = getSelectedRow_();
    const curEnd = sheet.getRange(row, header.indexOf("희망종료일") + 1).getValue();

    const resp = ui.prompt(
      "재계약 처리 — " + contractNo,
      "새 계약 종료일을 입력하세요 (형식: YYYY-MM-DD)\n현재 종료일: " + curEnd,
      ui.ButtonSet.OK_CANCEL,
    );
    if (resp.getSelectedButton() !== ui.Button.OK) return;
    const newEnd = resp.getResponseText().trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(newEnd)) {
      ui.alert("날짜 형식이 올바르지 않습니다. 예: 2027-06-30");
      return;
    }

    setCellByLabel_(sheet, row, header, "희망종료일", newEnd);
    setCellByLabel_(sheet, row, header, "상태", "계약서 발송완료");
    setCellByLabel_(sheet, row, header, "10일전알림", "");
    setCellByLabel_(sheet, row, header, "3일전알림", "");
    setCellByLabel_(sheet, row, header, "갱신선택", "");
    setCellByLabel_(sheet, row, header, "선택일시", "");

    ui.alert(
      "재계약 처리 완료: " + contractNo + "\n새 종료일 → " + newEnd +
      "\n\n알림 발송 기록을 초기화했습니다. 새 종료일 기준 10일전/3일전에 재계약·만료확인 알림이 다시 발송됩니다.",
    );
  } catch (err) {
    ui.alert("오류: " + err.message);
  }
}

/** ② 사업자등록 이전/폐업 증빙 확인 — 제10조 기준 지연일수·지연손해금·초과 지연이자를 자동 계산해 기록한다. */
function menuConfirmProof_() {
  const ui = SpreadsheetApp.getUi();
  try {
    const { sheet, row, header, contractNo } = getSelectedRow_();
    const endDateStr = sheet.getRange(row, header.indexOf("희망종료일") + 1).getValue();
    const endDate = parseDate_(endDateStr);
    if (!endDate) {
      ui.alert("희망종료일 값을 읽을 수 없습니다. 날짜가 YYYY-MM-DD 형식으로 들어있는지 확인해주세요.");
      return;
    }

    const resp = ui.prompt(
      "사업자등록 이전/폐업 증빙 확인 — " + contractNo,
      "증빙 제출(확인) 일자를 입력하세요 (YYYY-MM-DD, 비우면 오늘 " + todayStr_() + ")\n계약 종료일: " + endDateStr,
      ui.ButtonSet.OK_CANCEL,
    );
    if (resp.getSelectedButton() !== ui.Button.OK) return;
    let submittedStr = resp.getResponseText().trim() || todayStr_();
    const submittedDate = parseDate_(submittedStr);
    if (!submittedDate) {
      ui.alert("날짜 형식이 올바르지 않습니다. 예: " + todayStr_());
      return;
    }

    // 제10조③: 종료일 다음날부터 제출일까지 전체 지연일수. 7일 이내면 지연손해금 없음.
    const totalDelay = Math.max(0, daysBetween_(endDate, submittedDate));
    let delayDays = 0, penalty = 0, interest = 0;
    if (totalDelay > 7) {
      delayDays = totalDelay;
      const raw = Math.round((50000 / 30) * delayDays);
      penalty = Math.min(50000, raw);
      interest = Math.max(0, raw - 50000);
    }

    setCellByLabel_(sheet, row, header, "사업자이전증빙제출일", submittedStr);
    setCellByLabel_(sheet, row, header, "지연일수", delayDays);
    setCellByLabel_(sheet, row, header, "지연손해금(차감액)", penalty);
    setCellByLabel_(sheet, row, header, "지연이자(초과청구액)", interest);
    setCellByLabel_(sheet, row, header, "상태", "사업자등록 이전증빙 확인완료");

    let msg = "증빙 확인 처리 완료: " + contractNo;
    if (delayDays === 0) {
      msg += "\n기한(7일) 내 제출 — 지연손해금 없음.";
    } else {
      msg += "\n지연일수 " + delayDays + "일 → 보증금에서 " + penalty.toLocaleString() + "원 차감";
      if (interest > 0) msg += "\n⚠️ 보증금 초과분 — 지연이자 " + interest.toLocaleString() + "원 별도 청구 필요";
    }
    ui.alert(msg);
  } catch (err) {
    ui.alert("오류: " + err.message);
  }
}

/** ③ 보증금 반환·계약종료 처리 — 지연손해금이 차감된 반환 예정액을 보여주고 반환일을 기록, 계약을 종료 상태로 닫는다. */
function menuReturnDeposit_() {
  const ui = SpreadsheetApp.getUi();
  try {
    const { sheet, row, header, contractNo } = getSelectedRow_();
    const penaltyCell = sheet.getRange(row, header.indexOf("지연손해금(차감액)") + 1).getValue();
    const penalty = Number(penaltyCell) || 0;
    const refundAmount = 50000 - penalty;
    const tenantName = sheet.getRange(row, header.indexOf("성명") + 1).getValue();
    const tenantBirth = sheet.getRange(row, header.indexOf("생년월일") + 1).getValue();
    const tenantEmail = sheet.getRange(row, header.indexOf("이메일") + 1).getValue();

    const resp = ui.prompt(
      "보증금 반환·계약종료 처리 — " + contractNo,
      "반환 예정액: " + refundAmount.toLocaleString() + "원 (보증금 50,000원 − 차감 " + penalty.toLocaleString() + "원)\n" +
      "반환 처리일을 입력하세요 (YYYY-MM-DD, 비우면 오늘 " + todayStr_() + ")",
      ui.ButtonSet.OK_CANCEL,
    );
    if (resp.getSelectedButton() !== ui.Button.OK) return;
    const returnedStr = resp.getResponseText().trim() || todayStr_();

    setCellByLabel_(sheet, row, header, "보증금반환일", returnedStr);
    setCellByLabel_(sheet, row, header, "계약종료처리일", returnedStr);
    setCellByLabel_(sheet, row, header, "상태", "계약종료(완료)");

    const reason = "계약기간 만료 및 퇴실 처리 완료";
    const cancelUrl = generateCancellationNoticePdf_({
      contractNo, tenantName, tenantBirth, endDate: returnedStr, reason, refundAmount,
    });
    const withdrawUrl = generateWithdrawalNoticePdf_({
      contractNo, tenantName, tenantBirth, endDate: returnedStr, reason,
    });
    setCellByLabel_(sheet, row, header, "계약취소통지서", cancelUrl);
    setCellByLabel_(sheet, row, header, "세무서철회통지서", withdrawUrl);

    if (tenantEmail) {
      MailApp.sendEmail({
        to: tenantEmail,
        subject: "[OASIS] 계약종료 및 보증금 반환 완료 안내 (" + contractNo + ")",
        htmlBody:
          "<p>" + tenantName + "님, 이용보증금 반환이 완료되어 계약이 종료 처리되었습니다.</p>" +
          "<p>반환액: " + refundAmount.toLocaleString() + "원</p>" +
          "<p>첨부된 계약취소(종료)통지서와 사업장 사용동의 철회 통지서(세무서 제출용 참고)를 확인해주세요. " +
          "본 계약서는 즉시 무효가 되며 재사용 시 민형사상 책임이 발생할 수 있습니다.</p>" +
          "<p>이용해주셔서 감사합니다. 문의: 카카오톡 채널 또는 010-2356-8836</p>",
        attachments: [
          DriveAppFileFromUrl_(cancelUrl).getAs("application/pdf"),
          DriveAppFileFromUrl_(withdrawUrl).getAs("application/pdf"),
        ],
      });
    }

    ui.alert(
      "계약종료 처리 완료: " + contractNo + "\n보증금 반환액 " + refundAmount.toLocaleString() + "원, 처리일 " + returnedStr +
      "\n\n계약취소통지서·세무서철회통지서 생성 및 임차인 발송 완료.",
    );
  } catch (err) {
    ui.alert("오류: " + err.message);
  }
}

/** ⑤ 사업자등록 반려환불 처리 — 반려통지서(링크)를 확인한 뒤, 전액 환불 처리일을 기록하고 계약을 해지 상태로 닫는다.
 *  제20조②(외국인 체류자격 등 임차인 귀책) 해당 여부는 반려통지서 내용을 보고 담당자가 직접 판단해야 한다. */
function menuProcessRejectionRefund_() {
  const ui = SpreadsheetApp.getUi();
  try {
    const { sheet, row, header, contractNo } = getSelectedRow_();
    const totalPaid = Number(sheet.getRange(row, header.indexOf("입금신고액") + 1).getValue()) || 0;
    const noticeUrl = sheet.getRange(row, header.indexOf("반려통지서") + 1).getValue();
    const reasonNote = sheet.getRange(row, header.indexOf("반려사유메모") + 1).getValue();
    const tenantName = sheet.getRange(row, header.indexOf("성명") + 1).getValue();
    const tenantBirth = sheet.getRange(row, header.indexOf("생년월일") + 1).getValue();
    const tenantEmail = sheet.getRange(row, header.indexOf("이메일") + 1).getValue();

    const resp = ui.prompt(
      "사업자등록 반려환불 처리 — " + contractNo,
      "환불 예정액(전액): " + totalPaid.toLocaleString() + "원\n" +
      "반려통지서: " + (noticeUrl || "(없음)") + "\n" +
      "반려사유 메모: " + (reasonNote || "(없음)") + "\n\n" +
      "반려통지서를 확인했고 환불 처리하시려면 환불일을 입력하세요 (YYYY-MM-DD, 비우면 오늘 " + todayStr_() + ")",
      ui.ButtonSet.OK_CANCEL,
    );
    if (resp.getSelectedButton() !== ui.Button.OK) return;
    const refundedStr = resp.getResponseText().trim() || todayStr_();
    const reason = "사업자등록 반려로 인한 전액 환불" + (reasonNote ? " (" + reasonNote + ")" : "");

    setCellByLabel_(sheet, row, header, "반려환불일", refundedStr);
    setCellByLabel_(sheet, row, header, "상태", "계약해지(반려환불완료)");

    const cancelUrl = generateCancellationNoticePdf_({
      contractNo, tenantName, tenantBirth, endDate: refundedStr, reason, refundAmount: totalPaid,
    });
    const withdrawUrl = generateWithdrawalNoticePdf_({
      contractNo, tenantName, tenantBirth, endDate: refundedStr, reason,
    });
    setCellByLabel_(sheet, row, header, "계약취소통지서", cancelUrl);
    setCellByLabel_(sheet, row, header, "세무서철회통지서", withdrawUrl);

    if (tenantEmail) {
      MailApp.sendEmail({
        to: tenantEmail,
        subject: "[OASIS] 계약 취소 및 환불 완료 안내 (" + contractNo + ")",
        htmlBody:
          "<p>" + tenantName + "님, 사업자등록 반려로 인한 환불이 처리되어 계약이 취소되었습니다.</p>" +
          "<p>환불액: " + totalPaid.toLocaleString() + "원</p>" +
          "<p>첨부된 계약취소통지서와 사업장 사용동의 철회 통지서(세무서 제출용 참고)를 확인해주세요. " +
          "본 계약서는 즉시 무효가 되며 재사용 시 민형사상 책임이 발생할 수 있습니다.</p>" +
          "<p>문의: 카카오톡 채널 또는 010-2356-8836</p>",
        attachments: [
          DriveAppFileFromUrl_(cancelUrl).getAs("application/pdf"),
          DriveAppFileFromUrl_(withdrawUrl).getAs("application/pdf"),
        ],
      });
    }

    ui.alert(
      "반려환불 처리 완료: " + contractNo + "\n환불액 " + totalPaid.toLocaleString() + "원, 처리일 " + refundedStr +
      "\n\n계약취소통지서·세무서철회통지서 생성 및 임차인 발송 완료.\n세무서철회통지서는 담당자가 직접 관할 세무서에 제출해주세요.",
    );
  } catch (err) {
    ui.alert("오류: " + err.message);
  }
}

/** Drive 공유 링크(getUrl() 로 만든 /file/d/<id>/view 형태)에서 파일 객체를 다시 얻는다. */
function DriveAppFileFromUrl_(url) {
  const m = /\/file\/d\/([^/]+)/.exec(url || "");
  if (!m) throw new Error("잘못된 Drive 링크입니다: " + url);
  return DriveApp.getFileById(m[1]);
}

function doPost(e) {
  const sheet = getMainSheet_();
  // V8 런타임은 e.postData.contents 를 이미 올바른 UTF-8 문자열로 준다.
  const data = JSON.parse(e.postData.contents);
  ensureHeader_(sheet);

  if (data.action === "requestRevision") {
    const result = requestRevision_(sheet, data);
    return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
  }
  if (data.action === "getContractStatus") {
    const result = getContractStatus_(data);
    return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
  }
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
  if (data.action === "confirmRenewal") {
    const result = confirmRenewal_(sheet, data);
    return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
  }
  if (data.action === "submitMoveoutProof") {
    const result = submitMoveoutProof_(sheet, data);
    return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
  }
  if (data.action === "returnDeposit") {
    const result = returnDeposit_(sheet, data);
    return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
  }
  if (data.action === "findContractForMoveout") {
    const result = findContractForMoveout_(sheet, data);
    return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
  }
  if (data.action === "submitRejectionRefund") {
    const result = submitRejectionRefund_(sheet, data);
    return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
  }
  if (data.action === "validateCoupon") {
    const result = validateCoupon_(data);
    return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
  }
  if (data.action === "useCoupon") {
    const result = useCoupon_(data);
    return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
  }
  if (data.action === "kakaoSaveToken") {
    const result = saveKakaoToken_(data);
    return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
  }
  if (data.action === "kakaoGetTokens") {
    const result = listKakaoTokens_();
    return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
  }
  if (data.action === "createShortLink") {
    const result = createShortLink_(data);
    return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
  }
  if (data.action === "resolveShortLink") {
    const result = resolveShortLink_(data);
    return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
  }

  const idPhotoUrl = saveImageFile_(data.idPhotoDataUrl, `${data.contractNo}_신분증`);
  const signatureUrl = saveImageFile_(data.signatureDataUrl, `${data.contractNo}_서명`);

  // 주의: 반드시 "라벨로 실제 컬럼 위치를 찾아서" 쓴다. 이 시트의 실제 헤더 순서가
  // 과거 수동 편집(레거시 컬럼 등)으로 COLUMNS 배열 순서와 달라져 있어서,
  // 예전의 위치 기반 appendRow(COLUMNS.map(...))는 값이 전혀 다른 칸에 들어가는
  // 심각한 버그가 있었다(예: 이메일 값이 "희망호실" 칸에 저장됨). 재발 방지를 위해
  // 앞으로는 항상 header.indexOf(라벨)로 실제 칸을 찾아서 쓴다.
  const header = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  const rowValues = new Array(header.length).fill("");
  COLUMNS.forEach((c) => {
    const col = header.indexOf(c.label);
    if (col === -1) return; // ensureHeader_ 가 먼저 실행되므로 이론상 없음 — 안전장치
    let value;
    if (c.key === "receivedAt") value = formatKstDateTime_(data.receivedAt);
    else if (c.key === "idPhotoUrl") value = idPhotoUrl;
    else if (c.key === "signatureUrl") value = signatureUrl;
    else value = data[c.key] !== undefined ? data[c.key] : "";
    rowValues[col] = value;
  });
  sheet.getRange(sheet.getLastRow() + 1, 1, 1, header.length).setValues([rowValues]);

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

/**
 * 1회용 정리 함수 — 과거 위치기반 저장 버그로 생긴 미사용/레거시 컬럼을 삭제한다
 * (예: "희망호실" — COLUMNS에 없는 더미 컬럼, 라벨이 비어있는 빈 칸들).
 * 모든 읽기/쓰기가 라벨 기반이라 삭제해도 안전하며, 다시 실행해도 안전하다(이미 없으면 아무 일도 안 함).
 * 편집기 상단 드롭다운에서 이 함수(_cleanupLegacyColumns)를 선택하고 ▶ 실행.
 */
function _cleanupLegacyColumns() {
  const sheet = getMainSheet_();
  const header = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  const knownLabels = COLUMNS.map((c) => c.label);
  const removed = [];
  for (let col = header.length; col >= 1; col--) {
    const label = header[col - 1];
    if (knownLabels.indexOf(label) === -1) {
      removed.push(label || "(빈 헤더)");
      sheet.deleteColumn(col);
    }
  }
  Logger.log("삭제된 컬럼: " + removed.join(", "));
}

/**
 * 1회용 설정 함수 — 상태에 따라 행 전체를 색으로 구분되게 조건부 서식을 건다.
 * 편집기 상단 드롭다운에서 이 함수(_setupConditionalFormatting)를 선택하고 ▶ 실행.
 * 컬럼을 나중에 추가/삭제/재배치하면 라벨 위치가 바뀌므로, 그런 경우 다시 실행해야 규칙이 맞는다.
 *
 * 색 규칙:
 *  - 회색(흐리게): 계약종료(완료) · 계약해지(반려환불완료) — 다 끝나서 더 안 봐도 되는 건
 *  - 빨강(굵게): 담당자 처리가 밀려있는 것 — 재계약요청/반려환불요청 대기중, 퇴실확인했는데 증빙 안 들어옴,
 *               증빙 확인됐는데 보증금 아직 안 돌려줌
 *  - 주황: 종료일이 10일 이내로 임박했는데 아직 재계약/만료 선택을 안 한 활성 계약
 */
function _setupConditionalFormatting() {
  const sheet = getMainSheet_();
  ensureHeader_(sheet);
  const header = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  const colOf = (label) => colLetter_(header.indexOf(label));

  const statusCol = colOf("상태");
  const endDateCol = colOf("희망종료일");
  const proofCol = colOf("사업자이전증빙제출일");
  const depositReturnedCol = colOf("보증금반환일");

  const numRows = Math.max(sheet.getMaxRows() - 1, 999);
  const range = sheet.getRange(2, 1, numRows, header.length);

  const rules = [
    SpreadsheetApp.newConditionalFormatRule()
      .setRanges([range])
      .whenFormulaSatisfied(
        `=OR($${statusCol}2="계약종료(완료)",$${statusCol}2="계약해지(반려환불완료)")`,
      )
      .setBackground("#F0F0F0")
      .setFontColor("#9E9E9E")
      .build(),

    SpreadsheetApp.newConditionalFormatRule()
      .setRanges([range])
      .whenFormulaSatisfied(
        `=OR(` +
          `$${statusCol}2="재계약 요청(담당자 확인 필요)",` +
          `$${statusCol}2="사업자등록반려 환불요청(담당자 확인 필요)",` +
          `AND($${statusCol}2="계약만료 확인(퇴실 절차 진행)",$${proofCol}2=""),` +
          `AND($${statusCol}2="사업자등록 이전증빙 확인완료",$${depositReturnedCol}2="")` +
        `)`,
      )
      .setBackground("#FFCDD2")
      .setFontColor("#B71C1C")
      .setBold(true)
      .build(),

    SpreadsheetApp.newConditionalFormatRule()
      .setRanges([range])
      .whenFormulaSatisfied(
        `=AND($${statusCol}2="계약서 발송완료",$${endDateCol}2<>"",($${endDateCol}2-TODAY())<=10,($${endDateCol}2-TODAY())>=0)`,
      )
      .setBackground("#FFE0B2")
      .setFontColor("#E65100")
      .build(),
  ];

  sheet.setConditionalFormatRules(rules);
  SpreadsheetApp.getUi().alert(
    "조건부 서식 설정 완료\n회색: 종료/완료된 계약\n빨강: 담당자 처리 지연\n주황: 종료 10일 이내 임박(미선택)",
  );
}
