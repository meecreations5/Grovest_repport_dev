import { NextResponse } from "next/server";

// Legacy financial entrypoint retired during FC1.
export function GET() { return NextResponse.json({ error: "Financial Core is being rebuilt.", code: "FINANCIAL_CORE_NOT_READY" }, { status: 410 }); }
export function PATCH() { return NextResponse.json({ error: "Financial Core is being rebuilt.", code: "FINANCIAL_CORE_NOT_READY" }, { status: 410 }); }
