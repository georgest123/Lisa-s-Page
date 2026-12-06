import { NextResponse } from "next/server";
import { processBookingReminders } from "@/lib/booking-reminders";
import { processSmsReminders } from "@/lib/sms-reminders";

export const dynamic = "force-dynamic";

function authorize(request: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  const header = request.headers.get("authorization") ?? "";
  const bearer = header.replace(/^Bearer\s+/i, "").trim();
  const query = new URL(request.url).searchParams.get("secret")?.trim() ?? "";
  return bearer === secret || query === secret;
}

function isDryRun(request: Request): boolean {
  const value = new URL(request.url).searchParams.get("dryRun")?.trim() ?? "";
  return value === "1" || value.toLowerCase() === "true";
}

/** Daily Vercel Cron (07:00 UTC, Hobby limit): SMS for the next ~48h; email day-before. */
export async function GET(request: Request) {
  if (!authorize(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const dryRun = isDryRun(request);
  const sms = await processSmsReminders({ dryRun });
  const email = dryRun
    ? {
        ok: true,
        scanned: 0,
        sent: 0,
        skipped: 0,
        targetDate: null,
        errors: [] as string[],
      }
    : await processBookingReminders();

  const result = { dryRun, sms, email };
  console.info("booking-reminders", result);

  const ok = sms.ok && email.ok;
  const sent = sms.sent + email.sent;
  return NextResponse.json(result, {
    status: ok || sent > 0 ? 200 : 500,
  });
}

export async function POST(request: Request) {
  return GET(request);
}
