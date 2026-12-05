"use client";

import type { AnchorHTMLAttributes } from "react";

type CtaType = "call" | "kakao" | "naver_booking" | "naver_review" | "apply_form";

type Props = AnchorHTMLAttributes<HTMLAnchorElement> & {
  ctaType: CtaType;
  location: string;
};

declare global {
  interface Window {
    gtag?: (...args: unknown[]) => void;
  }
}

/** 전화·카카오·네이버예약·네이버리뷰·구글폼 등 전환 CTA 클릭을 GA4 이벤트(cta_click)로 남긴다. */
export default function TrackedLink({ ctaType, location, onClick, ...props }: Props) {
  return (
    <a
      {...props}
      onClick={(e) => {
        window.gtag?.("event", "cta_click", { cta_type: ctaType, location });
        onClick?.(e);
      }}
    />
  );
}
