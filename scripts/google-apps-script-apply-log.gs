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
 * 5. 배포 후 나오는 웹 앱 URL을 복사해 Vercel 환경변수 GAS_WEBHOOK_URL 에 넣는다.
 * 6. 이 스크립트를 수정해서 다시 배포할 때는 "배포 관리 > 수정(연필) > 버전: 새 버전" 으로 올려야
 *    URL이 바뀌지 않는다(새 배포를 만들면 URL이 바뀌어 환경변수도 다시 바꿔야 한다).
 *
 * 주의: 서버(Next.js)에서 보내는 JSON은 일부러 영문 키만 쓴다(contractNo, name, phone ...).
 * 한글을 JSON 키로 쓰면 복사/붙여넣기 과정에서 유니코드 정규화(NFC/NFD)가 달라져
 * 겉보기엔 같은 글자인데 문자열 비교가 계속 실패하는 문제가 실제로 발생했다.
 * 시트에 보이는 한글 컬럼명은 COLUMNS 의 label 에서만 쓰고, 데이터 조회는 전부 영문 key 로 한다.
 */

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
  { key: "roomNo", label: "배정호실" }, // 담당자가 배정 후 시트에서 직접 입력
  { key: "startDate", label: "희망시작일" },
  { key: "endDate", label: "희망종료일" },
  { key: "rent", label: "희망월세" },
  { key: "bank", label: "환급은행" },
  { key: "accountNo", label: "환급계좌번호" },
  { key: "depositor", label: "예금주" },
  { key: "totalPaid", label: "입금신고액" }, // 고객이 신고한 금액(부가세+보증금 포함) — 실제 입금 여부는 입금확인 칸에서 대조
  { key: "nameMatch", label: "예금주일치" },
  { key: "smsVerified", label: "SMS본인확인" },
  { key: "status", label: "상태" },
  { key: "depositConfirmed", label: "입금확인" }, // 직원이 실제 입금 확인 후 시트에서 직접 체크/기록하는 칸. API로는 채우지 않는다.
];

function doPost(e) {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getActiveSheet();
  // V8 런타임은 e.postData.contents 를 이미 올바른 UTF-8 문자열로 준다.
  // (Latin-1 바이트 복원은 구버전 Rhino 런타임용 땜질이라 여기서는 오히려 멀쩡한 한글을 깨뜨렸다.)
  const data = JSON.parse(e.postData.contents);

  if (sheet.getLastRow() === 0) {
    sheet.appendRow(COLUMNS.map((c) => c.label));
    sheet.setFrozenRows(1);
  }

  const row = COLUMNS.map((c) => {
    if (c.key === "receivedAt") return data.receivedAt || new Date().toISOString();
    return data[c.key] !== undefined ? data[c.key] : "";
  });
  sheet.appendRow(row);

  return ContentService.createTextOutput(JSON.stringify({ ok: true }))
    .setMimeType(ContentService.MimeType.JSON);
}

/** 웹 브라우저로 URL을 직접 열어 배포가 살아있는지 확인할 때 쓰는 테스트 엔드포인트. */
function doGet() {
  return ContentService.createTextOutput("OASIS apply-log webhook is alive.");
}
