import { NextResponse } from "next/server";

// This old claim form endpoint is closed. It accepted uploads and sent emails without a login.
// Returns are now requested from My Orders > the order > "Request Return" (POST /api/user/order/return).
const GONE = {
    success: false,
    error: "This form is no longer available. Please log in and request a return from My Orders.",
};

export async function POST() {
    return NextResponse.json(GONE, { status: 410 });
}

export async function GET() {
    return NextResponse.json(GONE, { status: 410 });
}
