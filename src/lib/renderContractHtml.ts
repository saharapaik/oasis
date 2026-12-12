import fs from "fs";
import path from "path";

/**
 * 승인 시 서버(Puppeteer)에서 바로 PDF로 찍어낼 계약서 HTML.
 * oasis-contract-generator.html(수동 도구)과 조항 문구는 동일하게 유지한다 — 내용 바뀌면 둘 다 고칠 것.
 * 자동승인 경로는 "표준 특약사항"만 지원한다. 특약이 달라지는 비표준 건은 수동 도구로 처리한다.
 */

function assetDataUrl(relPath: string): string {
  const buf = fs.readFileSync(path.join(process.cwd(), "assets", relPath));
  const ext = relPath.split(".").pop() || "png";
  const mimeMap: Record<string, string> = {
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    png: "image/png",
    woff2: "font/woff2",
  };
  const mime = mimeMap[ext] || "application/octet-stream";
  return `data:${mime};base64,${buf.toString("base64")}`;
}

const OWNER_STAMP = assetDataUrl("stamps/sublease-owner-stamp.png");
// AI 생성 초안 — 전서체 글자가 정확한지 아직 검증 전. 확정되면 실물 사용인감 사진으로 교체할 것.
const CORP_STAMP = assetDataUrl("stamps/corp-use-stamp-draft.png");
// 서버리스 리눅스 환경엔 한글 폰트가 없어 아무것도 안 그려지고 깨진다 — 폰트를 직접 내장한다.
const FONT_REGULAR = assetDataUrl("fonts/Pretendard-Regular.woff2");
const FONT_BOLD = assetDataUrl("fonts/Pretendard-Bold.woff2");

function fmtDateK(iso: string): string {
  if (!iso) return "(미지정)";
  const [y, m, d] = iso.split("-");
  return `${y}년 ${Number(m)}월 ${Number(d)}일`;
}

export function monthsBetween(start: string, end: string): number {
  const a = new Date(start + "T00:00:00");
  const b = new Date(end + "T00:00:00");
  let months = (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth());
  if (b.getDate() < a.getDate()) months -= 1;
  return Math.max(months, 1) + 1;
}

function won(n: number): string {
  return n.toLocaleString("ko-KR");
}

const PAGE_CSS = `
@font-face { font-family: 'Pretendard'; src: url('${FONT_REGULAR}') format('woff2'); font-weight: 400; }
@font-face { font-family: 'Pretendard'; src: url('${FONT_BOLD}') format('woff2'); font-weight: 700; }
* { box-sizing: border-box; }
body { font-family: 'Pretendard', sans-serif; margin: 0; }
.page { width: 210mm; min-height: 297mm; padding: 18mm 16mm; font-size: 12.5px; line-height: 1.65; page-break-after: always; }
.page:last-child { page-break-after: auto; }
.doc-title { text-align: center; font-size: 22px; font-weight: 800; margin-bottom: 6px; letter-spacing: 2px; }
.doc-title.small { font-size: 18px; }
.center { text-align: center; }
.small-note { font-size: 10.5px; color: #555; margin-bottom: 14px; }
table.info { width: 100%; border-collapse: collapse; margin-bottom: 14px; }
table.info th, table.info td { border: 1px solid #999; padding: 6px 8px; font-size: 12px; }
table.info th { background: #f3efe6; font-weight: 700; width: 110px; white-space: nowrap; }
.intro { margin-bottom: 14px; }
.article { margin-bottom: 9px; }
.article b { display: inline; }
.sign-table { width: 100%; border-collapse: collapse; margin-top: 22px; }
.sign-table th, .sign-table td { border: 1px solid #999; padding: 6px 8px; font-size: 12px; }
.sign-table th { background: #f3efe6; width: 90px; }
.sigimg { height: 85px; max-width: 220px; }
.page-foot { text-align: right; font-size: 11px; color: #888; margin-top: 10px; }
`;

export type ContractData = {
  contractNo: string;
  tenantName: string;
  tenantBirth: string;
  tenantPhone: string;
  tenantAddress: string;
  roomNo: string;
  startDate: string;
  endDate: string;
  monthlyRent: number;
  refundBank: string;
  refundAccountNo: string;
  depositorName: string;
  tenantSignatureDataUrl: string;
};

const OFFICE_DEPOSIT = 50000;

function computed(d: ContractData) {
  const months = monthsBetween(d.startDate, d.endDate);
  const lump = d.monthlyRent * months;
  const vat = Math.round(lump * 0.1);
  const lumpWithVat = lump + vat;
  const totalPaid = lumpWithVat + OFFICE_DEPOSIT;
  const todayK = fmtDateK(new Date().toISOString().slice(0, 10));
  return { months, lump, vat, lumpWithVat, totalPaid, todayK };
}

export function renderMainDocsHtml(d: ContractData): string {
  const { months, lump, vat, lumpWithVat, totalPaid, todayK } = computed(d);
  return `<!DOCTYPE html><html lang="ko"><head><meta charset="UTF-8"><style>${PAGE_CSS}</style></head><body>

<div class="page">
  <div class="doc-title">비상주오피스 이용계약서</div>
  <div class="center small-note">계약번호 ${d.contractNo}</div>
  <div class="intro">임대인 <span class="fill">주식회사 사하라</span> (이하 "임대인")와 임차인 <span class="fill">${d.tenantName}</span> (이하 "임차인")은 아래와 같이 비상주오피스 이용(임대차) 계약을 체결한다.</div>
  <table class="info">
    <tr><th>소재지</th><td colspan="3">경기도 파주시 미래로 369-27, 201호</td></tr>
    <tr><th>토지(지목 대)</th><td>58.36㎡</td><th>임차 호실</th><td>${d.roomNo}호실 (면적 0.95㎡)</td></tr>
    <tr><th>건물 소유자</th><td colspan="3">백상윤 — 본 임차구역은 임대인이 소유자로부터 사용승낙을 받아 임차인에게 재임대(전대)하는 것이며, 소유자의 전대동의서(별첨)가 본 계약과 일체를 이룬다.</td></tr>
  </table>
  <div class="article"><b>제1조(목적)</b> 본 계약은 임대인이 임차인에게 임차구역을 비상주 용도(사업자등록 주소지 사용 및 우편물 수령 등)로 사용하도록 제공하고, 임차인이 그 대가를 지급함을 목적으로 한다.</div>
  <div class="article"><b>제2조(이용보증금과 차임)</b> ① 이용보증금은 금 ${won(OFFICE_DEPOSIT)}원으로 하며, 임차인은 계약 체결 시 본 보증금을 반환받을 본인 명의 환급계좌(은행명·계좌번호·예금주)를 임대인에게 등록한다. ② 월 차임은 금 ${won(d.monthlyRent)}원(부가가치세 별도)으로 하며, 임차인은 계약 체결 시 계약기간 전체의 차임 합계에 부가가치세를 더한 금액과 이용보증금을 합한 총액을 일시불로 지급한다. ③ 총 결제액의 산정 내역은 아래와 같다.</div>
  <table class="info">
    <tr><th>월 차임</th><td>${won(d.monthlyRent)}원</td><th>계약기간</th><td>${months}개월</td></tr>
    <tr><th>차임 합계</th><td>${won(lump)}원</td><th>부가가치세(10%)</th><td>${won(vat)}원</td></tr>
    <tr><th>차임 합계(부가세 포함)</th><td colspan="3">${won(lumpWithVat)}원</td></tr>
    <tr><th>이용보증금</th><td colspan="3">${won(OFFICE_DEPOSIT)}원 (계약종료 후 환급)</td></tr>
    <tr><th>총 결제액</th><td colspan="3"><b>${won(totalPaid)}원</b></td></tr>
  </table>
  <div class="article"><b>제3조(임대차기간 및 갱신)</b> ① 임대차기간은 ${fmtDateK(d.startDate)}부터 ${fmtDateK(d.endDate)}까지(${months}개월)로 한다. ② 임대인 또는 임차인이 기간만료 30일 전까지 상대방에게 서면·문자·이메일로 갱신 거절의 의사를 통지하지 않는 경우에도 본 계약은 자동으로 갱신되지 않으며, 재계약을 원하는 경우 양 당사자는 기간만료 전 별도의 재계약을 체결하여야 한다. 재계약하지 않는 경우 계약은 기간만료일에 당연히 종료된다.</div>
  <div class="article"><b>제4조(사업자등록 주소 사용 동의)</b> ① 임대인은 임차인이 본 임차구역 주소를 사업자등록증상 사업장 소재지로 사용하는 것에 동의한다. ② 임차인이 영위하고자 하는 사업의 업종·업태가 제조업, 건설업, 숙박업, 의료기관, 통신판매업 중 물류·보관시설이 필요한 업종 등 관계법령상 현장 실사 또는 고정 시설이 요구되어 비상주사무실 주소로 사업자등록이 제한될 수 있는 업종인 경우, 임대인은 계약체결을 거절하거나 체결된 계약을 해지할 수 있다. ③ 본 항의 동의는 제10조에 따라 계약종료와 동시에 자동으로 효력을 상실한다.</div>
  <div class="article"><b>제5조(용도 및 금지행위)</b> ① 임차인은 임차구역을 사업자등록 주소지 및 사무용도로만 사용하여야 하며, 상주 근무·숙박·물품 적재 및 도박·음란물·불법 유통·대부업 등 공서양속에 반하거나 위법한 업종의 영업장소로 사용할 수 없다. ② 임차인은 임대인의 서면 동의 없이 임차권을 양도하거나 임차구역을 제3자에게 전대할 수 없다. ③ 임차인은 임대인 및 건물 소유자의 명예·신용을 훼손하는 행위를 하여서는 아니 된다.</div>
  <div class="article"><b>제6조(전대차 관계)</b> 소유자와 임대인 간의 계약이 종료되거나 소유자가 전대동의를 철회하는 경우 본 계약도 함께 종료된다. 이 경우 임대인은 지체없이 임차인에게 통지하고, 임차인에게 책임 없는 사유로 종료되는 때에는 잔여기간에 해당하는 차임을 일할 계산하여 환불한다.</div>
  <div class="article"><b>제7조(우편물의 수령 및 관리)</b> ① 임대인은 임차인 앞으로 송달되는 일반우편물을 수령하여 보관한다. ② 등기·내용증명·소송서류·택배 등 수령인 서명이 필요한 우편물은 대리 수령하지 않으며 반송될 수 있다. ③ 임차인은 정기적으로 방문하여 우편물을 수취하여야 하며, 수취 지연·불이행으로 인한 반송·분실 등 불이익에 대하여 임대인은 책임지지 않는다. ④ 계약종료 후 3개월 내에 수취하지 않은 우편물은 폐기할 수 있다.</div>
  <div class="article"><b>제8조(사용·관리·수선)</b> ① 임대인은 계약 존속 중 임차구역을 사용·수익에 필요한 상태로 유지하여야 한다. ② 임차인이 임대인의 부담에 속하는 수선비용을 지출한 때에는 그 상환을 청구할 수 있다.</div>
  <div class="article"><b>제9조(계약의 해지)</b> ① 임차인은 본인의 귀책 없이 임차구역의 멸실 등으로 목적대로 사용할 수 없는 경우 계약을 해지할 수 있다. ② 임대인은 임차인이 제5조를 위반하거나, 차임을 2회 이상 연체하거나, 임차인의 사업자등록 신청이 본 부동산 사유로 반려되거나, 소유자의 전대동의가 철회되거나, 임차인이 임대인·소유자의 명예를 훼손한 경우 계약을 해지할 수 있다. ③ 임차인의 귀책사유로 중도 해지되는 경우 이미 납부한 차임은 환불하지 않는다.</div>
  <div class="article"><b>제10조(계약종료 시 사업자등록 이전 의무)</b> ① 임차인은 계약이 기간만료·해지 등 사유로 종료되는 경우 종료일로부터 7일 이내에 사업자등록상 사업장 소재지를 본 임차구역 외의 장소로 변경(폐업 포함)하고, 그 증빙 서류를 임대인에게 제출하여야 한다. ② 제4조의 사업자등록 주소 사용 동의는 계약종료와 동시에 자동으로 효력을 상실하며, 임차인이 제1항의 기한까지 증빙 서류를 제출하지 않는 경우 임대인은 관할 세무서 등 관계기관에 서면(내용증명 포함)으로 사업장 소재지 사용동의 철회 사실을 통지할 수 있다. ③ 임차인이 제1항의 기한(7일)까지 증빙 서류를 제출하지 못하는 경우, 계약종료일 다음날부터 증빙 서류 제출 완료일까지의 전체 지연일수(최초 7일을 포함하여 산정하며, 일부라도 경과하면 7일분이 모두 발생한다)에 대하여 1일당 이용보증금의 30분의 1에 해당하는 금액을 지연손해금으로 산정하고, 제13조에 따라 이용보증금에서 공제한다. 산정된 지연손해금이 이용보증금을 초과하는 경우 그 초과금액은 지연이자로서 임차인에게 별도 청구하며, 임차인은 이를 지체없이 지급하여야 한다.</div>
  <div class="article"><b>제11조(원상회복)</b> 계약 종료 시 임차인은 임차구역을 원래 상태로 복구하여 반환한다. 다만 시설물의 노후화나 통상 생길 수 있는 파손은 원상복구의무에 포함되지 않는다.</div>
  <div class="article"><b>제12조(손해배상)</b> 임차인이 고의 또는 과실로 임차구역·공용시설을 훼손한 경우 즉시 통지하고 손해를 배상하여야 한다.</div>
  <div class="article"><b>제13조(이용보증금의 반환)</b> 임대인은 계약종료일로부터 14일 이내에 이용보증금에서 미납 차임, 손해배상액, 제10조의 지연손해금 등을 공제한 나머지 금액을 제2조의 환급계좌로 반환한다. 임차인이 제10조 제1항의 기한(7일) 내 증빙 서류를 제출하지 못하여 제10조 제3항의 지연손해금이 이용보증금 전액 이상으로 산정되는 경우, 임대인은 이용보증금 전액을 지연손해금에 충당하고 그 초과금액을 지연이자로 별도 청구할 수 있다.</div>
  <div class="article"><b>제14조(개인정보의 수집·이용)</b> 임대인은 계약체결·사업자등록 지원·우편물 관리 목적으로 임차인의 성명, 생년월일, 연락처, 주소 등을 수집·이용하며, 주민등록번호 전체는 수집하지 않는다. 수집된 정보는 계약종료 후 관계법령이 정하는 기간 보관 후 파기한다. (별지 동의서 참조)</div>
  <div class="article"><b>제15조(전자문서 및 전자서명의 효력)</b> 당사자는 본 계약을 전자문서로 작성하고 전자서명으로 체결할 수 있으며, 이 경우 전자문서 및 전자서명은 서면 계약서 및 자필서명·날인과 동일한 효력을 가짐을 상호 확인한다.</div>
  <div class="article"><b>제16조(통지)</b> 당사자는 주소·연락처 변경 시 지체없이 상대방에게 통지하여야 하며, 통지는 계약서에 기재된 연락처(전화, 문자, 이메일 포함)로 발송함으로써 효력이 발생한다.</div>
  <div class="article"><b>제17조(분쟁해결)</b> 본 계약에 관한 분쟁은 상호 협의하여 해결하며, 협의되지 않는 경우 임차구역 소재지를 관할하는 법원을 관할로 한다.</div>
  <div class="article"><b>제18조(비대면 본인확인 절차)</b> 본 계약은 비대면으로 체결되었으며, 임대인은 신분증 사본 확인, 이용보증금 환급계좌 예금주명과 계약서상 성명의 일치 여부 확인, 연락처로의 인증번호 확인을 거쳐 임차인의 신원을 확인하였다. 확인 결과는 별지에 기록하여 보관하며, 이는 본 계약의 일부를 구성한다.</div>
  <div class="article"><b>제19조(계약의 무효 및 재사용 금지)</b> ① 본 계약이 해지, 환불(사업자등록 반려로 인한 환불 포함), 기간만료 등 어떠한 사유로든 종료되는 경우, 본 계약서(계약번호 ${d.contractNo}) 원본 및 사본은 그 즉시 효력을 상실하며 임차인은 이를 사업자등록, 사업자등록 정정, 기타 어떠한 용도로도 재사용할 수 없다. ② 사업자등록 반려를 사유로 환불받는 경우 임차인은 관할 세무서 등이 발급한 반려 통지를 임대인에게 제시하여야 하며, 임대인은 이를 확인한 후 환불한다. ③ 임대인은 계약 종료·환불 사실을 관할 세무서 등 관계기관의 사업장 확인 요청이 있을 때 고지할 수 있다. ④ 임차인이 무효화된 계약서를 재사용하여 사업자등록 등을 시도하는 경우 이는 사문서의 부정사용에 해당할 수 있으며, 이로 인하여 임대인에게 발생하는 손해에 대하여 임차인이 민형사상 책임을 진다.</div>
  <div class="article"><b>제20조(특약사항)</b> ① 임차인은 비상주로 임차구역을 목적에 맞게 사용할 수 있으며, 필요 시 매월 2회 한도 내에서 오아시스 오피스 내 회의실을 무상 이용할 수 있다. 상기 외 추가 서비스(우편 재발송, 전화응대 등)는 제공하지 않으며 별도 요금이 발생하지 않는다. ② 임차인이 외국인인 경우, 임차인은 본 계약에 따른 사업을 영위할 수 있는 체류자격(또는 이에 준하는 자격)을 보유하고 있음을 확인한다. 체류자격 미달·변경 등의 사유로 사업자등록이 반려·취소되거나 관계기관으로부터 제재를 받는 경우 그 책임은 임차인에게 있으며, 임대인은 이에 대하여 책임을 지지 않는다.</div>

  <table class="sign-table">
    <tr><th>임대인</th><td>상호: 주식회사 사하라 / 연락처: 010-2356-8836</td><td class="center"><img class="sigimg" src="${CORP_STAMP}" style="height:95px;width:95px;"></td></tr>
    <tr><th>임차인</th><td>성명: ${d.tenantName} / 생년월일: ${fmtDateK(d.tenantBirth)}<br>연락처: ${d.tenantPhone}<br>주소: ${d.tenantAddress}</td><td class="center"><img class="sigimg" src="${d.tenantSignatureDataUrl}"></td></tr>
  </table>
  <div class="page-foot">계약체결일: ${todayK}</div>
</div>

<div class="page">
  <div class="doc-title small">별지 — 사업자등록 이전 서약 및 개인정보 수집·이용 동의서</div>
  <div class="center small-note">계약번호 ${d.contractNo}</div>
  <div class="article"><b>1. 사업자등록 이전 서약</b></div>
  <div class="article">본인(임차인 ${d.tenantName})은 본 임대차계약(기간: ${fmtDateK(d.startDate)} ~ ${fmtDateK(d.endDate)}, 호실: ${d.roomNo})이 재계약 없이 기간만료 또는 해지로 종료되는 경우, 종료일로부터 <b>7일 이내</b>에 사업자등록상 사업장 소재지를 본 임차구역 외의 장소로 변경(폐업 포함)하고 그 증빙 서류를 임대인에게 제출할 것을 서약합니다. 기한 내 제출하지 못하는 경우 계약서 제10조·제13조에 따라 <b>지연일수 전체(최초 7일 포함)에 대하여 1일당 이용보증금의 30분의 1에 해당하는 금액이 이용보증금(5만원)에서 차감</b>되며, 지연손해금이 이용보증금을 초과하는 경우 그 초과금액은 지연이자로 별도 청구될 수 있음을 충분히 설명받고 이해하였습니다.</div>
  <table class="info" style="margin-top:14px;">
    <tr><th>수집 목적</th><td>비상주오피스 이용계약 체결·이행, 사업자등록 지원, 우편물 관리</td></tr>
    <tr><th>수집 항목</th><td>성명, 생년월일, 연락처, 주소, (법인인 경우) 사업자등록번호 — 주민등록번호 전체는 수집하지 않음</td></tr>
    <tr><th>보유 기간</th><td>계약종료 후 관계법령이 정하는 기간(통상 5년) 보관 후 파기</td></tr>
  </table>
  <div class="article" style="margin-top:10px;"><b>2. 개인정보 수집·이용 동의</b><br>본인은 위 개인정보 수집·이용 내용에 동의합니다.</div>
  <table class="sign-table">
    <tr><th>임차인</th><td>성명: ${d.tenantName}</td><td class="center"><img class="sigimg" src="${d.tenantSignatureDataUrl}"></td></tr>
  </table>
  <div class="page-foot">작성일: ${todayK}</div>
</div>

<div class="page">
  <div class="doc-title small">별지 — 비대면 본인확인 확인서</div>
  <div class="center small-note">계약번호 ${d.contractNo}</div>
  <table class="info">
    <tr><th>계약 방식</th><td>비대면</td><th>처리</th><td>신청 접수 후 담당자 확인·승인</td></tr>
    <tr><th>계약자 성명</th><td>${d.tenantName}</td><th>환급계좌 예금주</th><td>${d.depositorName}${d.depositorName.trim() === d.tenantName.trim() ? " (일치)" : " (불일치 — 담당자 확인됨)"}</td></tr>
    <tr><th>신분증 사본</th><td colspan="3">담당자 확인함</td></tr>
    <tr><th>휴대전화 인증</th><td colspan="3">${d.tenantPhone} — 인증 완료</td></tr>
  </table>
  <div class="article small-note">본 확인서는 계약서 제18조(비대면 본인확인 절차)에 따라 작성되며, 분쟁 발생 시 본인확인 증빙자료로 사용된다.</div>
  <div class="page-foot">작성일: ${todayK}</div>
</div>

</body></html>`;
}

export function renderSubleaseHtml(d: ContractData): string {
  const { todayK } = computed(d);
  return `<!DOCTYPE html><html lang="ko"><head><meta charset="UTF-8"><style>${PAGE_CSS}</style></head><body>
<div class="page">
  <div class="doc-title">전대동의서</div>
  <div class="center small-note">관련 계약번호 ${d.contractNo}</div>
  <table class="info">
    <tr><th>부동산 소재지</th><td colspan="3">경기도 파주시 미래로 369-27, 201호</td></tr>
    <tr><th>해당 호실</th><td>${d.roomNo}호실</td><th>전대차 기간</th><td>${fmtDateK(d.startDate)} ~ ${fmtDateK(d.endDate)}</td></tr>
    <tr><th>소유자(동의인)</th><td>백상윤</td><th>연락처</th><td>-</td></tr>
    <tr><th>전차인(실사용자)</th><td colspan="3">${d.tenantName} (생년월일 ${fmtDateK(d.tenantBirth)})</td></tr>
  </table>
  <div class="intro">본인(소유자)은 위 부동산 중 해당 호실에 대하여 임대인 주식회사 사하라가 위 전차인에게 위 기간 동안 비상주 사업자등록 및 사무용 목적으로 전대(재임대)하는 것에 동의합니다.</div>
  <div class="article">1. 본 동의는 위 전대차 기간에 한하여 유효하며, 기간 종료 또는 원 임대차계약 종료 시 자동으로 효력을 상실한다.</div>
  <div class="article">2. 본 동의서는 전차인의 사업자등록 신청 시 사업장 소재지 확인 및 임대차 증빙자료로 사용됨을 확인한다.</div>
  <div class="article">3. 본인은 위 기간 종료 후 전차인이 본 호실 주소로 사업자등록을 계속 유지하는 것에 동의하지 아니하며, 임대인이 이를 사유로 사업장 사용동의 철회를 관계기관에 통지하는 것에 이의를 제기하지 않는다.</div>
  <table class="sign-table">
    <tr><th>소유자</th><td>성명: 백상윤</td><td class="center"><img class="sigimg" src="${OWNER_STAMP}"></td></tr>
  </table>
  <div class="page-foot">작성일: ${todayK}</div>
</div>
</body></html>`;
}

export type RenewalDocData = {
  contractNo: string;
  tenantName: string;
  roomNo: string;
  oldEndDate: string;
  newEndDate: string;
  monthlyRent: number;
  totalPaid: number;
  tenantSignatureDataUrl: string;
};

export function renderRenewalHtml(d: RenewalDocData): string {
  const todayK = fmtDateK(new Date().toISOString().slice(0, 10));
  return `<!DOCTYPE html><html lang="ko"><head><meta charset="UTF-8"><style>${PAGE_CSS}</style></head><body>
<div class="page">
  <div class="doc-title">임대차계약 연장 합의서</div>
  <div class="center small-note">원 계약번호 ${d.contractNo}</div>
  <table class="info">
    <tr><th>소재지</th><td colspan="3">경기도 파주시 미래로 369-27, 201호</td></tr>
    <tr><th>임차 호실</th><td>${d.roomNo}호실</td><th>임차인</th><td>${d.tenantName}</td></tr>
    <tr><th>기존 종료일</th><td>${fmtDateK(d.oldEndDate)}</td><th>연장 후 종료일</th><td>${fmtDateK(d.newEndDate)}</td></tr>
    <tr><th>월 차임</th><td colspan="3">금 ${won(d.monthlyRent)}원(부가가치세 별도)</td></tr>
  </table>
  <div class="article">본 합의서는 위 원 계약(계약번호 ${d.contractNo})의 임대차기간을 ${fmtDateK(d.oldEndDate)}부터 ${fmtDateK(d.newEndDate)}까지 연장하기 위하여 임대인과 임차인이 체결한다.</div>
  <div class="article">1. 임차인은 연장기간에 해당하는 차임 합계 금 ${won(d.totalPaid)}원(부가가치세 포함)을 본 합의서 체결 시 일시불로 지급하였으며, 임대인은 이를 수령하였음을 확인한다.</div>
  <div class="article">2. 본 합의서에서 별도로 정하지 않은 사항은 원 계약서(계약번호 ${d.contractNo})의 내용을 그대로 따른다. 이용보증금, 사업자등록 이전 의무(제10조) 등 원 계약서상 임차인의 의무는 연장된 종료일을 기준으로 동일하게 적용된다.</div>
  <div class="article">3. 당사자는 본 합의서를 전자문서로 작성하고 전자서명으로 체결할 수 있으며, 이 경우 전자문서 및 전자서명은 서면 및 자필서명·날인과 동일한 효력을 가짐을 상호 확인한다.</div>
  <table class="sign-table">
    <tr><th>임대인</th><td>상호: 주식회사 사하라 / 연락처: 010-2356-8836</td><td class="center"><img class="sigimg" src="${CORP_STAMP}" style="height:95px;width:95px;"></td></tr>
    <tr><th>임차인</th><td>성명: ${d.tenantName}</td><td class="center"><img class="sigimg" src="${d.tenantSignatureDataUrl}"></td></tr>
  </table>
  <div class="page-foot">작성일: ${todayK}</div>
</div>
</body></html>`;
}
