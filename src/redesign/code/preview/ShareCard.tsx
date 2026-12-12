import { IMAGES } from "@/utils/imageUrls";
import { PERSON } from "../../data";
import "./shareCard.css";

/*
 * The 1200 × 630 image WhatsApp, LinkedIn and X show when the site is shared
 * (public/og-image.png). Drawn here with the site's own type and colours, then
 * saved as a PNG: open /new/share-card at 1200 × 630 and screenshot the card.
 * Redo it when her name, title or headshot changes.
 */
export default function ShareCard() {
  return (
    <main className="rd code sc-page" data-niche="code" data-mode="light">
      <div className="sc" id="share-card">
        <div className="sc-text">
          <p className="sc-brand">
            <span className="sc-mark" aria-hidden="true" />
            {PERSON.brand.toLowerCase()}.dev
          </p>
          <h1 className="sc-name">
            Illona
            <br />
            Addae
          </h1>
          <p className="sc-role">
            {PERSON.role} · {PERSON.city}, Ghana
          </p>
        </div>
        <img
          className="sc-photo"
          src={IMAGES.headshot}
          alt={PERSON.name}
          width={895}
          height={1067}
        />
      </div>
    </main>
  );
}
