/**
 * 사이트 전역 상수 — 주소·연락처·요금은 이 파일 하나만 고치면
 * 페이지 본문, 사이트맵, JSON-LD 구조화 데이터가 함께 따라온다.
 * (NAP 정보가 페이지마다 어긋나면 로컬 SEO에서 가장 먼저 깎인다.)
 */

import type { Metadata } from "next";

export const SITE_URL = "https://oasis-study.vercel.app";

/**
 * Next 는 페이지가 openGraph 를 정의하면 루트 값을 상속하지 않고 통째로 덮어쓴다.
 * 하위 페이지마다 이걸 펼쳐 써야 og:image 가 빠지지 않는다.
 */
export const OG_BASE: Metadata["openGraph"] = {
  siteName: "OASIS",
  locale: "ko_KR",
  type: "website",
  images: [
    {
      url: "/og-image.png",
      width: 1200,
      height: 630,
      alt: "파주 운정신도시 스터디카페 & 공유오피스 OASIS",
    },
  ],
};

export const BIZ = {
  name: "OASIS 스터디카페 & 공유오피스",
  shortName: "OASIS",
  phone: "010-2356-8836",
  email: "solbay@naver.com",
  kakao: "http://pf.kakao.com/_gpqxnK",
  naverMap: "https://map.naver.com/p/search/경기도 파주시 미래로 369-27",
  /** 네이버 플레이스 ID 5892840 — 영수증 리뷰는 이 플레이스의 방문자 리뷰 탭에 쌓인다. */
  naverPlace: "https://m.place.naver.com/place/5892840/home",
  naverPlaceReview: "https://m.place.naver.com/place/5892840/review/visitor",
  /** 네이버 예약 — 스마트플레이스에 미팅룸·컨퍼런스룸 예약 상품을 등록해야 이 탭이 열린다. */
  naverBooking: "https://m.place.naver.com/place/5892840/booking",
  /** 비대면 계약 신청(자동 심사·즉시 계약서 발급) 페이지 — 과거엔 구글폼이었으나 전산화된 /apply.html 로 교체. */
  applyForm: "/apply.html",
  address: {
    street: "미래로 369-27 201호",
    locality: "파주시",
    region: "경기도",
    postalCode: "10905",
    full: "경기도 파주시 미래로 369-27 201호",
    area: "운정신도시",
  },
  geo: { lat: 37.71154, lng: 126.745443 },
  hours: "24시간 연중무휴",
} as const;

/** 하위 페이지 — 사이트맵·헤더·푸터·서비스 카드가 같은 목록을 공유한다. */
export const SERVICE_PAGES = [
  {
    path: "/study-cafe",
    label: "스터디카페",
    navLabel: "스터디카페",
    title: "파주 운정 스터디카페",
    priority: 0.9,
  },
  {
    path: "/virtual-office",
    label: "비상주사무실",
    navLabel: "비상주사무실",
    title: "파주 운정 비상주사무실",
    priority: 0.9,
  },
  {
    path: "/meeting-room",
    label: "회의실 대여",
    navLabel: "회의실",
    title: "파주 운정 회의실 대여",
    priority: 0.9,
  },
  {
    path: "/print-cafe",
    label: "프린트카페",
    navLabel: "프린트카페",
    title: "파주 운정 프린트카페",
    priority: 0.8,
  },
  {
    path: "/pricing",
    label: "요금 안내",
    navLabel: "요금안내",
    title: "OASIS 요금 안내",
    priority: 0.8,
  },
] as const;

/** 스터디카페 시간제 요금 */
export const HOURLY_PRICES = [
  { time: "1시간", price: "1,000원" },
  { time: "2시간", price: "2,000원" },
  { time: "3시간", price: "3,000원" },
  { time: "4시간", price: "4,000원" },
  { time: "5시간", price: "5,000원" },
  { time: "6시간", price: "5,500원" },
  { time: "7시간", price: "6,000원" },
  { time: "8시간", price: "6,500원" },
  { time: "9시간", price: "7,000원" },
  { time: "10시간", price: "7,500원" },
  { time: "11시간", price: "8,000원" },
  { time: "12시간", price: "8,500원" },
] as const;

/** 스터디카페 기간제 요금 */
export const PERIOD_PRICES = [
  { period: "1일", price: "9,000원" },
  { period: "2일", price: "16,000원" },
  { period: "3일", price: "23,000원" },
  { period: "4일", price: "29,000원" },
  { period: "5일", price: "35,000원" },
  { period: "6일", price: "40,000원" },
  { period: "7일", price: "45,000원" },
  { period: "14일", price: "60,000원" },
  { period: "28일", price: "79,000원" },
] as const;

export const MEETING_ROOMS = [
  {
    name: "미팅룸",
    capacity: "2-4인",
    price: "10,000원",
    priceValue: 10000,
    priceUnit: "/시간",
    priceNote: "최소 2시간 · 반일(4시간) 35,000원 · 종일(8시간) 60,000원",
    target: "과외 · 거래처 미팅 · 소모임 · 화상 면접",
    image: "/images/meeting-room-2.jpg",
    alt: "OASIS 파주 운정 미팅룸 2-4인 소회의실 내부",
    features: ["무료 Wi-Fi", "정수기 이용", "콘센트 완비", "쾌적한 냉난방", "주차 지원"],
  },
  {
    name: "컨퍼런스룸",
    capacity: "5-20인",
    price: "40,000원~",
    priceValue: 40000,
    priceUnit: "/시간",
    priceNote: "10인 이하 40,000원 · 11~20인 60,000원 / 반일(4시간) 10% · 종일(8시간) 20% 할인",
    target: "학원 설명회 · 소규모 강의 · 온라인 셀러 촬영 · 법인 주주총회",
    image: "/images/meeting-room-1.jpg",
    alt: "OASIS 파주 운정 컨퍼런스룸 10-20인 대회의실 내부",
    features: ["대형 스크린", "빔프로젝터", "개인 콘센트", "쾌적한 냉난방", "주차 지원"],
  },
] as const;

/** 회의실 할인 (2026-11-17). 중복 적용 불가, 가장 큰 할인 하나만. */
export const MEETING_DISCOUNTS = [
  "정기 모임: 월 4회 이상 선결제 시 20% 할인",
  "평일 낮(10~17시) 이용 20% 할인",
  "비상주사무실 회원: 미팅룸 50% 할인 (프리미엄은 월 4시간 무료)",
  "비상주 스탠다드 컨퍼런스룸 10%, 프리미엄 20% 할인",
  "스터디카페 28일권 회원: 미팅룸 월 1시간 무료",
] as const;

/**
 * 비상주사무실 요금 (2026-11-17 확정).
 * 실제 운영가: 베이직 1년 18,000 / 6개월 22,000 / 3개월 25,000, 2년 15,000 신설 — 모두 부가세 별도.
 * 11-12 에 시세 맞춘다고 12,000(포함)으로 내렸던 것은 운영가와 달라 되돌렸다.
 * 시세(2026-11): 마인오피스 파주 10,000 · 비상주닷컴 13,333 · 디딤 17,857 · 코워크시티 파주 20,000 · 이상한 23,600 (포함가).
 * OFFICE_MIN_PRICE 는 가장 싼 2년 계약 월 요금. 카드 전면가도 2년 기준(업계 관행: 최장 계약가를 헤드라인에).
 * 2026-11-17 서비스 정리: 우편물 서비스 전면 제거(수령·보관·택배 모두 없음 — 전자송달 안내로 대체), 명패 제거,
 * 실사 응대·반려 시 전액 환불·위약금 없음을 전 플랜 기본으로.
 * 세무사·법무사는 대표 지인 제휴(11-17 확인) — 스탠다드 연결, 프리미엄 초기 상담 1회 무료.
 * 2026-12-12: 계약종료 후 사업자등록 주소 미이전(재계약 없이 그대로 영업) 방지를 위해 전 플랜 공통
 * 소액 보증금 신설(OFFICE_DEPOSIT) — 정상 종료+주소 이전 확인 시 전액 반환. "위약금 없음"은 그대로 유지
 * (조기해지 페널티가 아니라 종료 후 미이전에 대한 반환 조건부 보증금이라 별개 약속임).
 * 2026-12-12: 프리미엄 단기(1~6개월)가 전부 39,000원 단일가라 다들 1개월만 쓸 유인만 있었음 —
 * 6개월 37,000 / 3개월 41,000 / 1개월 45,000 으로 기간 차등(짧을수록 비싸게)을 줬다.
 * 2026-12-13: 프리미엄이 스탠다드 대비 "미팅룸 번들"에 불과해 가격(월+9,000원) 대비 약하다는 지적(11-17 메모에서도
 * 이미 같은 문제로 "재구성 검토 중"이었음) — 1차로 출력크레딧·세무사상담 연2회를 추가했다가, 운영 코디네이션이
 * 필요한 항목(상담 일정 조율·크레딧 정산)은 번거롭다는 피드백으로 전부 빼고, 순수 공간(사무공간·회의실) 혜택만
 * 더 키우는 쪽으로 재조정: 미팅룸 4h→6h, 컨퍼런스룸 10%→30%, 스터디카페 좌석 15h→20h,
 * 28일권 연 1회 무료(유휴 좌석 활용이라 한계비용 낮음, 체감가치 79,000원), 회의실 당일 예약 우선권.
 * 2026-12-13 ②: "프리미엄에 1개월 옵션을 끼워넣는" 구조가 어색하다는 지적 — 단기(1~3개월) 수요와
 * "더 많은 혜택" 수요는 서로 다른 니즈라 분리했다. 신규 "단기형"(개인사업자 전용, 베이직과 서류구성 동일,
 * 최소계약기간 없음)이 1~3개월을 전담하고, 베이직·스탠다드·프리미엄은 전부 "최소 6개월"로 단순화.
 * 단기형 가격은 구 베이직 3개월가(25,000)를 그대로 앵커로 쓰고, 2개월·1개월은 처음 29,000/35,000 으로
 * 잡았다가 "1개월 35,000은 너무 싸다"는 피드백으로 2개월 32,000 / 1개월 39,000 로 올렸다(3개월부터 +7,000씩
 * 균등 단계). 그래도 경쟁사 1개월 무약정가(삼성글로벌 100,000, 코워크시티는 아예 3개월 미만 불가)보다는 훨씬 싸다.
 */
export const OFFICE_MIN_PRICE = "15,000원";
export const OFFICE_DEPOSIT = "50,000원";

export const OFFICE_PLANS = [
  {
    name: "단기형",
    tagline: "최소 계약기간 없음 · 1개월부터 (개인사업자 전용, 법인사업자는 스탠다드 플랜부터 가능)",
    price: "25,000",
    priceValue: 25000,
    unit: "원/월",
    contract: "3개월 이상 계약 시 · 부가세 별도",
    priceNote: "4·5개월도 동일 25,000원 / 2개월 32,000원 / 1개월 39,000원",
    features: [
      "사업자등록 가능한 사업장 주소",
      "임대차계약서 당일 발급 · 비대면 계약",
      "세무서 실사·확인 전화 응대",
      "사업자등록 반려 시 전액 환불",
      `이용보증금 ${OFFICE_DEPOSIT} (계약 종료 시 환급, 위약금 없음)`,
      "미팅룸 50% 할인",
      "세금계산서 발행",
    ],
    popular: false,
  },
  {
    name: "베이직",
    tagline: "개인사업자 전용 · 사업자등록 주소 (법인사업자는 스탠다드 플랜부터 가능)",
    price: "15,000",
    priceValue: 15000,
    unit: "원/월",
    contract: "2년 계약 기준 · 부가세 별도",
    priceNote: "1년 18,000원 / 6개월 22,000원 (최소 6개월)",
    features: [
      "사업자등록 가능한 사업장 주소",
      "임대차계약서 당일 발급 · 비대면 계약",
      "세무서 실사·확인 전화 응대",
      "사업자등록 반려 시 전액 환불",
      `이용보증금 ${OFFICE_DEPOSIT} (계약 종료 시 환급, 위약금 없음)`,
      "미팅룸 50% 할인",
      "세금계산서 발행",
    ],
    popular: true,
  },
  {
    name: "스탠다드",
    tagline: "법인사업자 · 법인 등기 서류 포함",
    price: "21,000",
    priceValue: 21000,
    unit: "원/월",
    contract: "2년 계약 기준 · 부가세 별도",
    priceNote: "1년 25,000원 / 6개월 29,000원 (최소 6개월)",
    features: [
      "베이직 혜택 전부 포함",
      "법인 등기용 임대차계약서·전대동의서 발급",
      "법인설립·본점 이전 절차 안내",
      "제휴 세무사·법무사 연결 · OASIS 소개 할인",
      "사무 공간(스터디카페 좌석) 월 5시간 무료",
      "컨퍼런스룸 10% 할인",
    ],
    popular: false,
  },
  {
    name: "프리미엄",
    tagline: "회의·상담 공간까지 한 번에",
    price: "30,000",
    priceValue: 30000,
    unit: "원/월",
    contract: "2년 계약 기준 · 부가세 별도",
    priceNote: "1년 35,000원 / 6개월 37,000원 (최소 6개월)",
    features: [
      "스탠다드 혜택 전부 포함",
      "미팅룸 월 6시간 무료",
      "컨퍼런스룸 30% 할인",
      "방문 시 주차 지원",
      "사무 공간(스터디카페 좌석) 월 20시간 무료",
      "스터디카페 28일권 연 1회 무료 증정(79,000원 상당)",
      "회의실 예약 우선 배정(당일 예약 가능)",
    ],
    popular: false,
  },
] as const;

export const PRINT_PRICES = [
  { label: "문서출력 (흑백)", price: "70원~" },
  { label: "문서출력 (컬러)", price: "200원" },
  { label: "복사 (흑백)", price: "70원~" },
  { label: "복사 (컬러)", price: "200원" },
  { label: "스캔", price: "100원/장" },
  { label: "팩스 발송", price: "500원" },
  { label: "코팅", price: "1,000원" },
] as const;
