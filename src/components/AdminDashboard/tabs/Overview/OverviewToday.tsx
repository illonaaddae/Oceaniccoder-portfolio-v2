import { useMemo } from "react";
import type { CSSProperties, ReactNode } from "react";
import type { IconType } from "react-icons";
import {
  LuActivity,
  LuAward,
  LuBellRing,
  LuCalendarClock,
  LuCalendarDays,
  LuChevronRight,
  LuCircleCheck,
  LuCircleCheckBig,
  LuCode,
  LuEye,
  LuFilePen,
  LuFolderGit2,
  LuGraduationCap,
  LuHourglass,
  LuImage,
  LuInbox,
  LuMail,
  LuMessageSquareText,
  LuNewspaper,
  LuQuote,
  LuReceipt,
  LuRefreshCw,
  LuRoute,
  LuTriangleAlert,
  LuWallet,
} from "react-icons/lu";
import type { BlogPost, Certification, Project } from "@/types";
import { formatRelativeTime } from "@/utils/formatters";
import type { TabType } from "../../types";
import { TabLink } from "../../shell/TabLink";
import { isTabType } from "../../shell/nav";
import { cedisFirst, formatMoney, type CurrencyTotals } from "../shared/money";
import { buildRecentActivity, type ActivitySources } from "./buildActivity";
import {
  expiringQuotes,
  greeting,
  invoiceSummary,
  needsYou,
  paidByMonth,
  paidThisMonth,
  quotesWaiting,
  upcomingBookings,
  type NeedItem,
  type NeedTone,
  type PaidTrend,
} from "./pipeline";
import { useOverviewData, type Slot } from "./useOverviewData";
import { SitePanel } from "./SitePanel";
import "./overview.css";

interface Props {
  isReadOnly: boolean;
  /** The site's own data (projects, posts…) is still loading. */
  loading: boolean;
  /** What waits beside each tab: new messages and briefs, bookings, comments. */
  waiting: Partial<Record<TabType, number>>;
  projects: Project[];
  blogPosts: BlogPost[];
  certifications: Certification[];
  /** Null when the counter couldn't be read. */
  siteViews: number | null;
  activity: ActivitySources;
  /** For tests. */
  now?: Date;
}

const dateLine = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Africa/Accra",
  weekday: "long",
  day: "numeric",
  month: "long",
});
const utcPart = (opts: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", ...opts });
const tileDay = utcPart({ day: "numeric" });
const tileMonth = utcPart({ month: "short" });
const weekday = utcPart({ weekday: "short" });
const monthShort = utcPart({ month: "short" });
const monthLong = utcPart({ month: "long", year: "numeric" });
const compact = new Intl.NumberFormat("en-GB", { notation: "compact", maximumFractionDigits: 1 });

const TONE_WORD: Record<NeedTone, string> = { danger: "Overdue", warn: "Soon", info: "New" };

/** An icon for each kind of thing that needs her. */
function needIcon(n: NeedItem): IconType {
  if (n.id === "overdue") return LuTriangleAlert;
  if (n.id.startsWith("expiring-")) return LuHourglass;
  const byTab: Partial<Record<TabType, IconType>> = {
    bookings: LuCalendarClock,
    "client-work": LuInbox,
    messages: LuMail,
    comments: LuMessageSquareText,
  };
  return byTab[n.tab] ?? LuBellRing;
}

/** An icon for each kind of activity, matching the sidebar. */
const ACTIVITY_ICON: Record<string, IconType> = {
  projects: LuFolderGit2,
  messages: LuMail,
  certifications: LuAward,
  skills: LuCode,
  blog: LuNewspaper,
  education: LuGraduationCap,
  journey: LuRoute,
  gallery: LuImage,
  testimonials: LuQuote,
};

/**
 * Overview, as approved on 2026-12-13: the client work pipeline, what needs
 * her and the money, then bookings and recent activity. The read-only
 * /dashboard shows the site strip and site activity only.
 */
export function OverviewToday(props: Props) {
  const now = useMemo(() => props.now ?? new Date(), [props.now]);
  return (
    <div className="ov">
      <header className="ov-head">
        <p className="ov-date">
          <LuCalendarDays aria-hidden="true" />
          {dateLine.format(now)}
        </p>
        <h1>{props.isReadOnly ? "Overview" : `${greeting(now)}, Illona`}</h1>
      </header>
      {props.isReadOnly ? <SiteOverview {...props} /> : <AdminOverview {...props} now={now} />}
    </div>
  );
}

function AdminOverview({
  waiting,
  activity,
  loading,
  now,
  projects,
  blogPosts,
  certifications,
  siteViews,
}: Props & { now: Date }) {
  const data = useOverviewData(true);
  const quotes = useMemo(() => data.quotes.data ?? [], [data.quotes.data]);
  const inv = useMemo(
    () => invoiceSummary(data.invoices.data ?? [], quotes, now),
    [data.invoices.data, quotes, now],
  );
  const payments = data.payments.data;
  const paid = useMemo(() => paidThisMonth(payments ?? [], now), [payments, now]);
  const trend = useMemo(() => (payments ? paidByMonth(payments, now) : null), [payments, now]);
  const needs = needsYou({
    waiting,
    overdueCount: inv.overdueCount,
    overdue: inv.overdue,
    expiring: expiringQuotes(quotes, now),
  });
  const upcoming = upcomingBookings(data.bookings.data ?? [], now);
  const recent = buildRecentActivity(activity, 6);
  const moneyLoading = data.loading && !data.invoices.data;
  const errors = [data.quotes, data.invoices, data.payments, data.bookings]
    .map((s) => s.error)
    .filter((e): e is string => !!e);

  return (
    <>
      <p className="ov-lede" aria-live="polite">
        {data.loading
          ? "Checking what needs you…"
          : needs.length === 0
            ? "Nothing needs you right now."
            : needs.length === 1
              ? "One thing needs you."
              : `${needs.length} things need you.`}
      </p>

      {errors.length > 0 && (
        <div className="ov-error" role="alert">
          <LuTriangleAlert className="ov-error-icon" aria-hidden="true" />
          <p>{errors.join(" ")}</p>
          <button type="button" className="rd-btn rd-btn-secondary ov-retry" onClick={data.reload}>
            <LuRefreshCw aria-hidden="true" /> Try again
          </button>
        </div>
      )}

      <section className="ov-flow" aria-labelledby="ov-flow-h">
        <h2 id="ov-flow-h" className="ov-kicker">
          Client work
        </h2>
        {/* eslint-disable-next-line jsx-a11y/no-redundant-roles -- Safari drops list semantics once list-style is none */}
        <ol role="list">
          <Step
            icon={LuInbox}
            tab="client-work"
            label="Briefs"
            value={waiting["client-work"] ?? 0}
            sub="new"
          />
          <Step
            icon={LuFilePen}
            tab="quotes"
            label="Quotes"
            value={slotValue(data.quotes, data.loading, quotesWaiting(quotes))}
            sub="waiting on the client"
          />
          <Step
            icon={LuReceipt}
            tab="invoices"
            label="Invoices"
            value={slotValue(data.invoices, data.loading, inv.outstandingCount)}
            sub={inv.outstanding.length ? `unpaid, ${moneyText(inv.outstanding)}` : "unpaid"}
          />
          <Step
            icon={LuWallet}
            tab="payments"
            label="Payments"
            value={slotValue(data.payments, data.loading, paid.length ? moneyText(paid) : "None")}
            sub="this month"
            money
            totals={paid}
          />
        </ol>
      </section>

      <div className="ov-grid">
        <section className="ov-panel ov-needs" aria-labelledby="ov-needs-h">
          <PanelHead
            id="ov-needs-h"
            icon={LuBellRing}
            title="Needs you"
            count={data.loading ? undefined : needs.length}
          />
          {data.loading ? (
            <Skeleton rows={3} />
          ) : needs.length === 0 ? (
            <Empty icon={LuCircleCheckBig} tone="ok" title="You're all caught up.">
              Overdue invoices, quotes about to expire and new briefs show up here.
            </Empty>
          ) : (
            // eslint-disable-next-line jsx-a11y/no-redundant-roles -- Safari drops list semantics once list-style is none
            <ul className="ov-list" role="list">
              {needs.map((n) => {
                const Icon = needIcon(n);
                return (
                  <li key={n.id}>
                    <TabLink tab={n.tab} className="ov-row ov-need" data-tone={n.tone}>
                      <span className="ov-chip" data-tone={n.tone} aria-hidden="true">
                        <Icon />
                      </span>
                      <span className="ov-row-text">
                        <span className="ov-tone" data-tone={n.tone}>
                          {TONE_WORD[n.tone]}
                        </span>
                        <span className="ov-need-text">{n.text}</span>
                      </span>
                      <LuChevronRight className="ov-go" aria-hidden="true" />
                    </TabLink>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="ov-panel ov-moneybox" aria-labelledby="ov-money-h">
          <PanelHead
            id="ov-money-h"
            icon={LuWallet}
            title="Money"
            link={{ tab: "invoices", label: "Invoices" }}
          />
          {moneyLoading ? (
            <Skeleton rows={3} />
          ) : (
            <dl className="ov-money">
              <MoneyRow label="Outstanding" totals={inv.outstanding} hero />
              <MoneyRow label="Overdue" totals={inv.overdue} tone="danger" icon={LuTriangleAlert} />
              <MoneyRow label="Paid this month" totals={paid} tone="ok" icon={LuCircleCheck} />
            </dl>
          )}
          {trend && <PaidChart trend={trend} />}
          <p className="ov-note">Each currency is added on its own.</p>
        </section>
      </div>

      <SitePanel {...{ projects, blogPosts, certifications, siteViews, loading, now }} />

      <div className="ov-grid ov-grid-even">
        <section className="ov-panel" aria-labelledby="ov-book-h">
          <PanelHead
            id="ov-book-h"
            icon={LuCalendarDays}
            title="Coming up"
            count={data.bookings.data ? upcoming.length : undefined}
            link={{ tab: "bookings", label: "Bookings" }}
          />
          {data.loading && !data.bookings.data ? (
            <Skeleton rows={3} />
          ) : upcoming.length === 0 ? (
            <Empty icon={LuCalendarDays} title="No calls booked from today on.">
              New bookings from the site land here.
            </Empty>
          ) : (
            // eslint-disable-next-line jsx-a11y/no-redundant-roles -- Safari drops list semantics once list-style is none
            <ul className="ov-list" role="list">
              {upcoming.map((b) => {
                const day = new Date(`${b.preferredDate}T00:00:00Z`);
                const confirmed = b.status === "confirmed";
                return (
                  <li key={b.$id ?? `${b.preferredDate}-${b.preferredTime}-${b.name}`}>
                    <TabLink tab="bookings" className="ov-row">
                      <time className="ov-tile" dateTime={b.preferredDate}>
                        <span className="ov-tile-d">{tileDay.format(day)}</span>{" "}
                        <span className="ov-tile-m">{tileMonth.format(day)}</span>
                      </time>
                      <span className="ov-row-text">
                        <span className="ov-row-name" title={b.name}>
                          {b.name}
                        </span>
                        <span className="ov-meta">
                          {weekday.format(day)} · {b.preferredTime} · {b.meetingType}
                        </span>
                      </span>
                      <span className="ov-pill" data-tone={confirmed ? "ok" : "warn"}>
                        {confirmed ? "Confirmed" : "To confirm"}
                      </span>
                    </TabLink>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <RecentActivity items={recent} loading={loading} />
      </div>
    </>
  );
}

function SiteOverview({
  projects,
  blogPosts,
  certifications,
  siteViews,
  activity,
  loading,
}: Props) {
  // Messages hold visitors' details: never on the public dashboard.
  const recent = buildRecentActivity({ ...activity, messages: [] }, 6);
  return (
    <>
      <SiteFlow {...{ projects, blogPosts, certifications, siteViews, loading }} />
      <div className="ov-grid ov-grid-one">
        <RecentActivity items={recent} loading={loading} />
      </div>
    </>
  );
}

/** What's live on the site, and how many visits it's had. */
function SiteFlow({
  projects,
  blogPosts,
  certifications,
  siteViews,
  loading,
}: Pick<Props, "projects" | "blogPosts" | "certifications" | "siteViews" | "loading">) {
  const published = blogPosts.filter((b) => b.published).length;
  return (
    <section className="ov-flow ov-flow-plain" aria-labelledby="ov-site-h">
      <h2 id="ov-site-h" className="ov-kicker">
        On the site
      </h2>
      {/* eslint-disable-next-line jsx-a11y/no-redundant-roles -- Safari drops list semantics once list-style is none */}
      <ol role="list">
        <Step
          icon={LuFolderGit2}
          tab="projects"
          label="Projects"
          value={loading ? null : projects.length}
        />
        <Step
          icon={LuNewspaper}
          tab="blog"
          label="Posts"
          value={loading ? null : published}
          sub="published"
        />
        <Step
          icon={LuAward}
          tab="certifications"
          label="Certifications"
          value={loading ? null : certifications.length}
        />
        <Step
          icon={LuEye}
          label="Sessions"
          value={
            loading
              ? null
              : typeof siteViews !== "number"
                ? UNAVAILABLE
                : siteViews.toLocaleString("en-GB")
          }
          sub="all time, one per browser visit"
        />
      </ol>
    </section>
  );
}

function PanelHead({
  id,
  icon: Icon,
  title,
  count,
  link,
}: {
  id: string;
  icon: IconType;
  title: string;
  count?: number;
  link?: { tab: TabType; label: string };
}) {
  return (
    <div className="ov-ph">
      <span className="ov-chip" aria-hidden="true">
        <Icon />
      </span>
      <h2 id={id} className="ov-ph-title">
        {title}
      </h2>
      {count !== undefined && count > 0 && (
        <span className="ov-count" aria-hidden="true">
          {count}
        </span>
      )}
      {link && (
        <TabLink tab={link.tab} className="ov-ph-link">
          {link.label}
          <LuChevronRight aria-hidden="true" />
        </TabLink>
      )}
    </div>
  );
}

function Empty({
  icon: Icon,
  title,
  tone,
  children,
}: {
  icon: IconType;
  title: string;
  tone?: "ok";
  children: ReactNode;
}) {
  return (
    <div className="ov-empty">
      <span className="ov-empty-icon" data-tone={tone} aria-hidden="true">
        <Icon />
      </span>
      <p className="ov-empty-title">{title}</p>
      <p className="ov-meta">{children}</p>
    </div>
  );
}

function RecentActivity({
  items,
  loading,
}: {
  items: ReturnType<typeof buildRecentActivity>;
  loading: boolean;
}) {
  return (
    <section className="ov-panel" aria-labelledby="ov-recent-h">
      <PanelHead id="ov-recent-h" icon={LuActivity} title="Recent activity" />
      {loading && items.length === 0 ? (
        <Skeleton rows={4} />
      ) : items.length === 0 ? (
        <Empty icon={LuActivity} title="Nothing yet.">
          Changes to projects, posts and the rest of the site show up here.
        </Empty>
      ) : (
        // eslint-disable-next-line jsx-a11y/no-redundant-roles -- Safari drops list semantics once list-style is none
        <ol className="ov-feed" role="list">
          {items.map((a) => {
            const Icon = ACTIVITY_ICON[a.tab] ?? LuActivity;
            const body = (
              <>
                <span className="ov-feed-dot" aria-hidden="true">
                  <Icon />
                </span>
                <span className="ov-row-text">
                  <span className="ov-row-name" title={a.name}>
                    {a.name}
                  </span>
                  <span className="ov-meta">
                    {a.category}
                    {a.timestamp ? ` · ${formatRelativeTime(a.timestamp)}` : ""}
                  </span>
                </span>
                {a.status && (
                  <span className="ov-meta ov-recent-status" title={a.status}>
                    {a.status}
                  </span>
                )}
              </>
            );
            return (
              <li key={a.id}>
                {isTabType(a.tab) ? (
                  <TabLink tab={a.tab} className="ov-row ov-feed-row">
                    {body}
                  </TabLink>
                ) : (
                  <div className="ov-row ov-feed-row">{body}</div>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

/** Six small bars: what came in each month, this month darkest. */
function PaidChart({ trend }: { trend: PaidTrend }) {
  const max = Math.max(...trend.months.map((m) => m.amount));
  const last = trend.months.length - 1;
  return (
    <figure className="ov-trend" aria-labelledby="ov-trend-cap">
      <figcaption id="ov-trend-cap" className="ov-trend-cap">
        Paid each month, {trend.currency}
      </figcaption>
      {/* eslint-disable-next-line jsx-a11y/no-redundant-roles -- Safari drops list semantics once list-style is none */}
      <ol className="ov-bars" role="list">
        {trend.months.map((m, i) => {
          const at = new Date(`${m.month}-01T00:00:00Z`);
          const amount = formatMoney(m.amount, trend.currency);
          return (
            <li key={m.month} data-now={i === last || undefined}>
              <span className="ov-bar-v" aria-hidden="true">
                {m.amount ? compact.format(m.amount) : "0"}
              </span>
              <span
                className="ov-bar"
                style={{ "--h": max ? m.amount / max : 0 } as CSSProperties}
                aria-hidden="true"
              />
              <span className="ov-bar-m" aria-hidden="true">
                {monthShort.format(at)}
              </span>
              <span className="sr-only">
                {monthLong.format(at)}
                {i === last ? " (this month)" : ""}: {amount}
              </span>
            </li>
          );
        })}
      </ol>
    </figure>
  );
}

/** Shown when a source failed; read out as "Couldn't load". */
const UNAVAILABLE = "—";

const moneyText = (totals: CurrencyTotals) =>
  cedisFirst(totals)
    .map((t) => formatMoney(t.amount, t.currency))
    .join(" · ");

/** A number once its source loaded; null while loading; a dash if it failed. */
function slotValue<T>(
  slot: Slot<T>,
  loading: boolean,
  value: number | string,
): number | string | null {
  if (slot.data) return value;
  return loading ? null : UNAVAILABLE;
}

function Step({
  icon: Icon,
  tab,
  label,
  value,
  sub,
  money,
  totals,
}: {
  icon: IconType;
  tab?: TabType;
  label: string;
  value: number | string | null;
  sub?: string;
  money?: boolean;
  /** Money per currency: one line each, cedis first and any dollars smaller. */
  totals?: CurrencyTotals;
}) {
  const lines = value !== null && value !== UNAVAILABLE && totals?.length ? totals : null;
  const body: ReactNode = (
    <>
      <span className="ov-step-top">
        <span className="ov-chip ov-step-chip" aria-hidden="true">
          <Icon />
        </span>
        <span className="ov-step-label">{label}</span>
      </span>
      {value === null ? (
        <span className="ov-skel ov-skel-num" aria-hidden="true" />
      ) : (
        <span
          className="ov-step-value"
          data-money={money || undefined}
          aria-hidden={value === UNAVAILABLE || undefined}
        >
          {lines
            ? cedisFirst(lines).map((t) => (
                <span key={t.currency} className="ov-step-line" data-minor={t.minor || undefined}>
                  {formatMoney(t.amount, t.currency)}
                </span>
              ))
            : value}
        </span>
      )}
      {value === null && <span className="sr-only">Loading</span>}
      {value === UNAVAILABLE && <span className="sr-only">Couldn't load</span>}
      {sub && <span className="ov-step-sub">{sub}</span>}
    </>
  );
  return (
    <li className="ov-step">
      {tab ? (
        <TabLink tab={tab} className="ov-step-box">
          {body}
        </TabLink>
      ) : (
        <div className="ov-step-box">{body}</div>
      )}
    </li>
  );
}

function MoneyRow({
  label,
  totals,
  tone,
  icon: Icon,
  hero,
}: {
  label: string;
  totals: CurrencyTotals;
  tone?: "danger" | "ok";
  icon?: IconType;
  hero?: boolean;
}) {
  return (
    <div className="ov-money-row" data-hero={hero || undefined}>
      <dt>
        {Icon && <Icon className="ov-money-icon" data-tone={tone} aria-hidden="true" />}
        {label}
      </dt>
      <dd data-tone={totals.length ? tone : undefined}>
        {totals.length === 0 ? (
          <span className="ov-money-none">None</span>
        ) : (
          cedisFirst(totals).map((t) => (
            <span key={t.currency} className="ov-money-amount" data-minor={t.minor || undefined}>
              {formatMoney(t.amount, t.currency)}
            </span>
          ))
        )}
      </dd>
    </div>
  );
}

function Skeleton({ rows }: { rows: number }) {
  return (
    <div className="ov-skel-list" aria-hidden="true">
      {Array.from({ length: rows }, (_, i) => (
        <span key={i} className="ov-skel ov-skel-row" />
      ))}
    </div>
  );
}
