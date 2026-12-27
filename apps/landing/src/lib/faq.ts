// The questions students ask before they sign up. The FAQ page lists them and marks them up for
// search (FAQPage structured data), so the answers stay plain text.

export interface Faq {
  question: string;
  answer: string;
}

export interface FaqGroup {
  heading: string;
  faqs: Faq[];
}

export const FAQ_GROUPS: FaqGroup[] = [
  {
    heading: "The basics",
    faqs: [
      {
        question: "What is Asetta?",
        answer:
          "Asetta is a planner for university and college students. You upload your course outlines, it pulls out every assessment with its due date and weight, and then it keeps track of what's due, your marks, and what you need on the rest of each course.",
      },
      {
        question: "Is Asetta free?",
        answer: "Yes. Asetta is free for students, and there is no paid plan to upgrade to.",
      },
      {
        question: "Is Asetta open source?",
        answer:
          "Yes. The code is public on GitHub under the AGPL-3.0 license, so anyone can read it, report a problem or help improve it. There's a link at the bottom of every page.",
      },
      {
        question: "Who can use it?",
        answer:
          "Any post-secondary student who is 18 or older, at any school. You sign up with an email address or a Google account. Uploading course outlines and pasting messages for Asetta to read isn't offered in the European Economic Area, Switzerland, the United Kingdom or places where Google's Gemini isn't available. If you're in one of them, add your assessments by hand instead.",
      },
      {
        question: "Do I need to install an app?",
        answer:
          "No. Asetta runs in your browser on a laptop, a tablet or a phone, so there is nothing to install. Your courses are the same on every device you sign in on.",
      },
    ],
  },
  {
    heading: "Course outlines",
    faqs: [
      {
        question: "How does the course outline upload work?",
        answer:
          "Drop the outline's PDF into Asetta. Google's Gemini AI reads it and finds each assessment with its due date, time and weight, and Asetta adds them to the course for you to check.",
      },
      {
        question: "What if it reads something wrong?",
        answer:
          'Every name, date, time and weight it finds can be changed, right in the list. When a date is missing, written as TBA, or could be read two ways, the assessment is flagged with "Check the due date" instead of being guessed.',
      },
      {
        question: "What if my professor changes a date or a weight?",
        answer:
          "Open the course and choose \"Update from outline\". Upload the new PDF or paste the message, and Asetta shows what's different. Nothing changes until you've ticked it, and one Undo takes it back.",
      },
      {
        question: "Do you keep my course outline?",
        answer:
          "No. We delete the file once it has been read, and keep only its name and the assessments found in it. Google's Gemini AI does the reading, on its free plan, so Google may keep the outline's text, have people read it and use it to improve its products. Remove personal details before you upload. The same goes for a message you paste, except that we never save it at all.",
      },
      {
        question: "Can I add assessments by hand?",
        answer:
          "Yes, and you never have to upload an outline. Add one at a time from the Add page, or click any day in the calendar to add something due that day.",
      },
    ],
  },
  {
    heading: "Grades and deadlines",
    faqs: [
      {
        question: "How does Asetta work out my grade?",
        answer:
          "Your current grade is the weighted average of the assessments you have a mark for. Set a target for the course and Asetta shows the average you need on everything still to come to reach it. Bonus work only adds to your grade, so skipping it costs nothing. If only your best marks count, such as the best 8 of 10 quizzes, group them and Asetta leaves out the rest.",
      },
      {
        question: "Does it send reminders?",
        answer:
          "Yes, by email if you turn them on: at about 9:30 AM in your time zone, from 1 to 30 days before something is due, whichever you choose.",
      },
      {
        question: "Can I see my deadlines in Google Calendar or Outlook?",
        answer:
          "Yes. You can create a private calendar link that covers every semester and subscribe to it in Google Calendar, Outlook or Apple Calendar. Changes you make in Asetta show up there on their own, though it can take a day or more. Anyone with the link can see your deadlines, so keep it private; you can replace it or turn it off at any time. You can also export one semester as a file.",
      },
      {
        question: "Can I keep more than one semester?",
        answer:
          "Yes. Each semester keeps its own courses, assessments and grades, and past semesters stay there when a new one starts.",
      },
    ],
  },
  {
    heading: "Your account and data",
    faqs: [
      {
        question: "Where is my data stored?",
        answer:
          "With Google Firebase and Google Cloud, whose servers may be outside Canada, including in the United States. The privacy policy has the details.",
      },
      {
        question: "How do I delete my account?",
        answer:
          "In Settings, under Account, choose Delete account. You confirm it's you, and your semesters, courses, marks, notes and reminders are deleted at once, along with the account. It can't be undone.",
      },
    ],
  },
];

export const ALL_FAQS = FAQ_GROUPS.flatMap((group) => group.faqs);
