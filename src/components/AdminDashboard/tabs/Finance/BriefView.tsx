// The payday brief: written by AI (OpenAI, with web search) once a month on payday, or
// when she presses Write a brief, within the month's cap. The server checks
// every option before it is kept (licensed institutions only, an https
// source, a rate and the date it was checked), so this view only shows.
import { useId, useMemo, useRef, useState } from "react";
import { LuBookOpen, LuExternalLink, LuLandmark, LuSparkles } from "react-icons/lu";
import { financeApi } from "@/services/api/finance";
import { today as todayOf } from "@/utils/finance/ledger";
import { paydayPlan } from "@/utils/finance/plan";
import type { Brief, BriefOption, Institution, InvestmentKind, Regulator } from "@/types/finance";
import type { FinanceState } from "./useFinance";
import {
  Button,
  Card,
  cedis,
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

/** "14 Dec". */
const shortDay = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });

const whole = (minor: number) => cedis(minor).replace(/\.00$/, "");

/**
 * A link that opens in a new tab, saying so to screen readers. `more` is
 * read after the visible text, so the name starts with what is shown (for
 * voice control) and still says which page it is.
 */
function OutLink({
  href,
  more = "",
  accent = false,
  children,
}: {
  href: string;
  more?: string;
  /** In the accent colour with an arrow out, for an option's Source and Provider. */
  accent?: boolean;
  children: string;
}) {
  const theme = useTheme();
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={`inline-flex min-h-11 items-center gap-1.5 rounded underline underline-offset-2 ${focusRing(theme)}`}
      style={accent ? { color: "var(--accent)" } : strong}
    >
      {children}
      {accent && <LuExternalLink aria-hidden="true" />}{" "}
      <span className="sr-only">{`${more}(opens in a new tab)`}</span>
    </a>
  );
}

/** A disclosure's summary: keeps its marker, 44px tall, with the card's focus ring. */
function Summary({ children }: { children: string }) {
  const theme = useTheme();
  return (
    <summary
      className={`cursor-pointer rounded py-3 text-sm font-semibold ${focusRing(theme)}`}
      style={strong}
    >
      {children}
    </summary>
  );
}

export function BriefView({ state }: { state: FinanceState }) {
  const { data } = state;
  const briefs = data.briefs ?? [];
  const [latest, ...earlier] = briefs;
  const writer = useBriefWriter(state);
  return (
    <div className="space-y-4">
      {latest ? (
        <BriefArticle brief={latest} level={2} state={state} writer={writer} />
      ) : (
        <section className="ov-panel fin-card fin-brief-head" aria-labelledby="fin-brief-none">
          <div className="fin-brief-head-text">
            <h2 id="fin-brief-none" className="fin-brief-title">
              Payday brief
            </h2>
            {!data.briefSetup && (
              <p className="cw-meta">No brief yet. One is written on your payday each month.</p>
            )}
          </div>
          <WriteControls state={state} writer={writer} />
        </section>
      )}
      {earlier.length > 0 && (
        <Card title="Earlier briefs">
          <ul className="space-y-2">
            {earlier.map((b) => (
              <li key={b.id}>
                <details>
                  <Summary>{`Brief for ${longMonth(b.planMonth ?? b.month)}, written ${dayLabel(b.createdAt)}`}</Summary>
                  <div className="pt-2">
                    <BriefArticle brief={b} level={3} state={state} />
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

/** Write a brief and how many are left, or why it can't be written. */
interface Writer {
  writing: boolean;
  write: () => Promise<void>;
}

/**
 * Writing a brief, kept in BriefView: the first brief moves Write a brief
 * from the empty card into the new brief's header, and a hook in the button's
 * own component would be gone before it could focus the new heading.
 */
function useBriefWriter(state: FinanceState): Writer {
  const [writing, setWriting] = useState(false);
  const focusAfter = useFocusAfterRender();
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
  return { writing, write };
}

function WriteControls({ state, writer }: { state: FinanceState; writer: Writer }) {
  const { data } = state;
  const { writing, write } = writer;
  const left = data.briefsLeft ?? 0;

  if (data.briefSetup)
    return (
      <div className="fin-brief-write">
        <p className="fin-brief-setup">The brief isn&apos;t set up.</p>
        <p className="cw-meta">{data.briefSetup}</p>
      </div>
    );

  return (
    <div className="fin-brief-write">
      <div className="fin-brief-write-row">
        <p className="cw-meta">{`${left} left this month`}</p>
        <button
          type="button"
          className="rd-btn rd-btn-primary cw-btn"
          aria-disabled={writing || left === 0 || undefined}
          onClick={() => {
            if (!writing && left > 0) void write();
          }}
        >
          <LuSparkles aria-hidden="true" />
          Write a brief
        </button>
      </div>
      {left === 0 && (
        <p className="cw-meta">
          You&apos;ve had this month&apos;s briefs. The next comes on payday next month.
        </p>
      )}
      {writing && (
        <div className="fin-brief-writing" aria-hidden="true">
          <p className="cw-meta">Writing your brief…</p>
          {/* It searches the web first, so this can take up to a minute. */}
          <span className="ov-skel" />
          <span className="ov-skel" />
        </div>
      )}
    </div>
  );
}

/**
 * One brief. `level` is its heading's level: 2 for the latest, which also
 * carries Write a brief; 3 under Earlier briefs, drawn without the cards.
 */
function BriefArticle({
  brief,
  level,
  state,
  writer,
}: {
  brief: Brief;
  level: 2 | 3;
  /** The latest brief only: it carries Write a brief. */
  writer?: Writer;
  state: FinanceState;
}) {
  const id = headingId(brief);
  const Title = `h${level}` as "h2" | "h3";
  const Part = `h${level + 1}` as "h3" | "h4";
  const latest = level === 2;
  const { data } = state;
  const profile = data.profile;
  const planMonth = brief.planMonth ?? brief.month;
  // The payday this brief is for, as the plan has it now: its two pots and rent.
  const plan = useMemo(
    () => (profile ? paydayPlan(data, profile, planMonth, todayOf()) : null),
    [data, profile, planMonth],
  );
  // What the payday puts into the pot; nothing when the pot isn't set or is
  // archived, as that money stays as cash.
  const potLine = (pot: "shortTerm" | "longTerm") => {
    const line = plan?.lines.find((l) => l.key === pot);
    const active = line && data.funds.some((f) => f.id === line.fundId && !f.archived);
    return active ? line.amountMinor : 0;
  };
  const potBalance = (pot: "shortTerm" | "longTerm") => {
    const fundId = pot === "shortTerm" ? profile?.shortTermFundId : profile?.longTermFundId;
    return fundId ? (state.balances.get(fundId) ?? null) : null;
  };
  const shortMinor = potLine("shortTerm");
  const longMinor = potLine("longTerm");
  const rate = latest ? (data.rates ?? [])[(data.rates ?? []).length - 1] : undefined;

  return (
    <article aria-labelledby={id} className="fin-brief" data-compact={latest ? undefined : ""}>
      <header className="fin-bcard fin-brief-head">
        <div className="fin-brief-head-text">
          <Title id={id} tabIndex={-1} className="fin-brief-title">
            {`Brief for ${longMonth(planMonth)}`}
          </Title>
          <p className="fin-brief-by">
            <span className="fin-ai-tag">
              <LuSparkles aria-hidden="true" />
              Written by AI (OpenAI)
            </span>
            <span className="cw-meta">
              {`${dayLabel(brief.createdAt)} · Not licensed financial advice. Check the rate with the provider before you invest.`}
            </span>
          </p>
        </div>
        {writer && <WriteControls state={state} writer={writer} />}
      </header>

      <div className="fin-brief-row">
        <section className="fin-bcard" aria-labelledby={`${id}-split`}>
          <div className="fin-bcard-head">
            <Part id={`${id}-split`} className="fin-bcard-title">
              This month&apos;s split
            </Part>
            {latest && plan?.rent?.atRisk && (
              <span className="cw-status fin-chip" data-tone="warn">
                Rent at risk
              </span>
            )}
          </div>
          <p className="fin-brief-text">{brief.split}</p>
          {latest && shortMinor + longMinor > 0 && (
            <div className="fin-brief-split" aria-hidden="true">
              {shortMinor > 0 && (
                <span style={{ flexGrow: shortMinor }}>{`Short-term · ${whole(shortMinor)}`}</span>
              )}
              {longMinor > 0 && (
                <span data-long="" style={{ flexGrow: longMinor }}>
                  {`Long-term · ${whole(longMinor)}`}
                </span>
              )}
            </div>
          )}
        </section>
        {(brief.cedi || rate) && (
          <section className="fin-bcard" aria-labelledby={`${id}-cedi`}>
            <div className="fin-bcard-head">
              <Part id={`${id}-cedi`} className="fin-bcard-title">
                The cedi
              </Part>
              {rate && <span className="cw-meta">{shortDay(rate.day)}</span>}
            </div>
            {rate && (
              <dl className="fin-rates">
                {(
                  [
                    ["USD", rate.usd],
                    ["GBP", rate.gbp],
                    ["EUR", rate.eur],
                  ] as const
                ).map(([code, v]) => (
                  <div key={code}>
                    <dt>{code}</dt>
                    <dd>{v.toFixed(2)}</dd>
                  </div>
                ))}
              </dl>
            )}
            {brief.cedi && <p className="fin-brief-text-sm">{brief.cedi}</p>}
          </section>
        )}
      </div>

      {brief.pots.map((p) => {
        const top = Math.max(0, ...p.options.map((o) => o.ratePct));
        const balance = latest ? potBalance(p.pot) : null;
        const payday = latest ? potLine(p.pot) : 0;
        const meta = [
          balance !== null && `${whole(balance)} now`,
          payday > 0 && `${whole(payday)} this payday`,
          p.options.length > 0 && `${p.options.length} option${p.options.length === 1 ? "" : "s"}`,
        ]
          .filter(Boolean)
          .join(" · ");
        return (
          <section key={p.pot} className="fin-bcard" aria-labelledby={`${id}-${p.pot}`}>
            <div className="fin-bcard-head fin-bcard-head-start">
              <Part id={`${id}-${p.pot}`} className="fin-bcard-title">
                {POT_TITLES[p.pot]}
              </Part>
              {meta && <span className="cw-meta">{meta}</span>}
            </div>
            {p.options.length === 0 ? (
              <p className="fin-brief-empty">
                <LuLandmark aria-hidden="true" />
                No option could be checked for this pot this time.
              </p>
            ) : (
              <ul className="fin-opts">
                {p.options.map((o) => (
                  <OptionItem
                    key={`${o.institutionId} ${o.product} ${o.sourceUrl}`}
                    option={o}
                    top={top}
                    highest={p.options.length > 1 && o.ratePct === top}
                  />
                ))}
              </ul>
            )}
          </section>
        );
      })}

      {(brief.learn.length > 0 || brief.sources.length > 0) && (
        <div className="fin-brief-row">
          {brief.learn.length > 0 && (
            <section className="fin-bcard" aria-labelledby={`${id}-learn`}>
              <Part id={`${id}-learn`} className="fin-bcard-title">
                To learn
              </Part>
              <ul className="fin-links">
                {brief.learn.map((l) => (
                  <li key={l.url}>
                    <LuBookOpen aria-hidden="true" />
                    <OutLink href={l.url}>{l.title}</OutLink>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {brief.sources.length > 0 && (
            // OpenAI asks that the pages behind a web-search answer stay visible as links.
            <section className="fin-bcard" aria-labelledby={`${id}-sources`}>
              <div className="fin-bcard-head">
                <Part id={`${id}-sources`} className="fin-bcard-title">
                  Pages the AI cited
                </Part>
                <span className="cw-meta" aria-hidden="true">
                  {brief.sources.length}
                </span>
              </div>
              <ul className="fin-links">
                {brief.sources.map((s) => (
                  <li key={s.uri}>
                    <LuExternalLink aria-hidden="true" />
                    <OutLink href={s.uri}>{s.title}</OutLink>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </article>
  );
}

function OptionItem({
  option: o,
  top,
  highest,
}: {
  option: BriefOption;
  /** The pot's best rate, for the compare bar. */
  top: number;
  highest: boolean;
}) {
  return (
    <li className="fin-opt" data-top={highest || undefined}>
      <p className="fin-opt-rate">
        <span className="fin-opt-pct">{`${o.ratePct}%`}</span>{" "}
        <span className="fin-opt-yr">a year</span>
      </p>
      <span className="fin-opt-bar" aria-hidden="true">
        <span style={{ width: `${top > 0 ? (o.ratePct / top) * 100 : 0}%` }} />
      </span>
      <p className="fin-opt-name">{o.product}</p>
      <p className="fin-opt-by">{o.institutionName}</p>
      <ul className="fin-opt-tags" aria-label={`About ${o.product}`}>
        {highest && (
          <li className="cw-status" data-tone="ok">
            Highest rate
          </li>
        )}
        <li>{`${o.regulator} licensed`}</li>
        <li>{KIND_LABELS[o.kind]}</li>
        <li>{`Checked ${dayLabel(o.rateAsOf)}`}</li>
      </ul>
      {o.fit && <p className="fin-opt-fit">{o.fit}</p>}
      <div className="fin-opt-links">
        <OutLink href={o.sourceUrl} more={`for ${o.product} `} accent>
          Source
        </OutLink>
        <OutLink href={o.providerUrl} more={`for ${o.institutionName}: their website `} accent>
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
          The brief sends OpenAI your plan&apos;s amounts only: salary, the split, the pots&apos;
          amounts and balances, and the emergency fund and rent figures. No fund names, notes,
          clients, or where you keep your money. It also sends the names on the list below,
          including any you add, so the brief can suggest them.
        </p>
        <details>
          <Summary>{`Institutions the brief may name (${institutions.length})`}</Summary>
          <p className="mb-4 text-sm" style={muted}>
            Taken from the regulators&apos; own lists. A starting list for your review, not proof of
            anyone&apos;s licence.
          </p>
          <InstitutionList institutions={institutions} state={state} />
        </details>
        <AddInstitution state={state} />
      </div>
    </Card>
  );
}

/** The list's groups, in this order; one she added always goes under "Added by you". */
const INSTITUTION_GROUPS: { key: string; label: string; holds: (i: Institution) => boolean }[] = [
  {
    key: "banks",
    label: "Banks · Bank of Ghana",
    holds: (i) => i.regulator === "BoG" && !i.kinds.includes("tbill"),
  },
  {
    key: "government",
    label: "Treasury bills and bonds · Bank of Ghana",
    holds: (i) => i.regulator === "BoG" && i.kinds.includes("tbill"),
  },
  { key: "sec", label: "Fund managers · SEC Ghana", holds: (i) => i.regulator === "SEC" },
  { key: "gse", label: "Brokers · Ghana Stock Exchange", holds: (i) => i.regulator === "GSE" },
  { key: "npra", label: "Pensions · NPRA", holds: (i) => i.regulator === "NPRA" },
];

/** The institutions in their groups, in list order; groups with none are left out. */
export function groupInstitutions(institutions: Institution[]) {
  const own = institutions.filter((i) => i.own);
  const listed = institutions.filter((i) => !i.own);
  return [
    ...INSTITUTION_GROUPS.map((g) => ({
      key: g.key,
      label: g.label,
      items: listed.filter(g.holds),
    })),
    { key: "own", label: "Added by you", items: own },
  ].filter((g) => g.items.length > 0);
}

/** The day and list a whole group was checked against, when every entry shares them. */
function sharedCheck(items: Institution[]): { day: string; listUrl: string } | null {
  const [first] = items;
  if (!first?.listUrl) return null;
  const same = items.every((i) => i.checkedOn === first.checkedOn && i.listUrl === first.listUrl);
  return same ? { day: first.checkedOn, listUrl: first.listUrl } : null;
}

/**
 * The brief's institutions, grouped by who licenses them, each group closed
 * until opened, one line each. A search finds one by name across the groups
 * and opens the groups it is in.
 */
function InstitutionList({
  institutions,
  state,
}: {
  institutions: Institution[];
  state: FinanceState;
}) {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const groups = groupInstitutions(
    q ? institutions.filter((i) => i.name.toLowerCase().includes(q)) : institutions,
  );
  const matches = groups.reduce((n, g) => n + g.items.length, 0);
  return (
    // Where focus goes when Remove takes a group's last institution with it.
    <div
      className="fin-inst-list space-y-2"
      role="group"
      aria-label="Institutions"
      data-row-list
      tabIndex={-1}
    >
      <TextField label="Search institutions" value={query} onChange={setQuery} maxLength={60} />
      {/* Announced as she types; shown only when there is nothing to list. */}
      <p aria-live="polite" className={q && matches === 0 ? "text-sm" : "sr-only"} style={muted}>
        {!q
          ? ""
          : matches === 0
            ? `No institution matches “${query.trim()}”.`
            : `${matches} institution${matches === 1 ? " matches" : "s match"}`}
      </p>
      {groups.map((g) => (
        <InstitutionGroup
          // Each new search remounts the groups, so every group it finds opens,
          // even one closed by hand for the search before.
          key={`${g.key}-${q}`}
          label={g.label}
          items={g.items}
          open={Boolean(q)}
          state={state}
        />
      ))}
    </div>
  );
}

function InstitutionGroup({
  label,
  items,
  open,
  state,
}: {
  label: string;
  items: Institution[];
  open: boolean;
  state: FinanceState;
}) {
  const check = sharedCheck(items);
  return (
    <details data-inst-group className="fin-inst-group" open={open || undefined}>
      <Summary>{`${label} (${items.length})`}</Summary>
      {check && (
        <p className="text-sm" style={muted}>
          <OutLink href={check.listUrl} more="on the regulator's list ">
            {`Checked ${dayLabel(check.day)}`}
          </OutLink>
        </p>
      )}
      {/* eslint-disable-next-line jsx-a11y/no-redundant-roles -- Safari drops list semantics once list-style is none */}
      <ul className="fin-inst-rows" role="list" aria-label={label} data-row-list tabIndex={-1}>
        {items.map((i) => (
          <InstitutionRow key={i.id} institution={i} state={state} showCheck={!check} />
        ))}
      </ul>
    </details>
  );
}

function InstitutionRow({
  institution: i,
  state,
  showCheck,
}: {
  institution: Institution;
  state: FinanceState;
  /** Its own checked line, when its group couldn't give one for all. */
  showCheck: boolean;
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
  const kinds = i.kinds.map((k) => KIND_LABELS[k]).join(", ");
  // Groups say who licenses theirs; "Added by you" mixes them, so each says its own.
  const about = i.own ? `${regulatorName(i.regulator)} · ${kinds}` : kinds;
  return (
    <li ref={rowRef} className="fin-inst-row">
      <div className="min-w-0">
        <p className="text-sm">
          <span data-row-name tabIndex={-1} className="font-semibold outline-none" style={strong}>
            {i.name}
          </span>
          <span style={muted}>{` · ${about}`}</span>
        </p>
        {showCheck && (
          <p className="text-sm" style={muted}>
            {i.listUrl ? (
              <OutLink href={i.listUrl} more={`on the ${regulatorName(i.regulator)} list `}>
                {`Checked ${dayLabel(i.checkedOn)}`}
              </OutLink>
            ) : (
              `Added by you, ${dayLabel(i.checkedOn)}`
            )}
          </p>
        )}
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
