import LegalPage, {
  BulletList,
  Callout,
  EmailContactCard,
  QuickSummary,
  type LegalSectionData,
} from "@/components/LegalPage";
import TextLink from "@/components/TextLink";
import { CONTACT_EMAIL } from "@/lib/site";

const SECTIONS: LegalSectionData[] = [
  {
    title: "Our privacy commitment",
    body: (
      <p>
        Asetta is operated from Ontario, Canada. We respect your privacy and are committed to
        protecting your personal information in compliance with Canada's Personal Information
        Protection and Electronic Documents Act (PIPEDA) and applicable Ontario law. This policy
        explains how we collect, use, and protect your information.
      </p>
    ),
  },
  {
    title: "Information we collect",
    body: (
      <>
        <p>We collect only the information needed to run Asetta for you:</p>
        <BulletList
          items={[
            "Your name and email address, from sign-up or from your Google account",
            "The course outlines you upload and the messages about a course you paste: Google's Gemini AI reads their text. We then delete the files, and we never save the messages",
            "What your account holds: semesters, courses and their colors, assessments with their due dates, weights, statuses and marks, target grades, and notes",
            "Your reminder settings, the address reminders go to, your device's time zone (and the one before it, until you say which is your school's) and your school's time zone if you set it, so reminders arrive at about 9:30 AM where you are and due times stay right when you travel",
            "Your private calendar link and the calendar file made for it, if you turn it on",
            "When you signed up and when you last signed in",
            "On this website: analytics through Google Analytics, and what you send through the contact form",
          ]}
        />
      </>
    ),
  },
  {
    title: "How we use your information",
    body: (
      <>
        <p>We use your information only for the purposes you expect:</p>
        <BulletList
          items={[
            "Find the assessments in the outlines you upload, and the changes in the messages you paste, by sending their text to Google's Gemini AI",
            "Keep track of your assessments, deadlines and grades",
            "Send email notifications about upcoming deadlines (if you choose)",
            "Store and sync your academic data securely",
            "See how visitors use this website, so we can improve it",
            "Provide customer support when needed",
          ]}
        />
      </>
    ),
  },
  {
    title: "Your calendar link",
    body: (
      <>
        <p>
          The private calendar link is off unless you turn it on. When it is on, anyone who has the
          link can see your assessment names, courses, due dates and weights across every semester.
          Your marks, notes and statuses are never in it.
        </p>
        <p>
          When you add the link to a calendar service (Google, Microsoft or Apple, for example),
          that service fetches the calendar file and keeps its own copy under its own terms and
          privacy policy.
        </p>
        <p>
          Replacing the link, turning it off or deleting your account stops the link at once, though
          copies already fetched by a calendar app stay there until you remove the calendar in that
          app.
        </p>
      </>
    ),
  },
  {
    title: "AI processing",
    body: (
      <>
        <p>
          When you upload a course outline or paste a message about a course, we send its text to
          Google's Gemini AI, which finds the assessments in it. We don't send your name, your email
          address or anything else from your account, but whatever is written in the outline or
          message goes with it.
        </p>
        <p>
          We use Gemini's free plan. Under{" "}
          <TextLink href="https://aistudio.google.com/docs/terms">Google's terms</TextLink> for that
          plan:
        </p>
        <BulletList
          items={[
            "Google may use the text we send, and Gemini's answer, to provide, improve and develop its products and its AI",
            "People at Google may read the text and the answer. Google says it first separates them from our account with Google",
            "Personal, sensitive or confidential information shouldn't be sent",
          ]}
        />
        <Callout title="Before you upload or paste">
          <p>
            Remove personal details first, such as names, your student number or an instructor's
            phone number. We delete the file once it has been read, but we can't take back or delete
            the text Google has received.
          </p>
        </Callout>
        <p>
          If you don't want a text sent to Google, don't upload or paste it. You can add your
          assessments by hand instead, and everything else in Asetta works the same.
        </p>
        <Callout title="AI accuracy notice">
          <p>
            AI-extracted information may contain errors. Always verify important dates and details
            against your original documents.
          </p>
        </Callout>
      </>
    ),
  },
  {
    title: "Website analytics and tracking",
    body: (
      <>
        <p>
          We use Google Analytics 4 to understand how visitors use our website and improve our
          services:
        </p>
        <BulletList
          items={[
            "Page views, session duration, and navigation patterns",
            "Device type, browser, and general location (city/region level)",
            "Button clicks and form interactions on our marketing site",
            "Traffic sources (how you found our website)",
          ]}
        />

        <h3 className="pt-2 text-lg font-semibold text-ink">Cookies & tracking technologies</h3>
        <p>
          Google Analytics uses cookies and similar technologies to collect this information. These
          are small files stored on your device that help us:
        </p>
        <BulletList
          items={[
            "Distinguish between different visitors",
            "Remember your preferences for future visits",
            "Analyze site performance and user experience",
          ]}
        />

        <h3 className="pt-2 text-lg font-semibold text-ink">Your control over tracking</h3>
        <p>You can limit or turn off tracking in two ways:</p>
        <BulletList
          items={[
            "Use browser settings to block or delete cookies",
            <>
              Install the{" "}
              <TextLink href="https://tools.google.com/dlpage/gaoptout">
                Google Analytics Opt-out Browser Add-on
              </TextLink>
            </>,
          ]}
        />

        <p>
          The final grade calculator on this website works in your browser: the numbers you type are
          not sent to us or stored.
        </p>

        <Callout title="Legal basis for analytics">
          <p>
            We collect analytics data based on our legitimate interest in improving our website and
            services. This is permitted under GDPR Article 6(1)(f) and similar privacy laws. You can
            opt-out at any time using the methods above.
          </p>
        </Callout>
      </>
    ),
  },
  {
    title: "The contact form",
    body: (
      <p>
        When you write to us through the contact form, we receive your name, email address and
        message, along with your IP address and browser, which we use to limit abuse of the form. We
        use your address only to reply to you; sending a message is your consent to that reply.
      </p>
    ),
  },
  {
    title: "How we protect your data",
    body: (
      <>
        <p>We use industry-standard security measures to protect your information:</p>
        <BulletList
          items={[
            "Secure authentication through Firebase",
            "Encrypted data transmission and storage",
            "Google Cloud's secure infrastructure",
            "Regular security monitoring and updates",
          ]}
        />
        <p>
          If a data breach creates a real risk of significant harm to you, we will notify you and
          report the breach to the Privacy Commissioner of Canada, as required by PIPEDA.
        </p>
      </>
    ),
  },
  {
    title: "Where your data is stored",
    body: (
      <>
        <p>
          Your data is stored with our service providers (Google Firebase and Google Cloud), whose
          servers may be located outside of Canada, including in the United States. While your
          information is outside Canada, it is subject to the laws of those jurisdictions and may be
          accessible to the courts and authorities there. We use providers with strong contractual
          and technical safeguards, and by using Asetta you acknowledge this cross-border storage
          and processing.
        </p>
        <p>
          While you're signed in, the app also keeps a copy of your semesters, courses, assessments,
          marks, notes and settings in your browser, so a change you make without a connection isn't
          lost. Logging out or deleting your account removes the copy from that browser. If you
          delete your account, a copy on another device is removed the next time Asetta opens there
          with a connection. On a shared computer, log out when you finish.
        </p>
      </>
    ),
  },
  {
    title: "Your privacy rights",
    body: (
      <>
        <p>Under PIPEDA, you have the right to:</p>
        <BulletList
          items={[
            "Access and download your personal information",
            "Correct any inaccurate information",
            "Delete your account and all associated data",
            "Withdraw consent for data processing",
            "Opt-out of website analytics and tracking",
            "File complaints with the Privacy Commissioner of Canada",
          ]}
        />
        <Callout title="How to exercise your rights">
          <p>
            Delete your account yourself in Settings, under Account: everything is deleted at once.
            For anything else, email us at {CONTACT_EMAIL} with "Privacy Request" in the subject
            line. We'll respond within 30 days as required by law.
          </p>
        </Callout>
      </>
    ),
  },
  {
    title: "How long we keep your data",
    body: (
      <BulletList
        items={[
          "Academic data: kept while your account is active",
          "Calendar link and its file: kept until you replace the link, turn it off or delete your account",
          "Uploaded files: deleted as soon as they are read, and never kept longer than 24 hours",
          "Outline and message text sent to Google's Gemini AI: Google may keep it under its own terms, even after you delete your account",
          "Messages you paste: never saved by Asetta",
          "Account deletion: everything is deleted at once, from Settings (by email request, within 30 days)",
          "Usage analytics: anonymized after 2 years",
          "Google Analytics data: automatically deleted after 14 months",
        ]}
      />
    ),
  },
  {
    title: "Third-party services",
    body: (
      <>
        <p>We work with trusted services to provide our platform:</p>
        <BulletList
          items={[
            "Google Firebase for secure data storage and authentication",
            'Google Gemini AI, on its free plan, to read the text of the outlines you upload and messages you paste (see "AI processing")',
            "Email services for deadline notifications",
            "Google Analytics 4 for website analytics and user behavior insights",
          ]}
        />

        <h3 className="pt-2 text-lg font-semibold text-ink">Google Analytics data processing</h3>
        <p>Google Analytics processes your website interaction data under our instructions:</p>
        <BulletList
          items={[
            "Data is shared with Google for analytics processing only",
            "Google's data retention is set to 14 months for our account",
            "Data is anonymized and aggregated for reporting",
            <>
              Google's privacy policy applies:{" "}
              <TextLink href="https://policies.google.com/privacy">
                policies.google.com/privacy
              </TextLink>
            </>,
          ]}
        />
      </>
    ),
  },
  {
    title: "Privacy questions and complaints",
    body: (
      <>
        <p>
          For privacy questions, complaints, or to exercise your rights, contact our Privacy
          Officer:
        </p>
        <EmailContactCard email={CONTACT_EMAIL} caption="Privacy Officer, Asetta" />
        <Callout title="Privacy Commissioner of Canada">
          <p>If you're not satisfied with our response, you can file a complaint with:</p>
          <p>
            <strong>Privacy Commissioner of Canada</strong>
            <br />
            Phone: 1-800-282-1376
            <br />
            Website: www.priv.gc.ca
          </p>
        </Callout>
      </>
    ),
  },
];

export default function PrivacyPage() {
  return (
    <LegalPage
      metaTitle="Privacy policy | Asetta"
      path="/privacy"
      metaDescription="How Asetta collects, uses and protects your information, where it is stored, and the rights you have under Canadian privacy law (PIPEDA)."
      title="Privacy Policy"
      subtitle="How we collect, use, and protect your personal information."
      lastUpdated="December 27, 2026"
      sections={SECTIONS}
    >
      <QuickSummary
        entries={[
          {
            heading: "What we collect",
            text: "Name, email, your courses and assessments, reminder settings, website analytics",
          },
          {
            heading: "How we use it",
            text: "To track your deadlines and grades and send reminders. Outlines you upload and messages you paste are read by Google's Gemini AI, and Google may use their text to improve its products",
          },
          {
            heading: "Your rights",
            text: "Access, correct, delete data; opt-out of analytics; add assessments by hand to avoid AI",
          },
          {
            heading: "Security",
            text: "Encrypted storage, secure authentication, Google Cloud",
          },
        ]}
      />
    </LegalPage>
  );
}
