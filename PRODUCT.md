# Product

Product context for both apps. It holds product facts only; the platform's UI rules are in
`apps/web/standards.md`, the marketing site's in `apps/landing/CLAUDE.md`.

## Platform

web

## Users

Post-secondary students (university and college). Outline upload isn't offered in the EEA,
Switzerland, the UK or places without Gemini (the marketing site's terms say so); students there add
assessments by hand. A student takes several courses a term, each with a course outline (syllabus)
that lists the assessments, their due dates and their weights. Their job: know what is due next,
never miss a deadline, and know where their grade
stands and what they need on what is left.

They set up a term on a laptop (uploading outlines, correcting what was extracted, writing notes)
and check on a phone (what is due this week, a grade after a mark comes back). Both devices matter
equally; the phone is where the quick checks happen.

## Product Purpose

Asetta turns course outlines into an organized assessment tracker. A student uploads their
outlines, AI (Google Gemini) extracts every assessment with its due date and weight, and the
student tracks status, marks, notes and deadlines per course and per semester. Success is a
student who never misses a deadline and always knows their standing, without copying anything by
hand.

## Positioning

Free for students. Setup is an upload, not data entry: the outline does the work. The marketing
site sells it; the platform is a daily tool students open many times a term.

## Operating Context

- Terms of about four months, several courses each; students keep past semesters.
- Outlines arrive as PDFs at the start of term; extraction can be wrong, so every extracted value
  is editable and a date the AI could not read is flagged for review.
- Reminders arrive by email at about 9:30 AM in the student's time zone; deadlines can be exported
  as an ICS file or subscribed to with a private calendar link in Google Calendar, Outlook and
  Apple Calendar.
- Due times are read in the school's time zone once the student sets it.
- Students use Windows and macOS laptops and iOS and Android phones.

## Capabilities and Constraints

- Platform (`apps/web`, app.asetta.me): sign up and sign in (email and password, Google), onboarding,
  semesters, upload and extraction (up to 20 outlines a day per account), assessments (status:
  Not started, In progress, Submitted, Missed), courses with a color each, a calendar with ICS
  export and a private calendar link across every semester, a grade calculator with a target grade
  (bonus work only adds, and a best-of group counts only its best marks), rich-text notes per
  assessment, email
  reminders, Settings, a light, dark or system theme in one of eight colors, and deleting the
  account from Settings.
- Marketing site (`apps/landing`, asetta.me): home, features, a free final grade calculator,
  FAQ, about, contact, privacy and terms; every sign-up and login goes to the platform. Light
  theme only.
- Open source under AGPL-3.0; the name, logo and icons are reserved (`README.md`, "License").
- Operated from Ontario, Canada (PIPEDA); for post-secondary students, 18 or older.

## Brand Commitments

- Name: Asetta. Tagline: "Know what's due. Know what you need." (the only slogan).
- Amber is the brand color: the logo, the emails, the marketing site and the platform's default. A
  student can give the platform another color (Settings, Display).
- Voice: plain, direct English in sentence case, no exclamation marks in UI copy, no em dashes, no
  emoji, no salesy qualifiers (root `CLAUDE.md`, "Writing").

## Evidence on Hand

- Product screenshots: `apps/landing/public/images/product/`, captures of the platform with a
  sample term (made-up courses and marks, labeled as such on the site); `public/og.png` the link
  preview. How to retake them: `docs/ops.md`, "Marketing screenshots".
- The logo: `apps/landing/public/images/Asetta_Logo.svg`.
- No testimonials, user counts, press or university partnerships exist. Never invent them.

## Product Principles

- The outline does the work: anything a student would otherwise type is extracted, then easy to
  correct.
- What is due next is never more than a glance away, on any device.
- Calm over loud: a tool opened daily stays quiet; the marketing site may persuade, the platform
  never sells.
- Trust the numbers: grades, weights and dates are shown exactly, and anything uncertain is
  flagged, never guessed silently.

## Accessibility & Inclusion

WCAG 2.2 AA on every screen of both apps: contrast, keyboard use, screen
readers, target size and reduced motion.
