-- 24h appointment reminder SMS. Run once in Supabase SQL Editor.
-- Safe to re-run. Does not change existing reminder_email_sent_at rows.

alter table public.bookings
  add column if not exists reminder_sms_sent_at timestamptz,
  add column if not exists reminder_sms_for_start timestamptz;

comment on column public.bookings.reminder_sms_sent_at is
  'When the ~24h client reminder SMS was sent.';
comment on column public.bookings.reminder_sms_for_start is
  'Appointment start (timestamptz) the SMS reminder was sent for. Cleared/mismatched after reschedule so a new reminder can send.';
