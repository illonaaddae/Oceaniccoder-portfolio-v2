export interface FAQItem {
  question: string;
  answer: string;
}

export const faqItems: FAQItem[] = [
  {
    question: "What's included in the revision rounds?",
    answer:
      "Each round covers your feedback on the design, content or how things work, within the agreed scope. Each package lists its number of rounds. New features or a change of scope are quoted separately before any work starts.",
  },
  {
    question: "How does the payment process work?",
    answer:
      "Usually a 60% deposit to start and the remaining 40% on delivery, before the final files, source code and logins are handed over. Larger projects can be split into milestone payments. Each payment is invoiced separately and is due within 7 days, by card, mobile money or bank transfer.",
  },
  {
    question: "Do you offer ongoing maintenance?",
    answer:
      "Yes. Any defect found after launch is fixed at no cost during the free period set out in your quote. After that there are two monthly plans: Care (GHS\u00a0400/month) covers security and dependency updates, uptime monitoring, a monthly backups check and up to 3 hours of changes a month. Care Plus (GHS\u00a0900/month) adds up to 8 hours of changes and small features, a response within 1 working day and a monthly performance report. Plans can be tailored to your project.",
  },
  {
    question: "Can I upgrade my package later?",
    answer:
      "Yes. You can add features or move to a bigger package at any point. Anything beyond the agreed scope gets its own quote, so you know the cost before work starts.",
  },
  {
    question: "What technologies do you work with?",
    answer:
      "React, Next.js, TypeScript and Tailwind CSS on the front end; Node.js and Python (FastAPI) on the server; PostgreSQL and MongoDB for data; and Azure, AWS, Google Cloud or Vercel for hosting. Mobile apps are built with React Native or Flutter.",
  },
  {
    question: "Do you provide source code?",
    answer:
      "Yes. Once the final payment is made, you receive the full source code, files and logins for everything built for your project. Third-party costs such as domains, hosting and paid services are billed to you directly unless your quote includes them.",
  },
  {
    question: "What if I need something custom?",
    answer:
      "If your needs don't fit these packages, book a call or send an inquiry. You'll get a tailored quote with the scope, timeline and payment stages laid out.",
  },
  {
    question: "How do we communicate during the project?",
    answer:
      "By email and video calls on Google Meet or Zoom, which you can book straight from this site. Quotes, invoices and receipts come to you as secure links. You work with me directly throughout the project.",
  },
];
