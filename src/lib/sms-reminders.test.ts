import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DateTime } from "luxon";
import {
  buildReminderSmsBody,
  evaluateSmsReminder,
  phoneSkipReason,
  reminderAlreadySentForStart,
  resolveSmsReminderLeadHours,
  treatmentLabelForReminder,
} from "./sms-reminders";
import type { BookingStatus } from "./supabase/types";

const ZONE = "Europe/London";

function booking(overrides: {
  status?: BookingStatus;
  requested_date?: string;
  requested_time?: string;
  reminder_sms_for_start?: string | null;
}) {
  return {
    status: "confirmed" as BookingStatus,
    requested_date: "2026-12-08",
    requested_time: "14:30:00",
    reminder_sms_for_start: null as string | null,
    ...overrides,
  };
}

describe("evaluateSmsReminder", () => {
  const now = DateTime.fromISO("2026-12-07T14:30:00", { zone: ZONE });

  it("sends for a confirmed booking 24h away", () => {
    const decision = evaluateSmsReminder(booking({}), now);
    assert.equal(decision.action, "send");
    if (decision.action === "send") {
      assert.equal(decision.start.toUTC().toISO(), "2026-12-08T14:30:00.000Z");
    }
  });

  it("sends once the appointment has entered the 24h window", () => {
    const later = DateTime.fromISO("2026-12-07T15:00:00", { zone: ZONE });
    const decision = evaluateSmsReminder(booking({}), later);
    assert.equal(decision.action, "send");
  });

  it("skips bookings still more than 24h away", () => {
    const earlier = DateTime.fromISO("2026-12-07T13:30:00", { zone: ZONE });
    const decision = evaluateSmsReminder(booking({}), earlier);
    assert.deepEqual(decision, { action: "skip", reason: "too_far" });
  });

  it("skips past appointments", () => {
    const after = DateTime.fromISO("2026-12-08T15:00:00", { zone: ZONE });
    const decision = evaluateSmsReminder(booking({}), after);
    assert.deepEqual(decision, { action: "skip", reason: "in_past" });
  });

  it("skips cancelled, unpaid, pending, and completed bookings", () => {
    const statuses: BookingStatus[] = [
      "cancelled",
      "pending_payment",
      "pending",
      "completed",
    ];
    for (const status of statuses) {
      const decision = evaluateSmsReminder(booking({ status }), now);
      assert.equal(decision.action, "skip", status);
    }
  });

  it("skips when a reminder was already sent for this start time", () => {
    const start = DateTime.fromISO("2026-12-08T14:30:00", { zone: ZONE });
    const decision = evaluateSmsReminder(
      booking({ reminder_sms_for_start: start.toUTC().toISO() }),
      now,
    );
    assert.deepEqual(decision, { action: "skip", reason: "already_sent" });
  });

  it("sends again after a reschedule to a new time in the window", () => {
    const oldStart = DateTime.fromISO("2026-12-08T10:00:00", { zone: ZONE });
    const decision = evaluateSmsReminder(
      booking({
        requested_time: "14:30",
        reminder_sms_for_start: oldStart.toUTC().toISO(),
      }),
      now,
    );
    assert.equal(decision.action, "send");
  });

  it("handles BST appointment times in Europe/London", () => {
    const bstNow = DateTime.fromISO("2026-06-01T10:00:00", { zone: ZONE });
    const decision = evaluateSmsReminder(
      booking({ requested_date: "2026-06-02", requested_time: "10:00" }),
      bstNow,
    );
    assert.equal(decision.action, "send");
    if (decision.action === "send") {
      assert.equal(decision.start.offset, 60);
      assert.equal(decision.start.toFormat("HH:mm"), "10:00");
    }
  });

  it("with a 48h daily window, includes tomorrow afternoon from 07:00", () => {
    const morning = DateTime.fromISO("2026-12-07T07:00:00", { zone: ZONE });
    const decision = evaluateSmsReminder(booking({}), morning, 48);
    assert.equal(decision.action, "send");
  });
});

describe("resolveSmsReminderLeadHours", () => {
  it("defaults to 48 for the daily Hobby cron", () => {
    assert.equal(resolveSmsReminderLeadHours(undefined), 48);
    assert.equal(resolveSmsReminderLeadHours(""), 48);
    assert.equal(resolveSmsReminderLeadHours("nope"), 48);
  });

  it("accepts a 24h override for Pro hourly cron", () => {
    assert.equal(resolveSmsReminderLeadHours("24"), 24);
  });
});

describe("reminderAlreadySentForStart", () => {
  const start = DateTime.fromISO("2026-12-08T14:30:00", { zone: ZONE });

  it("matches stored UTC instants", () => {
    assert.equal(reminderAlreadySentForStart(start.toUTC().toISO(), start), true);
    assert.equal(
      reminderAlreadySentForStart("2026-12-08T14:30:00.000Z", start),
      true,
    );
  });

  it("does not match a different slot", () => {
    assert.equal(
      reminderAlreadySentForStart("2026-12-08T15:30:00.000Z", start),
      false,
    );
    assert.equal(reminderAlreadySentForStart(null, start), false);
  });
});

describe("buildReminderSmsBody", () => {
  it("includes treatment, UK date/time, and clinic number under 160 chars", () => {
    const start = DateTime.fromISO("2026-12-08T14:30:00", { zone: ZONE });
    const body = buildReminderSmsBody({
      treatmentLabel: "Cryo 21 — Fat freezing",
      startLondon: start,
    });
    assert.match(body, /L'Beau Clinique/);
    assert.match(body, /Cryo 21 — Fat freezing/);
    assert.match(body, /Tue 8 Dec at 14:30/);
    assert.match(body, /Need to change\? Call 07717 096809/);
    assert.doesNotMatch(body, /Reply/i);
    assert.ok(body.length <= 160, body);
  });

  it("formats BST times in local UK time, not UTC", () => {
    const start = DateTime.fromISO("2026-06-02T10:00:00", { zone: ZONE });
    const body = buildReminderSmsBody({
      treatmentLabel: "Face 21 — Lift",
      startLondon: start,
    });
    assert.match(body, /Tue 2 Jun at 10:00/);
    assert.doesNotMatch(body, /09:00/);
  });

  it("truncates long treatment names to stay near 160 characters", () => {
    const start = DateTime.fromISO("2026-12-08T14:30:00", { zone: ZONE });
    const body = buildReminderSmsBody({
      treatmentLabel:
        "Touch Skin 21 — Scars / post operation and a very long extra description",
      startLondon: start,
    });
    assert.ok(body.length <= 160, `${body.length}: ${body}`);
    assert.match(body, /07717 096809/);
  });
});

describe("phoneSkipReason", () => {
  it("detects missing and invalid numbers", () => {
    assert.equal(phoneSkipReason(null), "no_phone");
    assert.equal(phoneSkipReason("  "), "no_phone");
    assert.equal(phoneSkipReason("123"), "invalid_phone");
    assert.equal(phoneSkipReason("07712345678"), null);
  });
});

describe("treatmentLabelForReminder", () => {
  it("prefers custom names, then service — treatment", () => {
    assert.equal(
      treatmentLabelForReminder({
        id: "1",
        status: "confirmed",
        client_name: "A",
        client_phone: "07712345678",
        requested_date: "2026-12-08",
        requested_time: "14:30",
        custom_service_name: "Patch test",
        services: { name: "Cryo 21" },
        treatments: { name: "Fat freezing" },
      }),
      "Patch test",
    );
    assert.equal(
      treatmentLabelForReminder({
        id: "1",
        status: "confirmed",
        client_name: "A",
        client_phone: "07712345678",
        requested_date: "2026-12-08",
        requested_time: "14:30",
        custom_service_name: null,
        services: { name: "Cryo 21" },
        treatments: { name: "Fat freezing" },
      }),
      "Cryo 21 — Fat freezing",
    );
  });
});
