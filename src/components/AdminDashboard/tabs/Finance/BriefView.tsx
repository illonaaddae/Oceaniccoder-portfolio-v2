// The payday brief: written by AI (Google Gemini) once a month on payday, or
// when she presses Write a brief, within the month's cap. The server checks
// every option before it is kept (licensed institutions only, an https
// source, a rate and the date it was checked), so this view only shows.
import { useId, useRef, useState } from "react";
import { financeApi } from "@/services/api/finance";
import type { Brief, BriefOption, Institution, InvestmentKind, Regulator } from "@/types/finance";
import type { FinanceState } from "./useFinance";
import {
  Button,
  Card,
  FormError,
  Select,
  TextField,
  focusRing,
  muted,
  strong,
  useFocusAfterRender,
  useTheme,
} from "./ui";

const KIND_LABELS: Record<InvestmentKind, string> = {
  tbill: "Treasury bills",
  fixed_deposit: "Fixed deposits",
  money_market: "Money market funds",
  bond: "Bonds",
  unit_trust: "Unit trusts",
  mutual_fund: "Mutual funds",
  shares: "Shares",
};

const REGULATORS: { value: Regulator; label: string }[] = [
  { value: "BoG", label: "Bank of Ghana" },
  { value: "SEC", label: "SEC Ghana" },
  { value: "NPRA", label: "NPRA" },
  { value: "GSE", label: "Ghana Stock Exchange" },
];
const regulatorName = (r: Regulator) => REGULATORS.find((x) => x.value === r)?.label ?? r;

const POT_TITLES = { shortTerm: "Short-term pot", longTerm: "Long-term pot" } as const;

/** "25 Dec 2026", from a day or a timestamp (UTC, which is Ghana time). */
const dayLabel = (iso: string) =>
  new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });

/** "December 2026". */
const longMonth = (month: string) =>
  new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

const headingId = (brief: Brief) => `${brief.id}-title`;

/**
 * A link that opens in a new tab, saying so to screen readers. `more` is
 * read after the visible text, so the name starts with what is shown (for
 * voice control) and still says which page it is.
 */
function OutLink({ href, more = "", children }: { href: string; more?: string; children: string }) {
  const theme = useTheme();
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={`inline-flex min-h-11 items-center rounded underline underline-offset-2 ${focusRing(theme)}`}
      style={strong}
    >
      {children} <span className="sr-only">{`${more}(opens in a new tab)`}</span>
    </a>
  );
}

/** A disclosure's summary: keeps its marker, 44px tall, with the card's focus ring. */
function Summary({ children, quiet }: { children: string; quiet?: boolean }) {
  const theme = useTheme();
  return (
    <summary
      className={`cursor-pointer rounded py-3 text-sm font-semibold ${focusRing(theme)}`}
      style={quiet ? muted : strong}
    >
      {children}
    </summary>
  );
}

export function BriefView({ state }: { state: FinanceState }) {
  const { data } = state;
  const briefs = data.briefs ?? [];
  const [latest, ...earlier] = briefs;
  return (
    <div className="space-y-4">
      <WriteCard state={state} />
      {latest ? (
        <Card>
          <BriefArticle brief={latest} level={2} />
        </Card>
      ) : (
        <Card>
          <p className="text-sm" style={muted}>
            No brief yet. One is written on your payday each month.
          </p>
        </Card>
      )}
      {earlier.length > 0 && (
        <Card title="Earlier briefs">
          <ul className="space-y-2">
            {earlier.map((b) => (
              <li key={b.id}>
                <details>
                  <Summary>{`Brief for ${longMonth(b.planMonth ?? b.month)}, written ${dayLabel(b.createdAt)}`}</Summary>
                  <div className="pt-2">
                    <BriefArticle brief={b} level={3} />
                  </div>
                </details>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <SettingsCard state={state} />
    </div>
  );
}

function WriteCard({ state }: { state: FinanceState }) {
  const { data } = state;
  const [writing, setWriting] = useState(false);
  const focusAfter = useFocusAfterRender();
  const left = data.briefsLeft ?? 0;

  if (data.briefSetup)
    return (
      <Card title="Payday brief">
        <p className="text-sm font-semibold" style={strong}>
          The brief isn&apos;t set up.
        </p>
        <p className="text-sm" style={muted}>
          {data.briefSetup}
        </p>
      </Card>
    );

  async function write() {
    setWriting(true);
    state.announce("Writing your brief…");
    try {
      const { brief } = await financeApi.writeBrief();
      await state.reload();
      state.announce("Brief ready");
      focusAfter(() => document.getElementById(headingId(brief)));
    } catch (err) {
      state.report(err, "Couldn't write the brief.");
    } finally {
      setWriting(false);
    }
  }

  return (
    <Card title="Payday brief">
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="primary" disabled={writing || left === 0} onClick={() => void write()}>
          Write a brief
        </Button>
        <p className="text-sm" style={muted}>
          {`${left} left this month`}
        </p>
      </div>
      {left === 0 && (
        <p className="mt-2 text-sm" style={muted}>
          You&apos;ve had this month&apos;s briefs. The next comes on payday next month.
        </p>
      )}
      {writing && (
        <div className="mt-3 space-y-2" aria-hidden="true">
          <p className="text-sm" style={muted}>
            Writing your brief…
          </p>
          {/* It searches the web first, so this can take up to a minute. */}
          <div className="h-4 w-3/4 animate-pulse rounded bg-[var(--analytics-line)] motion-reduce:animate-none" />
          <div className="h-4 w-1/2 animate-pulse rounded bg-[var(--analytics-line)] motion-reduce:animate-none" />
        </div>
      )}
    </Card>
  );
}

/** One brief. `level` is its heading's level: 2 for the latest, 3 under Earlier briefs. */
function BriefArticle({ brief, level }: { brief: Brief; level: 2 | 3 }) {
  const id = headingId(brief);
  const Title = `h${level}` as "h2" | "h3";
  const Part = `h${level + 1}` as "h3" | "h4";
  return (
    <article aria-labelledby={id} className="space-y-4">
      <div className="space-y-1">
        <Title id={id} tabIndex={-1} className="text-lg font-semibold outline-none" style={strong}>
          {`Brief for ${longMonth(brief.planMonth ?? brief.month)}`}
        </Title>
        <p className="text-xs" style={muted}>
          {`Written by AI (Google Gemini) on ${dayLabel(brief.createdAt)}. Not licensed financial advice. Check the rate with the provider before you invest.`}
        </p>
      </div>
      <section className="space-y-1">
        <Part className="text-sm font-semibold" style={strong}>
          This month&apos;s split
        </Part>
        <p className="text-sm" style={strong}>
          {brief.split}
        </p>
      </section>
      {brief.pots.map((p) => (
        <section key={p.pot} className="space-y-2">
          <Part className="text-sm font-semibold" style={strong}>
            {POT_TITLES[p.pot]}
          </Part>
          {p.options.length === 0 ? (
            <p className="text-sm" style={muted}>
              No option could be checked for this pot this time.
            </p>
          ) : (
            <ul className="space-y-3">
              {p.options.map((o) => (
                <OptionItem key={`${o.institutionId} ${o.product} ${o.sourceUrl}`} option={o} />
              ))}
            </ul>
          )}
        </section>
      ))}
      {brief.learn.length > 0 && (
        <section className="space-y-1">
          <Part className="text-sm font-semibold" style={strong}>
            To learn
          </Part>
          <ul className="text-sm">
            {brief.learn.map((l) => (
              <li key={l.url}>
                <OutLink href={l.url}>{l.title}</OutLink>
              </li>
            ))}
          </ul>
        </section>
      )}
      {brief.cedi && (
        <section className="space-y-1">
          <Part className="text-sm font-semibold" style={strong}>
            The cedi
          </Part>
          <p className="text-sm" style={strong}>
            {brief.cedi}
          </p>
        </section>
      )}
      {brief.sources.length > 0 && (
        <details className="text-sm">
          <Summary quiet>{`Pages the AI searched (${brief.sources.length})`}</Summary>
          <ul>
            {brief.sources.map((s) => (
              <li key={s.uri}>
                <OutLink href={s.uri}>{s.title}</OutLink>
              </li>
            ))}
          </ul>
        </details>
      )}
      {brief.suggestionsHtml && (
        // Google requires its search suggestions to be shown with grounded
        // answers. Its HTML runs in a frame with no scripts and no access to
        // this page; links in it open in a new tab.
        // Google styles them for a light page, so they sit on white in both themes.
        <div className="rounded-lg bg-white p-1">
          <iframe
            title="Search suggestions from Google"
            sandbox="allow-popups allow-popups-to-escape-sandbox"
            srcDoc={brief.suggestionsHtml}
            className="h-28 w-full border-0"
          />
        </div>
      )}
    </article>
  );
}

function OptionItem({ option: o }: { option: BriefOption }) {
  return (
    <li className="rounded-lg border p-3 text-sm" style={{ borderColor: "var(--border-subtle)" }}>
      <p className="font-semibold" style={strong}>
        {o.product}
      </p>
      <p style={muted}>{`${o.institutionName} · licensed by ${regulatorName(o.regulator)}`}</p>
      <p className="tabular-nums font-semibold" style={strong}>
        {`${o.ratePct}% a year`}
      </p>
      <p style={muted}>{`Checked ${dayLabel(o.rateAsOf)}`}</p>
      {o.fit && <p style={strong}>{o.fit}</p>}
      <div className="flex flex-wrap gap-x-4">
        <OutLink href={o.sourceUrl} more={`for ${o.product} `}>
          Source
        </OutLink>
        <OutLink href={o.providerUrl} more={`for ${o.institutionName}: their website `}>
          Provider
        </OutLink>
      </div>
    </li>
  );
}

function SettingsCard({ state }: { state: FinanceState }) {
  const institutions = state.data.institutions ?? [];
  return (
    <Card title="Brief settings">
      <div className="space-y-4">
        <p className="text-sm" style={muted}>
          The brief sends Google Gemini your plan&apos;s amounts only: salary, the split, the
          pots&apos; amounts and balances, and the emergency fund and rent figures. No fund names,
          notes, clients, or where you keep your money. It also sends the names on the list below,
          including any you add, so the brief can suggest them.
        </p>
        <details>
          <Summary>{`Institutions the brief may name (${institutions.length})`}</Summary>
          <p className="mb-2 text-xs" style={muted}>
            Taken from the regulators&apos; own lists. A starting list for your review, not proof of
            anyone&apos;s licence.
          </p>
          <ul className="space-y-2" data-row-list tabIndex={-1}>
            {institutions.map((i) => (
              <InstitutionRow key={i.id} institution={i} state={state} />
            ))}
          </ul>
        </details>
        <AddInstitution state={state} />
      </div>
    </Card>
  );
}

function InstitutionRow({
  institution: i,
  state,
}: {
  institution: Institution;
  state: FinanceState;
}) {
  const [busy, setBusy] = useState(false);
  // The row itself: some browsers and voice control don't focus a pressed button.
  const rowRef = useRef<HTMLLIElement>(null);
  async function remove(row: HTMLElement | null) {
    setBusy(true);
    try {
      await state.mutate((v) => financeApi.deleteInstitution(i.id, v), { row });
      state.announce(`${i.name} removed from the brief's list`);
    } catch (err) {
      state.report(err, "Couldn't remove it.");
    } finally {
      setBusy(false);
    }
  }
  const checked = `Checked ${dayLabel(i.checkedOn)}`;
  return (
    <li
      ref={rowRef}
      className="flex flex-wrap items-center justify-between gap-2 border-b pb-2 text-sm"
      style={{ borderColor: "var(--border-subtle)" }}
    >
      <div>
        <p data-row-name tabIndex={-1} className="font-semibold outline-none" style={strong}>
          {i.name}
        </p>
        <p className="text-xs" style={muted}>
          {`${regulatorName(i.regulator)} · ${i.kinds.map((k) => KIND_LABELS[k]).join(", ")}`}
        </p>
        <p className="text-xs" style={muted}>
          {i.listUrl ? (
            <OutLink href={i.listUrl} more={`on the ${regulatorName(i.regulator)} list `}>
              {checked}
            </OutLink>
          ) : (
            `Added by you, ${dayLabel(i.checkedOn)}`
          )}
        </p>
      </div>
      <Button
        variant="danger"
        disabled={busy}
        label={`Remove ${i.name}`}
        onClick={() => void remove(rowRef.current)}
      >
        Remove
      </Button>
    </li>
  );
}

function AddInstitution({ state }: { state: FinanceState }) {
  const theme = useTheme();
  const titleId = useId();
  const [name, setName] = useState("");
  const [regulator, setRegulator] = useState<Regulator>("BoG");
  const [kinds, setKinds] = useState<InvestmentKind[]>([]);
  const [url, setUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function add() {
    setBusy(true);
    setError(null);
    try {
      await state.mutate((v) =>
        financeApi.saveInstitution({ name: name.trim(), regulator, kinds, url: url.trim() }, v),
      );
      state.announce(`${name.trim()} added to the brief's list`);
      setName("");
      setKinds([]);
      setUrl("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't add it.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="space-y-3"
      aria-labelledby={titleId}
      onSubmit={(e) => {
        e.preventDefault();
        void add();
      }}
    >
      <h3 id={titleId} className="text-sm font-semibold" style={strong}>
        Add an institution
      </h3>
      <TextField label="Name" name="name" value={name} onChange={setName} required maxLength={80} />
      <Select label="Licensed by" value={regulator} options={REGULATORS} onChange={setRegulator} />
      <fieldset className="space-y-1">
        <legend className="text-xs font-semibold" style={muted}>
          What it offers (choose at least one)
        </legend>
        <div className="grid grid-cols-1 sm:grid-cols-2">
          {(Object.keys(KIND_LABELS) as InvestmentKind[]).map((k) => (
            <label key={k} className="flex min-h-11 items-center gap-2 text-sm" style={strong}>
              <input
                type="checkbox"
                className={`h-5 w-5 rounded accent-[var(--accent-teal)] ${focusRing(theme)}`}
                checked={kinds.includes(k)}
                onChange={(e) =>
                  setKinds((now) => (e.target.checked ? [...now, k] : now.filter((x) => x !== k)))
                }
              />
              {KIND_LABELS[k]}
            </label>
          ))}
        </div>
      </fieldset>
      <TextField
        label="Website"
        name="url"
        value={url}
        onChange={setUrl}
        required
        maxLength={200}
        placeholder="https://"
      />
      <FormError message={error} />
      <Button type="submit" variant="secondary" disabled={busy}>
        Add institution
      </Button>
    </form>
  );
}
