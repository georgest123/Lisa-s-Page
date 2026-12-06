-- Day-before appointment reminder emails. Run once in Supabase SQL Editor.
-- For 24h SMS reminders, also run add_booking_sms_reminders.sql.

alter table public.bookings
  add column if not exists reminder_email_sent_at timestamptz;
