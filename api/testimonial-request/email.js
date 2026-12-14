// The email that asks someone for a testimonial (/api/testimonial-request).
// No network or Cosmos here, so the Emails tab can preview it.

const { shell, heading, p, small, button, buttons, lines } = require("../shared/email/ui");

const REASON = "Illona asked you for a few words about working with her.";
const ASK =
  "I'm gathering a few words from people I've worked with for my website. If you have a couple of minutes, I'd be grateful if you'd write something about what working with me was like.";
const AFTER =
  "It comes to me first, and nothing goes on the site until I've read it. If you'd rather not, or have a question, just reply to this email.";

/** { subject, html, text } for a request. Inputs are raw; the kit escapes them. */
function buildRequestEmail({ name, note, link }) {
  const greeting = `Hi ${name},`;
  const personal = note ? String(note).replace(/\r\n?/g, "\n") : "";
  const subject = "Would you write a few words about working with me?";
  const html = shell({
    preview: personal ? personal.slice(0, 120) : ASK.slice(0, 120),
    reason: REASON,
    body:
      heading({ eyebrow: "A favour to ask", title: subject, topic: "hello" }) +
      p(greeting) +
      (personal ? p(personal) : "") +
      p(ASK) +
      buttons(button({ href: link, label: "Write a few words" })) +
      p("Thank you,\nIllona") +
      small(AFTER),
  });
  const text = lines(
    greeting,
    personal,
    ASK,
    `Write a few words: ${link}`,
    "Thank you,\nIllona",
    AFTER,
  );
  return { subject, html, text };
}

module.exports = { buildRequestEmail };
