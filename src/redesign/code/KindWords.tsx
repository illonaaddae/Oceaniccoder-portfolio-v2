import {
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type CSSProperties,
  type FormEvent,
} from "react";
import { Helmet } from "react-helmet-async";
import { Link, useSearchParams } from "react-router-dom";
import { LuArrowRight, LuCheck, LuCircleAlert, LuLoaderCircle, LuX } from "react-icons/lu";
import { useTurnstile } from "@/hooks/useTurnstile";
import { createTestimonial } from "@/services/api/testimonials";
import { COLLECTIONS } from "@/services/api/collections";
import { getJson } from "@/services/api/dataApi";
import type { Testimonial } from "@/types";
import { mediaImageProps } from "@/utils/imageOptimizer";
import TurnstileSlot from "../../components/TurnstileSlot";
import { PERSON } from "../data";
import PageMeta from "../PageMeta";
import { PAGES } from "../seo";
import { sendErrorDetail } from "../sendError";
import { Pager, usePager } from "./Pager";
import "./kindWords.css";
import "./pager.css";
import { sitePath } from "../base";

/*
 * Kind words: what people say about working with Illona. The About page
 * shows the ones she has approved (the server only returns approved rows);
 * the form page is the link she sends people. A new one waits in the
 * dashboard's Testimonials tab until she approves it.
 */

export const KIND_WORDS_PATH = sitePath("kind-words");
/** Notes on each page. */
const KIND_WORDS_PER_PAGE = 3;

/** The approved testimonials, in the dashboard's order. Empty until loaded or on error. */
export function useKindWords(): Testimonial[] {
  const [items, setItems] = useState<Testimonial[]>([]);
  useEffect(() => {
    let alive = true;
    getJson<{ documents: Testimonial[] }>(`/api/data/${COLLECTIONS.TESTIMONIALS}`)
      .then(({ documents }) => {
        if (!alive) return;
        const shown = documents.filter((t) => t.approved !== false && t.content?.trim());
        setItems(shown.sort((a, b) => (a.order ?? 999) - (b.order ?? 999)));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  return items;
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");

/** The About page's section. Renders nothing until there is at least one. */
export function KindWordsSection({ items }: { items: Testimonial[] }) {
  const pager = usePager(items, KIND_WORDS_PER_PAGE, ".kw-item");
  if (!items.length) return null;
  return (
    <section className="wrap ab-section ab-split kw" aria-labelledby="ab-kw-title">
      <header>
        <h2 id="ab-kw-title" className="ab-h2">
          Kind words
        </h2>
        <p className="ab-count mono muted">
          {items.length} {items.length === 1 ? "note" : "notes"}
        </p>
      </header>
      <div ref={pager.box}>
        <ul className="kw-list" key={pager.current} {...pager.listProps}>
          {pager.visible.map((t, i) => (
            <li key={t.$id} style={{ "--n": i } as CSSProperties}>
              <figure className="kw-item" tabIndex={-1}>
                <blockquote className="kw-quote">
                  <p>{t.content.trim()}</p>
                </blockquote>
                <figcaption className="kw-by">
                  {t.image ? (
                    <img
                      className="kw-photo"
                      src={t.image}
                      {...mediaImageProps(t.image, "48px")}
                      alt=""
                      width={48}
                      height={48}
                      loading="lazy"
                    />
                  ) : (
                    <span className="kw-photo kw-initials" aria-hidden="true">
                      {initials(t.name)}
                    </span>
                  )}
                  <span className="kw-who">
                    <span className="kw-name">{t.name}</span>
                    <span className="kw-role">
                      {t.role}
                      {t.company ? `, ${t.company}` : ""}
                    </span>
                  </span>
                </figcaption>
              </figure>
            </li>
          ))}
        </ul>
        <Pager label="Kind words pages" current={pager.current} pages={pager.pages} go={pager.go} />
        <Link className="arrow-link kw-ask" to={KIND_WORDS_PATH}>
          Worked with me? Share a few words <LuArrowRight aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}

/* ---------- the form page ---------- */

const MAX = { name: 100, role: 100, company: 100, content: 2000 } as const;
const MIN_CONTENT = 20;
const MAX_PHOTO = 5 * 1024 * 1024;
const PHOTO_TYPES = ["image/jpeg", "image/png", "image/gif", "image/webp"];

type Field = "name" | "role" | "content" | "consent";
type Values = { name: string; role: string; company: string; content: string };
const EMPTY: Values = { name: "", role: "", company: "", content: "" };
const REQUEST_ID = /^[a-f0-9]{20}$/;

/**
 * What an emailed request link carries (/kind-words?r=<id>&name=<their name>):
 * the request's id, sent back with the words so the dashboard can mark it
 * received, and their name to start the form with.
 */
function fromRequestLink(params: URLSearchParams) {
  const r = params.get("r") ?? "";
  return {
    requestId: REQUEST_ID.test(r) ? r : undefined,
    name: (params.get("name") ?? "").trim().slice(0, MAX.name),
  };
}

function check(field: Field, values: Values, consent: boolean): string | undefined {
  if (field === "name" && !values.name.trim()) return "Please add your name.";
  if (field === "role" && !values.role.trim()) return "Please add your role.";
  if (field === "content") {
    const n = values.content.trim().length;
    if (!n) return "Please write a few words.";
    if (n < MIN_CONTENT) return `A little more, please: at least ${MIN_CONTENT} characters.`;
  }
  if (field === "consent" && !consent) return "Please tick the box so I can show your words.";
  return undefined;
}

export function KindWordsPage() {
  const id = useId();
  const turnstile = useTurnstile();
  const [params] = useSearchParams();
  const [request] = useState(() => fromRequestLink(params));
  const [values, setValues] = useState<Values>({ ...EMPTY, name: request.name });
  const [consent, setConsent] = useState(false);
  const [photo, setPhoto] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState("");
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [problem, setProblem] = useState("");
  const refs = {
    name: useRef<HTMLInputElement>(null),
    role: useRef<HTMLInputElement>(null),
    content: useRef<HTMLTextAreaElement>(null),
    consent: useRef<HTMLInputElement>(null),
  };
  const fileRef = useRef<HTMLInputElement>(null);
  const sending = status === "sending";

  useEffect(() => {
    if (status === "sent") document.getElementById(`${id}-sent`)?.focus();
  }, [status, id]);

  const set = (field: keyof Values) => (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const next = { ...values, [field]: e.target.value };
    setValues(next);
    if (errors[field as Field])
      setErrors((p) => ({ ...p, [field]: check(field as Field, next, consent) }));
  };

  const pickPhoto = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!PHOTO_TYPES.includes(file.type)) {
      setPhotoError("The photo must be a JPEG, PNG, GIF or WebP image.");
      return;
    }
    if (file.size > MAX_PHOTO) {
      setPhotoError("The photo is too large (max 5 MB).");
      return;
    }
    setPhotoError("");
    const reader = new FileReader();
    reader.onload = () => setPhoto(typeof reader.result === "string" ? reader.result : null);
    reader.readAsDataURL(file);
  };

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (sending) return;
    const order: Field[] = ["name", "role", "content", "consent"];
    const found = Object.fromEntries(order.map((f) => [f, check(f, values, consent)]));
    const first = order.find((f) => found[f]);
    setErrors(found);
    if (first) {
      refs[first].current?.focus();
      return;
    }
    // Bots fill the hidden field; people never see it.
    if (new FormData(e.currentTarget).get("website")) return;
    setStatus("sending");
    setProblem("");
    try {
      await createTestimonial(
        {
          name: values.name.trim(),
          role: values.role.trim(),
          ...(values.company.trim() && { company: values.company.trim() }),
          content: values.content.trim(),
          ...(request.requestId && { requestId: request.requestId }),
        },
        turnstile.token,
        photo ?? undefined,
      );
      turnstile.reset();
      setStatus("sent");
    } catch (err) {
      if (turnstile.token) turnstile.reset();
      setStatus("error");
      setProblem(
        err instanceof TypeError
          ? `Your connection dropped. Check it and try again, or email ${PERSON.email}.`
          : sendErrorDetail(err) || "Your words weren't sent. Please try again.",
      );
    }
  };

  const err = (field: Field) =>
    errors[field] ? (
      <p id={`${id}-${field}-error`} className="hl-field-error">
        <LuCircleAlert aria-hidden="true" />
        <span>{errors[field]}</span>
      </p>
    ) : null;
  const described = (field: Field, hint?: string) =>
    [hint, errors[field] ? `${id}-${field}-error` : ""].filter(Boolean).join(" ") || undefined;

  return (
    <>
      <PageMeta {...PAGES.kindWords} />

      <section className="wrap hl-page kw-page" aria-labelledby={`${id}-title`}>
        <header className="hl-top">
          <h1 id={`${id}-title`} className="hl-title">
            Kind words.
          </h1>
          <p className="hl-lede">
            Worked with me, studied with me, or built something together? I&rsquo;d love to hear how
            it went, in your own words.
          </p>
        </header>

        <div className="hl-grid">
          <div className="hl-panel">
            {status === "sent" ? (
              <div className="kw-sent" role="status">
                <span className="kw-sent-mark" aria-hidden="true">
                  <LuCheck />
                </span>
                <h2 id={`${id}-sent`} tabIndex={-1} className="hl-panel-title">
                  Thank you, {values.name.trim().split(/\s+/)[0]}.
                </h2>
                <p className="hl-panel-note">
                  I&rsquo;ll read it soon. Your words show on my About page once I&rsquo;ve approved
                  them.
                </p>
                <Link className="rd-btn rd-btn-secondary" to={sitePath("about")}>
                  Go to my About page
                </Link>
              </div>
            ) : (
              <>
                <div className="hl-panel-head">
                  <h2 id={`${id}-form`} className="hl-panel-title">
                    Share your experience
                  </h2>
                  <p className="hl-panel-note">A few sentences is plenty.</p>
                </div>
                <form
                  className="hl-form"
                  aria-labelledby={`${id}-form`}
                  onSubmit={submit}
                  noValidate
                >
                  <input
                    type="text"
                    name="website"
                    tabIndex={-1}
                    autoComplete="off"
                    className="hl-hp"
                    aria-hidden="true"
                  />

                  <div className="hl-row">
                    <div className="hl-field">
                      <label htmlFor={`${id}-name`} className="hl-label">
                        Name{" "}
                        <span className="hl-req" aria-hidden="true">
                          *
                        </span>
                      </label>
                      <input
                        ref={refs.name}
                        id={`${id}-name`}
                        className="hl-input"
                        autoComplete="name"
                        required
                        maxLength={MAX.name}
                        value={values.name}
                        onChange={set("name")}
                        disabled={sending}
                        aria-invalid={errors.name ? true : undefined}
                        aria-describedby={described("name")}
                      />
                      {err("name")}
                    </div>
                    <div className="hl-field">
                      <label htmlFor={`${id}-role`} className="hl-label">
                        Your role{" "}
                        <span className="hl-req" aria-hidden="true">
                          *
                        </span>
                      </label>
                      <input
                        ref={refs.role}
                        id={`${id}-role`}
                        className="hl-input"
                        autoComplete="organization-title"
                        required
                        maxLength={MAX.role}
                        value={values.role}
                        onChange={set("role")}
                        disabled={sending}
                        placeholder="e.g. Product manager"
                        aria-invalid={errors.role ? true : undefined}
                        aria-describedby={described("role")}
                      />
                      {err("role")}
                    </div>
                  </div>

                  <div className="hl-field">
                    <label htmlFor={`${id}-company`} className="hl-label">
                      Company or school <span className="kw-optional">(optional)</span>
                    </label>
                    <input
                      id={`${id}-company`}
                      className="hl-input"
                      autoComplete="organization"
                      maxLength={MAX.company}
                      value={values.company}
                      onChange={set("company")}
                      disabled={sending}
                    />
                  </div>

                  <div className="hl-field">
                    <label htmlFor={`${id}-content`} className="hl-label">
                      Your words{" "}
                      <span className="hl-req" aria-hidden="true">
                        *
                      </span>
                    </label>
                    <textarea
                      ref={refs.content}
                      id={`${id}-content`}
                      className="hl-input hl-textarea"
                      required
                      rows={6}
                      maxLength={MAX.content}
                      value={values.content}
                      onChange={set("content")}
                      disabled={sending}
                      placeholder="What was it like working with me? What changed because of it?"
                      aria-invalid={errors.content ? true : undefined}
                      aria-describedby={described("content", `${id}-content-hint`)}
                    />
                    <span id={`${id}-content-hint`} className="hl-hint">
                      {values.content.trim().length} / {MAX.content}
                    </span>
                    {err("content")}
                  </div>

                  <div className="hl-field">
                    <span className="hl-label" id={`${id}-photo-label`}>
                      Photo <span className="kw-optional">(optional)</span>
                    </span>
                    <div className="kw-photo-row">
                      {photo ? (
                        <img
                          className="kw-photo kw-photo-lg"
                          src={photo}
                          alt="You, as it will show"
                        />
                      ) : (
                        <span className="kw-photo kw-photo-lg kw-initials" aria-hidden="true">
                          {initials(values.name) || "?"}
                        </span>
                      )}
                      <input
                        ref={fileRef}
                        type="file"
                        accept={PHOTO_TYPES.join(",")}
                        className="sr-only"
                        tabIndex={-1}
                        aria-hidden="true"
                        onChange={pickPhoto}
                      />
                      <button
                        type="button"
                        className="rd-btn rd-btn-secondary"
                        onClick={() => fileRef.current?.click()}
                        disabled={sending}
                        aria-describedby={`${id}-photo-label`}
                      >
                        {photo ? "Change photo" : "Add a photo"}
                      </button>
                      {photo && (
                        <button
                          type="button"
                          className="rd-btn rd-btn-secondary kw-remove"
                          onClick={() => setPhoto(null)}
                          disabled={sending}
                        >
                          <LuX aria-hidden="true" /> Remove
                        </button>
                      )}
                    </div>
                    {photoError && (
                      <p className="hl-field-error" role="alert">
                        <LuCircleAlert aria-hidden="true" />
                        <span>{photoError}</span>
                      </p>
                    )}
                  </div>

                  <div className="hl-field">
                    <label className="kw-consent">
                      <input
                        ref={refs.consent}
                        type="checkbox"
                        checked={consent}
                        onChange={(e) => {
                          setConsent(e.target.checked);
                          if (errors.consent)
                            setErrors((p) => ({
                              ...p,
                              consent: check("consent", values, e.target.checked),
                            }));
                        }}
                        disabled={sending}
                        aria-invalid={errors.consent ? true : undefined}
                        aria-describedby={described("consent")}
                      />
                      <span>
                        You can show my name, role, company, photo and words on oceaniccoder.dev.
                      </span>
                    </label>
                    {err("consent")}
                  </div>

                  <div className="hl-turnstile">
                    <TurnstileSlot turnstile={turnstile} />
                  </div>

                  {status === "error" && (
                    <div className="hl-banner hl-banner-error" role="alert">
                      <LuCircleAlert aria-hidden="true" />
                      <p>{problem}</p>
                    </div>
                  )}

                  <div className="hl-submit-row">
                    {/* aria-disabled, not disabled: pressed, it keeps focus while
                        it sends. submit() turns the extra presses away. */}
                    <button
                      type="submit"
                      className="rd-btn rd-btn-primary hl-submit"
                      aria-disabled={sending || undefined}
                      aria-busy={sending || undefined}
                    >
                      {sending ? (
                        <>
                          <LuLoaderCircle className="hl-spin" aria-hidden="true" />
                          <span>Sending…</span>
                        </>
                      ) : (
                        <>
                          <span>Send</span>
                          <LuArrowRight aria-hidden="true" />
                        </>
                      )}
                    </button>
                    <p className="hl-privacy">
                      <span>Nothing shows until I approve it.</span>
                      <Link to={sitePath("privacy")} className="link">
                        Privacy notice
                      </Link>
                    </p>
                  </div>
                </form>
              </>
            )}
          </div>

          <aside className="hl-side" aria-labelledby={`${id}-next`}>
            <h2 id={`${id}-next`} className="kw-side-title">
              What happens next
            </h2>
            <ol className="kw-steps">
              <li>
                <span className="kw-step mono" aria-hidden="true">
                  1
                </span>
                <span>You send your words here. No email address needed.</span>
              </li>
              <li>
                <span className="kw-step mono" aria-hidden="true">
                  2
                </span>
                <span>I read them. Nothing goes on the site without my approval.</span>
              </li>
              <li>
                <span className="kw-step mono" aria-hidden="true">
                  3
                </span>
                <span>
                  Once approved, they appear under Kind words on my{" "}
                  <Link className="link" to={sitePath("about")}>
                    About page
                  </Link>
                  .
                </span>
              </li>
            </ol>
            <p className="kw-side-note">
              Want something changed or taken down later? Email{" "}
              <a className="link" href={`mailto:${PERSON.email}`}>
                {PERSON.email}
              </a>
              .
            </p>
          </aside>
        </div>
      </section>
    </>
  );
}

/* ---------- design preview (sample data) ---------- */

const SAMPLE: Testimonial[] = [
  {
    $id: "s1",
    name: "Sample Person",
    role: "Engineering manager",
    company: "Sample Company",
    content:
      "Sample text. A testimonial reads here, a few sentences about what it was like to work together and what changed because of it.",
  },
  {
    $id: "s2",
    name: "Another Sample",
    role: "Mentee",
    company: "SLINT Tech",
    content:
      "Sample text. A shorter note from someone she mentored, to show how two lengths sit together.",
  },
  {
    $id: "s3",
    name: "Third Sample",
    role: "Product designer",
    content:
      "Sample text. One without a company, to show how the name and role read on their own. It runs a little longer so the line breaks show how a longer quote wraps across the column.",
  },
];

// Eight, so the preview shows three pages.
SAMPLE.push(
  {
    $id: "s4",
    name: "Fourth Sample",
    role: "Teammate",
    company: "Sample Team",
    content: "Sample text. The fourth note, the first on page two.",
  },
  {
    $id: "s5",
    name: "Fifth Sample",
    role: "Student",
    content: "Sample text. The fifth note.",
  },
  {
    $id: "s6",
    name: "Sixth Sample",
    role: "Client",
    company: "Sample Shop",
    content:
      "Sample text. The sixth note, a longer one, to show that a page with longer quotes is taller and the pager simply sits below it.",
  },
  {
    $id: "s7",
    name: "Seventh Sample",
    role: "Classmate",
    content: "Sample text. The seventh note, the first on page three.",
  },
  {
    $id: "s8",
    name: "Eighth Sample",
    role: "Mentor",
    company: "Sample Org",
    content: "Sample text. The eighth and last note.",
  },
);

/** /kind-words-preview (development only): the About section with sample notes. */
export function KindWordsPreview() {
  return (
    <>
      <Helmet>
        <title>{`Kind words preview · ${PERSON.name}`}</title>
      </Helmet>
      <div className="wrap kw-preview-note">
        <h1 className="kw-preview-h1">Kind words on the About page</h1>
        <p className="mono muted">
          Design preview · sample data. This is how the section looks at the end of About.
        </p>
      </div>
      <KindWordsSection items={SAMPLE} />
    </>
  );
}
