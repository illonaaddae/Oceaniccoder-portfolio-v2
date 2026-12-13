import type { LegalSection, LegalUi } from "../legal/legalUi";

/**
 * Public privacy notice. Every statement here describes what the code does
 * today; check the matching code before changing a claim, and update this text
 * (and PRIVACY_LAST_UPDATED) when data handling changes. Rendered by the live
 * page at /privacy and by the redesign.
 *
 * TODO(OC-0): when lead attribution ships (first-visit source kept in the
 * browser for 30 days and sent with forms), describe it under "Forms".
 */

export const PRIVACY_LAST_UPDATED = "13 December 2026";
export const PRIVACY_LAST_UPDATED_ISO = "2026-12-13";
export const PRIVACY_TITLE = "Privacy notice";
export const PRIVACY_LEAD =
  "This page explains what oceaniccoder.dev collects, why, who helps us handle it and what you can ask us to do with it. The short version: we set a sign-in cookie for each quote, invoice or receipt you open, and a visitor cookie when you read the blog so each reader is counted once; Paystack sets its own cookies only when you open its checkout to pay; there are no tracking or advertising cookies, and we only keep what we need to answer you and run the business.";

const S = {
  whoWeAre: { id: "who-we-are", title: "Who we are" },
  visiting: { id: "visiting", title: "When you visit the site" },
  forms: { id: "forms", title: "Forms you fill in" },
  quotesPayments: { id: "quotes-payments", title: "Quotes and payments" },
  email: { id: "email", title: "Emails and text messages" },
  chat: { id: "chat", title: "Chat assistant" },
  blog: { id: "blog", title: "Blog reads and reactions" },
  processors: { id: "processors", title: "Where your data is stored and who processes it" },
  rights: { id: "rights", title: "How long we keep data, and your rights" },
  changes: { id: "changes", title: "Changes to this notice" },
} satisfies Record<string, LegalSection>;

export const PRIVACY_SECTIONS: LegalSection[] = Object.values(S);

export function PrivacyBody({ ui }: { ui: LegalUi }) {
  const { Section, SubHeading, List, Strong, EmailLink, Updated } = ui;
  return (
    <>
      <Section {...S.whoWeAre}>
        <p>
          This site is run by Illona Addae, trading as OceanicCoder, based in Ghana. For anything
          about your data, email <EmailLink />.
        </p>
      </Section>

      <Section {...S.visiting}>
        <p>
          We count visits with our own simple analytics, which run on our own servers. For each page
          you view, we record:
        </p>
        <List>
          <li>
            the page, by its path only (for example /blog), never anything after it in the link
          </li>
          <li>
            the website that sent you, by its name only (for example linkedin.com), not the full
            address
          </li>
          <li>campaign tags in the link you followed, if any: source, medium and campaign</li>
          <li>your device type (mobile, tablet or desktop), browser family and operating system</li>
          <li>your browser&apos;s language setting</li>
          <li>an approximate country, worked out from your device&apos;s time zone</li>
          <li>how long you stayed on the page</li>
        </List>

        <SubHeading>What we don&apos;t do</SubHeading>
        <List>
          <li>
            We use no tracking or advertising cookies. The only cookies we set are the quote,
            invoice and receipt sign-in cookies described under &quot;Quotes and payments&quot;, and
            the blog visitor cookie described under &quot;Blog reads and reactions&quot;. When you
            pay, Paystack&apos;s checkout sets its own cookies.
          </li>
          <li>
            We don&apos;t store your IP address or your browser&apos;s full identifying string. Our
            server uses them briefly, in memory only, to make the daily code described below and to
            block floods of requests, and never saves them.
          </li>
          <li>We don&apos;t track you across other websites.</li>
          <li>We use no third-party analytics or advertising trackers.</li>
        </List>

        <SubHeading>How visitors are counted</SubHeading>
        <p>
          To count visitors without knowing who they are, our server makes an anonymous code from
          your connection details and a random secret that changes every day. Each day&apos;s secret
          is deleted after 48 hours, so nobody, us included, can link the codes from different days
          or trace one back to you.
        </p>
        <p>
          To group the pages you view in one visit, the site keeps a random session id in your
          browser&apos;s session storage. It starts again after 30 minutes without activity and is
          cleared when you close the tab.
        </p>

        <SubHeading>Pages we never record</SubHeading>
        <p>
          Private links we send to clients (quotes, payment pages and receipts) and admin pages are
          never recorded.
        </p>

        <SubHeading>Do Not Track and Global Privacy Control</SubHeading>
        <p>
          If your browser sends a Do Not Track or Global Privacy Control signal, we honour it fully:
          we count nothing at all, not even anonymously. No page views are sent, your visit
          isn&apos;t added to the site&apos;s visit count and your blog reads aren&apos;t counted. A
          like or dislike you choose to give is still saved, with the cookie it needs (see
          &quot;Blog reads and reactions&quot;).
        </p>

        <SubHeading>How long we keep it</SubHeading>
        <p>Page-view records are deleted automatically after 90 days.</p>

        <SubHeading>Other things kept in your browser</SubHeading>
        <p>
          The site also uses your browser&apos;s local storage for your light or dark theme choice,
          whether you have seen the intro animation or closed a banner, and a cached list of home
          page images. When we email you a code to open a quote, an invoice or a receipt, the page
          keeps a temporary reference to that code in session storage until you enter it or close
          the tab. None of these leave your device except that reference, which is sent back with
          the code.
        </p>
      </Section>

      <Section {...S.forms}>
        <p>
          Apart from the spam check below, we only receive what you type into a form, and use it for
          the reason given.
        </p>
        <p>
          To block spam, the contact, booking, inquiry, comment, testimonial and newsletter forms
          use Cloudflare Turnstile, and so does the chat assistant. Before you send one of these
          forms, or when the chat assistant asks for the check, your browser loads Turnstile from
          Cloudflare, which sees your IP address and checks details about your browser and device to
          tell people from bots. When you send a form or start a chat, our server sends the result
          and your IP address to Cloudflare to confirm it. Our server also uses your IP address in
          memory to limit how many contact-message alerts and newsletter sign-ups one address can
          trigger, and never saves it.
        </p>
        <List>
          <li>
            <Strong>Contact:</Strong> your name, email, subject and message, so we can reply to the
            address you gave. We save them and email them to ourselves through Resend. We don&apos;t
            send you anything automatically.
          </li>
          <li>
            <Strong>Booking a call:</Strong> your name, email, phone number (optional), meeting
            type, date, time, time zone, preferred platform and an optional message. We use them to
            set up the call: a Google Calendar event that invites your email address, a Google Meet
            or Zoom link, and a confirmation email.
          </li>
          <li>
            <Strong>Project inquiry:</Strong> your name, email, phone number (optional), preferred
            way to be contacted, project type, description, features, timeline, budget range, notes,
            and whether you need a logo, domain or hosting. We use them to prepare a quote. We also
            get a text message alert with your name and project type.
          </li>
          <li>
            <Strong>Blog comments:</Strong> your name, an optional email and your comment. Your name
            and comment are shown publicly on the post. Your email is never shown publicly or sent
            to other visitors; we use it only if we need to reply to you.
          </li>
          <li>
            <Strong>Testimonials:</Strong> your name, role, company (optional), testimonial text and
            an optional photo. Submitted testimonials and photos stay off the site until we approve
            them.
          </li>
          <li>
            <Strong>Newsletter:</Strong> your email address only, so we can send you new posts.
          </li>
        </List>
      </Section>

      <Section {...S.quotesPayments}>
        <p>
          When you open a quote in a new browser, we email a 6-digit code to the address on the
          quote. Once you enter it, or open the quote from our email, a sign-in cookie keeps that
          browser signed in to that quote for 30 days. It is used only for that and is needed for
          the page to work, so we don&apos;t ask for consent to set it; it stops working early if
          the quote is revised or its link is replaced. Your IP address is used in memory to limit
          how often codes can be asked for or tried, and is never saved. Records of code requests
          and code entries are deleted within two days; counts of wrong codes are kept until the
          quote is revised or its link is replaced. A used sign-in link leaves a random marker, kept
          for up to 47 days so the link can&apos;t be used twice; it holds nothing about you except
          when the link was used.
        </p>
        <p>
          Invoice payment pages work the same way. When you open one in a new browser, we send a
          6-digit code to the email address on the invoice; once you enter it, or open the page from
          the link in a recent invoice email, a sign-in cookie keeps that browser signed in to that
          invoice for 30 days. It is used only for that and is needed for the page to work, so we
          don&apos;t ask for consent to set it; it stops working early if we reset access to the
          invoice or its email address changes. Your IP address is used the same way, in memory
          only, to limit how often codes can be asked for or tried. We keep the same records for the
          same time: code request and entry records within two days, wrong-code counts until access
          to the invoice is reset, and used sign-in link markers for up to 47 days.
        </p>
        <p>
          Receipt pages work the same way too. A browser already signed in to the quote opens its
          receipts straight away; otherwise we send a 6-digit code to the email address on the
          quote, and once you enter it, or open the receipt from a recent receipt email, a sign-in
          cookie keeps that browser signed in to that receipt for 30 days. It is used only for that
          and is needed for the page to work, so we don&apos;t ask for consent to set it; it stops
          working early if the quote is revised, its link is replaced or its email address changes.
          Codes and wrong-code counts for receipts are the quote&apos;s, kept for the same time.
        </p>
        <p>
          When you accept a quote, we keep a record of the agreement: the name you type, the time, a
          one-way scrambled (hashed) copy of your IP address, your browser&apos;s identifying string
          and a copy of what you accepted.
        </p>
        <p>
          Card, mobile money and Apple Pay payments are handled by Paystack. The details you enter
          in Paystack&apos;s checkout go to Paystack; we never see your card or mobile money
          details. We keep your name, email, the amount and currency, the Paystack reference, the
          payment method (and the mobile money network, if used), the invoice number and the date
          paid. If you pay by bank transfer, no payment provider is involved.
        </p>
        <p>
          Paystack&apos;s checkout loads from Paystack only when you choose to pay, either in a
          window on our page or on Paystack&apos;s own site. Paystack, and Cloudflare, which
          protects Paystack&apos;s servers, set their own cookies when it opens; Paystack&apos;s
          privacy policy covers them.
        </p>
      </Section>

      <Section {...S.email}>
        <p>
          Our emails (replies, booking confirmations, quotes, invoices, receipts, one-time access
          codes, the newsletter, and the alerts of new messages we send to ourselves) are sent
          through Resend, which also holds the newsletter mailing list. We don&apos;t track whether
          you open our emails or click the links in them. You can unsubscribe from the newsletter at
          any time with the unsubscribe link at the bottom of each newsletter, or by emailing{" "}
          <EmailLink />.
        </p>
        <p>
          If you give us a phone number with an invoice, we may send you a text message when the
          invoice is sent. Text messages go through Africa&apos;s Talking.
        </p>
      </Section>

      <Section {...S.chat}>
        {/* Draft wording: Illona to review (not legal advice). */}
        <p>
          The chat assistant sends what you type, through our server, to OpenAI to write a reply.
          Only the latest 12 messages of the conversation are sent, each cut to 1,000 characters. We
          don&apos;t store chat conversations: no conversation text is kept on our side, and they
          stay in this browser tab until you close the tab or clear it. Our server counts the daily
          total of questions asked, and briefly limits how many questions one connection can send
          per minute (that count is kept in memory, not stored). Please don&apos;t share anything
          sensitive in the chat.
        </p>
      </Section>

      <Section {...S.blog}>
        <p>
          When you open a blog post, our server sets a cookie named __Secure-oc_visitor. It holds a
          random visitor id, signed so it can&apos;t be forged, and lets us count each reader of a
          post once (as well as the total number of reads) and remember your like or dislike so you
          can change it. It lasts one year, your browser sends it only to our view and reaction
          counters, and scripts on the page can&apos;t read it. It isn&apos;t linked to your name or
          email. Older versions of the site kept this id in your browser&apos;s local storage; if it
          is still there, it is sent once so you keep your earlier reaction.
        </p>
        <p>
          If your browser sends Do Not Track or Global Privacy Control, we don&apos;t count your
          reads and don&apos;t set the cookie when you read. It is set only if you like or dislike a
          post, because we need it to let you change that later. Clearing this site&apos;s cookies
          in your browser removes it.
        </p>
      </Section>

      <Section {...S.processors}>
        <p>
          Your data is stored with Microsoft Azure. What you send through the site&apos;s forms
          (messages, bookings, inquiries, comments and testimonials), blog read and reaction counts,
          quotes, invoices, payment records and page-view records are kept in Azure Cosmos DB in its
          Central US region, in the United States. The site&apos;s images and uploaded photos are
          kept in Azure Blob Storage in its West Europe region, in the Netherlands. This data used
          to be stored with Appwrite in Frankfurt, Germany. We still hold that copy there until we
          delete it, which we will do once we have checked the move.
        </p>
        <List>
          <li>
            <Strong>Microsoft Azure</Strong> hosts the site on its global network, runs our server
            code in its Central US region, and stores the data described above.
          </li>
          <li>
            <Strong>Cloudflare</Strong> runs the spam check (Turnstile) on the site&apos;s forms.
          </li>
          <li>
            <Strong>Paystack</Strong> processes payments.
          </li>
          <li>
            <Strong>Resend</Strong> sends our emails and holds the newsletter list.
          </li>
          <li>
            <Strong>OpenAI</Strong> writes the chat assistant&apos;s replies.
          </li>
          <li>
            <Strong>Google</Strong> provides Calendar and Meet for bookings. The site&apos;s pages
            use fonts served from our own host. The dashboard and our emails load their fonts from
            Google Fonts, so an email app that shows web fonts contacts Google when you open one of
            our emails.
          </li>
          <li>
            <Strong>Zoom</Strong> hosts the call if you pick Zoom when booking.
          </li>
          <li>
            <Strong>Africa&apos;s Talking</Strong> sends text messages.
          </li>
          <li>
            <Strong>YouTube and Loom</Strong> serve the demo videos on some project pages. YouTube
            videos use its privacy-enhanced mode (youtube-nocookie.com).
          </li>
        </List>
        <p>
          Every provider listed here can handle your data outside Ghana. Until the old copy is
          deleted, Appwrite holds some of it in Germany. Microsoft Azure stores it in the United
          States and the Netherlands. Cloudflare, Resend, OpenAI, Google, YouTube, Loom and Zoom are
          based in the United States, Paystack in Nigeria and Africa&apos;s Talking in Kenya. Email{" "}
          <EmailLink /> to ask how these transfers are protected.
        </p>
      </Section>

      <Section {...S.rights}>
        <List>
          <li>Page-view records: 90 days, then deleted automatically.</li>
          <li>Newsletter address: until you unsubscribe.</li>
          <li>
            Messages, bookings, inquiries, quotes, comments and testimonials: as long as we need
            them to work with you and keep our records. They are not deleted automatically; ask us
            and we will delete them.
          </li>
          <li>Payment records: kept as business records.</li>
        </List>
        <p>
          Under Ghana&apos;s Data Protection Act, 2012 (Act 843), you can ask us to tell you what we
          hold about you and give you a copy, correct it, delete it, or stop using it, including
          stopping marketing emails. To ask, email <EmailLink />. You can also contact Ghana&apos;s
          Data Protection Commission.
        </p>
      </Section>

      <Section {...S.changes}>
        <p>
          We will update this page when what we collect or how we use it changes, and change the
          date below.
        </p>
        <Updated>Last updated: {PRIVACY_LAST_UPDATED}</Updated>
      </Section>
    </>
  );
}
