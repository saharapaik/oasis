import { NextResponse } from "next/server";
import { signLinkToken } from "@/lib/apply";

const ONE_HOUR_MS = 60 * 60 * 1000;

export async function POST() {
  const token = signLinkToken("contract-sample", ONE_HOUR_MS);
  return NextResponse.json({ token });
}
