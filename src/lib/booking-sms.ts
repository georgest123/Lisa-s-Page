import { CLINIC_SMS_NO_REPLY } from "@/lib/clinic-contact";
import { toE164Phone } from "@/lib/phone";
import type { Booking } from "@/lib/supabase/types";

export type BookingSmsKind = "created" | "updated";

export type TwilioConfig = {
  accountSid: string;
  authToken: string;
  from?: string;
  messagingServiceSid?: string;
};

/**
 * Twilio `From` may be an E.164 number or an alphanumeric sender ID
 * (e.g. LBeauClinic, max 11 characters). Do not treat it as a phone number.
 */
export function twilioFromIdentity(
  raw: string | null | undefined,
): string | null {
  const value = raw?.trim();
  return value ? value : null;
}

export function getTwilioConfig(): TwilioConfig | null {
  const accountSid = process.env.TWILIO_ACCOUNT_SID?.trim();
  const authToken = process.env.TWILIO_AUTH_TOKEN?.trim();
  const messagingServiceSid = process.env.TWILIO_MESSAGING_SERVICE_SID?.trim();
  const from = twilioFromIdentity(
    process.env.TWILIO_FROM_NUMBER || process.env.TWILIO_PHONE_NUMBER,
  );

  if (!accountSid || !authToken) return null;
  if (!messagingServiceSid && !from) return null;

  return {
    accountSid,
    authToken,
    ...(from ? { from } : {}),
    ...(messagingServiceSid ? { messagingServiceSid } : {}),
  };
}

export function twilioMessageParams(options: {
  to: string;
  body: string;
  config: TwilioConfig;
}): URLSearchParams {
  const params = new URLSearchParams({
    To: options.to,
    Body: options.body,
  });
  if (options.config.messagingServiceSid) {
    params.set("MessagingServiceSid", options.config.messagingServiceSid);
  } else if (options.config.from) {
    params.set("From", options.config.from);
  }
  return params;
}

function formatTime(time: string): string {
  return time.slice(0, 5);
}

export function buildSmsBody(
  booking: Pick<
    Booking,
    "client_name" | "requested_date" | "requested_time" | "status"
  >,
  kind: BookingSmsKind,
  treatmentLabel: string,
): string {
  const when = `${booking.requested_date} at ${formatTime(booking.requested_time)}`;
  const firstName = booking.client_name.trim().split(/\s+/)[0] || "there";

  switch (kind) {
    case "updated":
      return `Hi ${firstName}, your L'Beau Clinique booking was updated to ${when} (${treatmentLabel}). ${CLINIC_SMS_NO_REPLY}`;
    case "created":
      if (booking.status === "confirmed") {
        return `Hi ${firstName}, your L'Beau Clinique booking is confirmed for ${when} (${treatmentLabel}). ${CLINIC_SMS_NO_REPLY}`;
      }
      return `Hi ${firstName}, we received your L'Beau Clinique booking request for ${when} (${treatmentLabel}). We'll confirm shortly. ${CLINIC_SMS_NO_REPLY}`;
    default: {
      const _never: never = kind;
      void _never;
      return `Hi ${firstName}, your L'Beau Clinique booking is ${when} (${treatmentLabel}). ${CLINIC_SMS_NO_REPLY}`;
    }
  }
}

export async function sendTwilioSms(options: {
  to: string;
  body: string;
  config?: TwilioConfig | null;
  fetchImpl?: typeof fetch;
}): Promise<{ ok: boolean; skipped?: string; error?: string }> {
  const config = options.config ?? getTwilioConfig();
  if (!config) {
    return { ok: true, skipped: "Twilio not configured" };
  }

  const endpoint = `https://api.twilio.com/2010-04-01/Accounts/${config.accountSid}/Messages.json`;
  const credentials = Buffer.from(
    `${config.accountSid}:${config.authToken}`,
  ).toString("base64");
  const fetchImpl = options.fetchImpl ?? fetch;

  try {
    const response = await fetchImpl(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Basic ${credentials}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: twilioMessageParams({
        to: options.to,
        body: options.body,
        config,
      }).toString(),
    });

    if (!response.ok) {
      const text = await response.text();
      return {
        ok: false,
        error: `Twilio ${response.status}: ${text.slice(0, 240)}`,
      };
    }

    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "SMS send failed",
    };
  }
}

/**
 * Sends a confirmation SMS via Twilio when TWILIO_* env vars are set and
 * the booking has a usable phone number. Skips quietly otherwise.
 */
export async function sendBookingSms(
  booking: Pick<
    Booking,
    | "client_name"
    | "client_phone"
    | "requested_date"
    | "requested_time"
    | "status"
  >,
  kind: BookingSmsKind,
  treatmentLabel: string,
): Promise<{ ok: boolean; skipped?: string; error?: string }> {
  const config = getTwilioConfig();
  if (!config) {
    return { ok: true, skipped: "Twilio not configured" };
  }

  const to = toE164Phone(booking.client_phone);
  if (!to) {
    return { ok: true, skipped: "No valid phone number" };
  }

  return sendTwilioSms({
    to,
    body: buildSmsBody(booking, kind, treatmentLabel),
    config,
  });
}
