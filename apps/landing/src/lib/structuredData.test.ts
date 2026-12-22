import { describe, expect, it } from "vitest";
import { SITE_NAME, SITE_URL } from "./site";
import { breadcrumbs, faqPage } from "./structuredData";

describe("breadcrumbs", () => {
  it("builds a two-step breadcrumb list anchored at SITE_URL", () => {
    const data = breadcrumbs("FAQ", "/faq");

    expect(data["@type"]).toBe("BreadcrumbList");
    expect(data.itemListElement).toEqual([
      { "@type": "ListItem", position: 1, name: SITE_NAME, item: SITE_URL },
      { "@type": "ListItem", position: 2, name: "FAQ", item: `${SITE_URL}/faq` },
    ]);
  });
});

describe("faqPage", () => {
  it("keeps the order and maps each question and answer", () => {
    const data = faqPage([
      { question: "Is it free?", answer: "Yes, free for students." },
      { question: "Does it need an account?", answer: "Not for the calculator." },
    ]);

    expect(data["@type"]).toBe("FAQPage");
    expect(data.mainEntity).toEqual([
      {
        "@type": "Question",
        name: "Is it free?",
        acceptedAnswer: { "@type": "Answer", text: "Yes, free for students." },
      },
      {
        "@type": "Question",
        name: "Does it need an account?",
        acceptedAnswer: { "@type": "Answer", text: "Not for the calculator." },
      },
    ]);
  });
});
