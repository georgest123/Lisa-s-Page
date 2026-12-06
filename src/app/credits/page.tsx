import type { Metadata } from "next";
import Link from "next/link";

const CONTACT_EMAIL = "georgestaicu37@gmail.com";

export const metadata: Metadata = {
  title: "About this website | George Staicu",
  description:
    "Features and integrations built for L'Beau Clinique — marketing site, booking, admin scheduling studio, deposits, reminders, and calendar sync.",
};

export default function CreditsPage() {
  return (
    <main className="min-h-screen bg-[#f6f0e7] px-6 py-16 text-[#2a211b] md:px-10">
      <div className="mx-auto max-w-3xl">
        <p className="text-xs font-semibold uppercase tracking-[0.28em] text-[#9b7a45]">
          Built for L&apos;Beau Clinique
        </p>
        <h1 className="mt-4 text-4xl font-semibold tracking-[-0.04em] md:text-5xl">
          This website &amp; scheduling studio
        </h1>
        <p className="mt-6 text-lg leading-relaxed text-[#776b5f]">
          I&apos;m{" "}
          <span className="font-semibold text-[#2a211b]">George Staicu</span>.
          Reach me at{" "}
          <a
            href={`mailto:${CONTACT_EMAIL}`}
            className="font-semibold text-[#6f5638] underline underline-offset-[3px] decoration-[#b9945b]/70 transition hover:text-[#2a211b]"
          >
            {CONTACT_EMAIL}
          </a>
          . Below is what was designed and engineered end-to-end for this clinic
          — a modern public presence plus a full operational backend clients and
          staff use every day.
        </p>

        <section className="mt-14 space-y-10">
          <div>
            <h2 className="text-xl font-semibold text-[#17130f]">
              Marketing &amp; brand experience
            </h2>
            <ul className="mt-4 list-disc space-y-2 pl-5 text-[#5c4f42] marker:text-[#9b7a45]">
              <li>
                Custom Next.js front end with a cohesive beauty-clinic aesthetic,
                responsive layout, and imagery-led service tiles with expandable
                detail.
              </li>
              <li>
                Live content from Supabase — services, treatments, pricing labels,
                durations, and photos managed without redeploying the site.
              </li>
              <li>
                Opening hours on the homepage stay in sync with the admin
                availability editor; editable client policies; brochure page with
                QR download for print and sharing.
              </li>
            </ul>
          </div>

          <div>
            <h2 className="text-xl font-semibold text-[#17130f]">
              Scheduling studio (admin)
            </h2>
            <ul className="mt-4 list-disc space-y-2 pl-5 text-[#5c4f42] marker:text-[#9b7a45]">
              <li>
                Secure login via email OTP for the clinic admin address.
              </li>
              <li>
                Full CRUD for services and per-treatment areas — names,
                durations, prices, imagery, and ordering.
              </li>
              <li>
                Weekly availability editor with saved hours per weekday.
              </li>
              <li>
                Visual weekly calendar with hover details; click to edit; add from
                empty slots; overlapping appointments shown side by side.
              </li>
              <li>
                Edit existing bookings; create catalogue or custom appointments
                (freeform name + duration); optional intentional overlap when
                needed.
              </li>
              <li>
                Bookings list with status workflow and safe delete; Policies CMS
                for the public homepage.
              </li>
            </ul>
          </div>

          <div>
            <h2 className="text-xl font-semibold text-[#17130f]">
              Public booking &amp; notifications
            </h2>
            <ul className="mt-4 list-disc space-y-2 pl-5 text-[#5c4f42] marker:text-[#9b7a45]">
              <li>
                Instant booking flow with slots that respect treatment length and
                configurable buffer time — clients cannot double-book.
              </li>
              <li>
                £25 Stripe Checkout deposits; booking confirms after successful
                payment (webhook + deposit-return backup).
              </li>
              <li>
                Confirmation emails via Resend (client + clinic); SMS confirmation
                via Twilio when a phone number is provided.
              </li>
              <li>
                Automatic SMS reminder ~24 hours before a confirmed appointment
                (hourly scheduled job, UK time); day-before reminder emails as well.
              </li>
              <li>
                Calendar artefacts: .ics download and Google Calendar links;
                optional Google Calendar API sync to the clinic calendar.
              </li>
            </ul>
          </div>

          <div>
            <h2 className="text-xl font-semibold text-[#17130f]">
              Platform &amp; reliability
            </h2>
            <ul className="mt-4 list-disc space-y-2 pl-5 text-[#5c4f42] marker:text-[#9b7a45]">
              <li>
                Supabase (PostgreSQL, Auth, Row Level Security, Storage) for data
                integrity and safe admin vs public access.
              </li>
              <li>
                Deployed on Vercel with continuous delivery, environment-backed
                integrations (Resend, Stripe, Twilio, Google Calendar), and
                production-ready domain hosting.
              </li>
            </ul>
          </div>
        </section>

        <p className="mt-14 text-sm leading-relaxed text-[#776b5f]">
          Interested in something similar for your business? Email{" "}
          <a
            href={`mailto:${CONTACT_EMAIL}`}
            className="font-semibold text-[#6f5638] underline underline-offset-2 hover:text-[#2a211b]"
          >
            {CONTACT_EMAIL}
          </a>
          .
        </p>

        <Link
          href="/"
          className="mt-10 inline-flex rounded-full border border-[#dfcfb9] bg-[#fffaf2]/80 px-6 py-3 text-sm font-semibold text-[#6f5638] transition hover:border-[#b9945b]"
        >
          Back to L&apos;Beau Clinique
        </Link>
      </div>
    </main>
  );
}
