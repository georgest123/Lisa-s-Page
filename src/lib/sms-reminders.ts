import { DateTime } from "luxon";
import {
  loadBookingDetailsForCalendar,
  parseBookingStartLondon,
} from "@/lib/booking-calendar";
import { getTwilioConfig, sendTwilioSms } from "@/lib/booking-sms";
import { CLINIC_PHONE_DISPLAY } from "@/lib/clinic-contact";
import { toE164Phone } from "@/lib/phone";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import type { Booking, BookingStatus } from "@/lib/supabase/types";

export const SMS_REMINDER_LEAD_HOURS = 24;
/** Hobby Vercel only allows a daily cron, so the live job uses a 48h window. */
export const SMS_REMINDER_DAILY_LEAD_HOURS = 48;
export const CLINIC_TIMEZONE = "Europe/London";

export function resolveSmsReminderLeadHours(
  raw = process.env.SMS_REMINDER_LEAD_HOURS,
): number {
  const parsed = Number(raw);
  if (Number.isFinite(parsed) && parsed > 0 && parsed <= 72) {
    return parsed;
  }
  return SMS_REMINDER_DAILY_LEAD_HOURS;
}

export type SmsReminderSkipReason =
  | "cancelled"
  | "not_confirmed"
  | "invalid_start"
  | "in_past"
  | "too_far"
  | "already_sent"
  | "no_phone"
  | "invalid_phone";

export type SmsReminderDecision =
  | { action: "send"; start: DateTime }
  | { action: "skip"; reason: SmsReminderSkipReason };

type ReminderBooking = Pick<
  Booking,
  | "id"
  | "status"
  | "client_name"
  | "client_phone"
  | "requested_date"
  | "requested_time"
  | "custom_service_name"
  | "reminder_sms_for_start"
> & {
  services?: { name: string } | { name: string }[] | null;
  treatments?: { name: string } | { name: string }[] | null;
};

function statusSkip(status: BookingStatus): SmsReminderDecision | null {
  switch (status) {
    case "confirmed":
      return null;
    case "cancelled":
      return { action: "skip", reason: "cancelled" };
    case "pending":
    case "pending_payment":
    case "completed":
      return { action: "skip", reason: "not_confirmed" };
    default: {
      const _never: never = status;
      void _never;
      return { action: "skip", reason: "not_confirmed" };
    }
  }
}

export function reminderAlreadySentForStart(
  sentFor: string | null | undefined,
  start: DateTime,
): boolean {
  if (!sentFor) return false;
  const parsed = DateTime.fromISO(sentFor, { setZone: true });
  if (!parsed.isValid) return false;
  return Math.abs(parsed.toUTC().toMillis() - start.toUTC().toMillis()) < 60_000;
}

export function evaluateSmsReminder(
  booking: {
    status: BookingStatus;
    requested_date: string;
    requested_time: string;
    reminder_sms_for_start?: string | null;
  },
  now: DateTime,
  leadHours = SMS_REMINDER_LEAD_HOURS,
): SmsReminderDecision {
  const skipped = statusSkip(booking.status);
  if (skipped) return skipped;

  const start = parseBookingStartLondon(
    booking.requested_date,
    booking.requested_time,
  );
  if (!start) return { action: "skip", reason: "invalid_start" };
  if (start <= now) return { action: "skip", reason: "in_past" };
  if (start > now.plus({ hours: leadHours })) {
    return { action: "skip", reason: "too_far" };
  }
  if (reminderAlreadySentForStart(booking.reminder_sms_for_start, start)) {
    return { action: "skip", reason: "already_sent" };
  }
  return { action: "send", start };
}

function nestedName(
  value: { name: string } | { name: string }[] | null | undefined,
): string | null {
  if (!value) return null;
  if (Array.isArray(value)) return value[0]?.name ?? null;
  return value.name ?? null;
}

export function treatmentLabelForReminder(booking: ReminderBooking): string {
  if (booking.custom_service_name?.trim()) {
    return booking.custom_service_name.trim();
  }
  const serviceName = nestedName(booking.services) ?? "your appointment";
  const treatmentName = nestedName(booking.treatments);
  return treatmentName ? `${serviceName} — ${treatmentName}` : serviceName;
}

export function buildReminderSmsBody(options: {
  treatmentLabel: string;
  startLondon: DateTime;
}): string {
  const when = options.startLondon
    .setZone(CLINIC_TIMEZONE)
    .toFormat("ccc d LLL 'at' HH:mm");
  const prefix = "L'Beau Clinique: ";
  const middle = ` on ${when}`;
  const suffix = `. Need to change? Call ${CLINIC_PHONE_DISPLAY}`;
  const budget = 160 - prefix.length - middle.length - suffix.length;
  let treatment = options.treatmentLabel.replace(/\s+/g, " ").trim();
  if (treatment.length > budget && budget > 3) {
    treatment = `${treatment.slice(0, Math.max(0, budget - 1)).trimEnd()}…`;
  }
  return `${prefix}${treatment}${middle}${suffix}`;
}

export function phoneSkipReason(
  raw: string | null | undefined,
): Extract<SmsReminderSkipReason, "no_phone" | "invalid_phone"> | null {
  if (!raw?.trim()) return "no_phone";
  if (!toE164Phone(raw)) return "invalid_phone";
  return null;
}

export type SmsReminderResult = {
  ok: boolean;
  scanned: number;
  sent: number;
  skipped: number;
  dryRun: boolean;
  leadHours?: number;
  errors: string[];
  skippedReasons: Partial<Record<SmsReminderSkipReason | "twilio_unset", number>>;
  previews?: Array<{
    id: string;
    to: string | null;
    body: string;
    start: string;
  }>;
};

function bump(
  reasons: SmsReminderResult["skippedReasons"],
  key: SmsReminderSkipReason | "twilio_unset",
) {
  reasons[key] = (reasons[key] ?? 0) + 1;
}

/**
 * Texts clients before a confirmed appointment (Europe/London, incl. BST).
 * Default lead is 48h so a daily 07:00 UTC Hobby cron still hits tomorrow.
 * Set SMS_REMINDER_LEAD_HOURS=24 after upgrading to Pro hourly cron.
 * Reschedules send again because we store `reminder_sms_for_start`.
 */
export async function processSmsReminders(options?: {
  now?: DateTime;
  dryRun?: boolean;
  leadHours?: number;
}): Promise<SmsReminderResult> {
  const dryRun = Boolean(options?.dryRun);
  const leadHours = options?.leadHours ?? resolveSmsReminderLeadHours();
  const empty = (extra?: Partial<SmsReminderResult>): SmsReminderResult => ({
    ok: true,
    scanned: 0,
    sent: 0,
    skipped: 0,
    dryRun,
    leadHours,
    errors: [],
    skippedReasons: {},
    ...extra,
  });

  const supabase = createServiceRoleClient();
  if (!supabase) {
    return empty({
      ok: false,
      errors: ["SUPABASE_SERVICE_ROLE_KEY not configured"],
    });
  }

  const twilio = getTwilioConfig();
  if (!twilio && !dryRun) {
    console.warn("sms-reminders skipped: Twilio not configured");
    return empty({
      skippedReasons: { twilio_unset: 1 },
    });
  }

  const now = options?.now ?? DateTime.now().setZone(CLINIC_TIMEZONE);
  const fromDate = now.toISODate();
  const toDate = now.plus({ hours: leadHours }).toISODate();
  if (!fromDate || !toDate) {
    return empty({
      ok: false,
      errors: ["Could not compute reminder date window"],
    });
  }

  const { data: rows, error } = await supabase
    .from("bookings")
    .select("*")
    .eq("status", "confirmed")
    .gte("requested_date", fromDate)
    .lte("requested_date", toDate);

  if (error) {
    return empty({ ok: false, errors: [error.message] });
  }

  const bookings = (rows ?? []) as ReminderBooking[];
  let sent = 0;
  let skipped = 0;
  const errors: string[] = [];
  const skippedReasons: SmsReminderResult["skippedReasons"] = {};
  const previews: NonNullable<SmsReminderResult["previews"]> = [];

  for (const booking of bookings) {
    const decision = evaluateSmsReminder(booking, now, leadHours);
    if (decision.action === "skip") {
      skipped += 1;
      bump(skippedReasons, decision.reason);
      continue;
    }

    const phoneReason = phoneSkipReason(booking.client_phone);
    if (phoneReason) {
      skipped += 1;
      bump(skippedReasons, phoneReason);
      console.warn("sms-reminder skip", {
        id: booking.id,
        reason: phoneReason,
        phone: booking.client_phone,
      });
      continue;
    }

    const to = toE164Phone(booking.client_phone);
    const details = await loadBookingDetailsForCalendar(supabase, booking.id);
    const treatmentLabel = details
      ? details.treatmentName
        ? `${details.serviceName} — ${details.treatmentName}`
        : details.serviceName
      : treatmentLabelForReminder(booking);
    const body = buildReminderSmsBody({
      treatmentLabel,
      startLondon: decision.start,
    });
    const startIso = decision.start.toUTC().toISO();

    if (dryRun) {
      previews.push({
        id: booking.id,
        to,
        body,
        start: startIso ?? decision.start.toISO() ?? "",
      });
      sent += 1;
      continue;
    }

    if (!to || !twilio) {
      skipped += 1;
      bump(skippedReasons, "invalid_phone");
      continue;
    }

    const sms = await sendTwilioSms({ to, body });
    if (!sms.ok) {
      errors.push(`${booking.id}: ${sms.error ?? "Twilio send failed"}`);
      console.error("sms-reminder twilio error", {
        id: booking.id,
        to,
        error: sms.error,
      });
      continue;
    }

    const { error: markErr } = await supabase
      .from("bookings")
      .update({
        reminder_sms_sent_at: new Date().toISOString(),
        reminder_sms_for_start: startIso,
      })
      .eq("id", booking.id);

    if (markErr) {
      errors.push(
        `${booking.id}: sent but mark failed (${markErr.message})`,
      );
      console.error("sms-reminder mark failed", booking.id, markErr.message);
    } else {
      console.info("sms-reminder sent", {
        id: booking.id,
        to,
        start: startIso,
      });
    }

    sent += 1;
  }

  return {
    ok: errors.length === 0,
    scanned: bookings.length,
    sent,
    skipped,
    dryRun,
    leadHours,
    errors,
    skippedReasons,
    ...(dryRun ? { previews } : {}),
  };
}
