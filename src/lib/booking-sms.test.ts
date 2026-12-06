import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildSmsBody,
  getTwilioConfig,
  sendTwilioSms,
  twilioMessageParams,
} from "./booking-sms";

describe("buildSmsBody", () => {
  const booking = {
    client_name: "Amelia Hart",
    requested_date: "2026-12-08",
    requested_time: "14:30:00",
    status: "confirmed" as const,
  };

  it("writes a confirmation for confirmed bookings", () => {
    const body = buildSmsBody(booking, "created", "Cryo 21 — Fat freezing");
    assert.match(body, /Hi Amelia/);
    assert.match(body, /confirmed for 2026-12-08 at 14:30/);
    assert.match(body, /Cryo 21 — Fat freezing/);
  });

  it("writes an update message", () => {
    const body = buildSmsBody(booking, "updated", "Face 21");
    assert.match(body, /updated to 2026-12-08 at 14:30/);
  });
});

describe("getTwilioConfig", () => {
  const original = { ...process.env };

  function restore() {
    for (const key of Object.keys(process.env)) {
      if (!(key in original)) delete process.env[key];
    }
    Object.assign(process.env, original);
  }

  it("requires SID, token, and a from number or messaging service", () => {
    try {
      process.env.TWILIO_ACCOUNT_SID = "ACxxx";
      process.env.TWILIO_AUTH_TOKEN = "token";
      delete process.env.TWILIO_FROM_NUMBER;
      delete process.env.TWILIO_PHONE_NUMBER;
      delete process.env.TWILIO_MESSAGING_SERVICE_SID;
      assert.equal(getTwilioConfig(), null);

      process.env.TWILIO_FROM_NUMBER = "+447700900123";
      assert.deepEqual(getTwilioConfig(), {
        accountSid: "ACxxx",
        authToken: "token",
        from: "+447700900123",
      });

      delete process.env.TWILIO_FROM_NUMBER;
      process.env.TWILIO_MESSAGING_SERVICE_SID = "MGxxx";
      assert.equal(getTwilioConfig()?.messagingServiceSid, "MGxxx");
    } finally {
      restore();
    }
  });
});

describe("twilioMessageParams", () => {
  it("prefers MessagingServiceSid over From when both are set", () => {
    const params = twilioMessageParams({
      to: "+447712345678",
      body: "hello",
      config: {
        accountSid: "AC",
        authToken: "tok",
        from: "+447700900123",
        messagingServiceSid: "MG123",
      },
    });
    assert.equal(params.get("To"), "+447712345678");
    assert.equal(params.get("MessagingServiceSid"), "MG123");
    assert.equal(params.get("From"), null);
  });

  it("uses From when no messaging service is configured", () => {
    const params = twilioMessageParams({
      to: "+447712345678",
      body: "hello",
      config: {
        accountSid: "AC",
        authToken: "tok",
        from: "+447700900123",
      },
    });
    assert.equal(params.get("From"), "+447700900123");
    assert.equal(params.get("MessagingServiceSid"), null);
  });
});

describe("sendTwilioSms", () => {
  it("returns Twilio error text without throwing", async () => {
    const fetchImpl: typeof fetch = async () =>
      new Response("Invalid 'To'", { status: 400 });
    const result = await sendTwilioSms({
      to: "+447712345678",
      body: "hello",
      config: {
        accountSid: "AC",
        authToken: "tok",
        from: "+447700900123",
      },
      fetchImpl,
    });
    assert.equal(result.ok, false);
    assert.match(result.error ?? "", /Twilio 400/);
  });

  it("succeeds on HTTP 201", async () => {
    const fetchImpl: typeof fetch = async () =>
      new Response("{}", { status: 201 });
    const result = await sendTwilioSms({
      to: "+447712345678",
      body: "hello",
      config: {
        accountSid: "AC",
        authToken: "tok",
        from: "+447700900123",
      },
      fetchImpl,
    });
    assert.equal(result.ok, true);
  });
});
