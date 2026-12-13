import { useMemo } from "react";
import type { ReactNode } from "react";
import { LuArrowRight, LuRefreshCw } from "react-icons/lu";
import type { BlogPost, Certification, Project } from "@/types";
import { formatRelativeTime } from "@/utils/formatters";
import type { TabType } from "../../types";
import { TabLink } from "../../shell/TabLink";
import { isTabType } from "../../shell/nav";
import { formatMoney, type CurrencyTotals } from "../shared/money";
import { buildRecentActivity, type ActivitySources } from "./buildActivity";
import {
  expiringQuotes,
  greeting,
  invoiceSummary,
  needsYou,
  paidThisMonth,
  quotesWaiting,
  upcomingBookings,
  type NeedTone,
} from "./pipeline";
import { useOverviewData, type Slot } from "./useOverviewData";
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
  siteViews: number;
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
const bookingDay = new Intl.DateTimeFormat("en-GB", {
  timeZone: "UTC",
  weekday: "short",
  day: "numeric",
  month: "short",
});

const TONE_WORD: Record<NeedTone, string> = { danger: "Overdue", warn: "Soon", info: "New" };

/**
 * Overview, as approved on 2026-12-13: what needs her today, the client
 * work pipeline and the money, then bookings and recent activity. The
 * read-only /dashboard shows the site strip and site activity only.
 */
export function OverviewToday(props: Props) {
  const now = useMemo(() => props.now ?? new Date(), [props.now]);
  return (
    <div className="ov">
      <header className="ov-head">
        <p className="ov-date">{dateLine.format(now)}</p>
        <h1>{props.isReadOnly ? "Overview" : `${greeting(now)}, Illona`}</h1>
      </header>
      {props.isReadOnly ? <SiteOverview {...props} /> : <AdminOverview {...props} now={now} />}
    </div>
  );
}

function AdminOverview({ waiting, activity, loading, now }: Props & { now: Date }) {
  const data = useOverviewData(true);
  const quotes = useMemo(() => data.quotes.data ?? [], [data.quotes.data]);
  const inv = useMemo(
    () => invoiceSummary(data.invoices.data ?? [], quotes, now),
    [data.invoices.data, quotes, now],
  );
  const paid = useMemo(
    () => paidThisMonth(data.payments.data ?? [], now),
    [data.payments.data, now],
  );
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
          <p>{errors.join(" ")}</p>
          <button type="button" className="rd-btn rd-btn-secondary ov-retry" onClick={data.reload}>
            <LuRefreshCw aria-hidden="true" /> Try again
          </button>
        </div>
      )}

      <section className="ov-flow" aria-labelledby="ov-flow-h">
        <h2 id="ov-flow-h" className="ov-h">
          Client work
        </h2>
        {/* eslint-disable-next-line jsx-a11y/no-redundant-roles -- Safari drops list semantics once list-style is none */}
        <ol role="list">
          <Step tab="client-work" label="Briefs" value={waiting["client-work"] ?? 0} sub="new" />
          <Step
            tab="quotes"
            label="Quotes"
            value={slotValue(data.quotes, data.loading, quotesWaiting(quotes))}
            sub="waiting on the client"
          />
          <Step
            tab="invoices"
            label="Invoices"
            value={slotValue(data.invoices, data.loading, inv.outstandingCount)}
            sub={inv.outstanding.length ? `unpaid, ${moneyText(inv.outstanding)}` : "unpaid"}
          />
          <Step
            tab="payments"
            label="Payments"
            value={slotValue(data.payments, data.loading, paid.length ? moneyText(paid) : "None")}
            sub="this month"
            money
          />
        </ol>
      </section>

      <div className="ov-pair">
        <section className="ov-card" aria-labelledby="ov-needs-h">
          <h2 id="ov-needs-h" className="ov-h">
            Needs you
          </h2>
          {data.loading ? (
            <Skeleton rows={3} />
          ) : needs.length === 0 ? (
            <p className="ov-empty">You're all caught up.</p>
          ) : (
            // eslint-disable-next-line jsx-a11y/no-redundant-roles -- Safari drops list semantics once list-style is none
            <ul className="ov-list" role="list">
              {needs.map((n) => (
                <li key={n.id}>
                  <TabLink tab={n.tab} className="ov-need">
                    <span className="ov-tone" data-tone={n.tone}>
                      {TONE_WORD[n.tone]}
                    </span>
                    <span className="ov-need-text">{n.text}</span>
                    <LuArrowRight className="ov-go" aria-hidden="true" />
                  </TabLink>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="ov-card" aria-labelledby="ov-money-h">
          <h2 id="ov-money-h" className="ov-h">
            Money
          </h2>
          {moneyLoading ? (
            <Skeleton rows={3} />
          ) : (
            <dl className="ov-money">
              <MoneyRow label="Outstanding" totals={inv.outstanding} />
              <MoneyRow label="Overdue" totals={inv.overdue} tone="danger" />
              <MoneyRow label="Paid this month" totals={paid} tone="ok" />
            </dl>
          )}
          <p className="ov-note">Each currency is added on its own.</p>
        </section>
      </div>

      <div className="ov-pair">
        <section className="ov-card" aria-labelledby="ov-book-h">
          <h2 id="ov-book-h" className="ov-h">
            Coming up
          </h2>
          {data.loading && !data.bookings.data ? (
            <Skeleton rows={3} />
          ) : upcoming.length === 0 ? (
            <p className="ov-empty">No calls booked from today on.</p>
          ) : (
            // eslint-disable-next-line jsx-a11y/no-redundant-roles -- Safari drops list semantics once list-style is none
            <ul className="ov-list" role="list">
              {upcoming.map((b) => (
                <li key={b.$id ?? `${b.preferredDate}-${b.preferredTime}-${b.name}`}>
                  <TabLink tab="bookings" className="ov-book">
                    <span className="ov-book-day">
                      {bookingDay.format(new Date(`${b.preferredDate}T00:00:00Z`))}
                    </span>
                    <span className="ov-book-text">
                      <span className="ov-book-name" title={b.name}>
                        {b.name}
                      </span>
                      <span className="ov-meta">
                        {b.preferredTime} · {b.meetingType}
                      </span>
                    </span>
                    <span className="ov-tone" data-tone={b.status === "confirmed" ? "ok" : "warn"}>
                      {b.status === "confirmed" ? "Confirmed" : "To confirm"}
                    </span>
                  </TabLink>
                </li>
              ))}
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
  const published = blogPosts.filter((b) => b.published).length;
  return (
    <>
      <section className="ov-flow ov-flow-plain" aria-labelledby="ov-site-h">
        <h2 id="ov-site-h" className="ov-h">
          On the site
        </h2>
        {/* eslint-disable-next-line jsx-a11y/no-redundant-roles -- Safari drops list semantics once list-style is none */}
        <ol role="list">
          <Step tab="projects" label="Projects" value={loading ? null : projects.length} />
          <Step tab="blog" label="Posts" value={loading ? null : published} sub="published" />
          <Step
            tab="certifications"
            label="Certifications"
            value={loading ? null : certifications.length}
          />
          <Step label="Sessions" value={loading ? null : siteViews} sub="one per browser visit" />
        </ol>
      </section>
      <div className="ov-pair ov-pair-one">
        <RecentActivity items={recent} loading={loading} />
      </div>
    </>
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
    <section className="ov-card" aria-labelledby="ov-recent-h">
      <h2 id="ov-recent-h" className="ov-h">
        Recent activity
      </h2>
      {loading && items.length === 0 ? (
        <Skeleton rows={4} />
      ) : items.length === 0 ? (
        <p className="ov-empty">Nothing yet.</p>
      ) : (
        // eslint-disable-next-line jsx-a11y/no-redundant-roles -- Safari drops list semantics once list-style is none
        <ul className="ov-list" role="list">
          {items.map((a) => {
            const body = (
              <>
                <span className="ov-book-text">
                  <span className="ov-book-name" title={a.name}>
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
                  <TabLink tab={a.tab} className="ov-book">
                    {body}
                  </TabLink>
                ) : (
                  <div className="ov-book">{body}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** Shown when a source failed; read out as "Couldn't load". */
const UNAVAILABLE = "—";

const moneyText = (totals: CurrencyTotals) =>
  totals.map((t) => formatMoney(t.amount, t.currency)).join(" · ");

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
  tab,
  label,
  value,
  sub,
  money,
}: {
  tab?: TabType;
  label: string;
  value: number | string | null;
  sub?: string;
  money?: boolean;
}) {
  const body: ReactNode = (
    <>
      <span className="ov-step-label">{label}</span>
      {value === null ? (
        <span className="ov-skel ov-skel-num" aria-hidden="true" />
      ) : (
        <span
          className="ov-step-value"
          data-money={money || undefined}
          aria-hidden={value === UNAVAILABLE || undefined}
        >
          {value}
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
}: {
  label: string;
  totals: CurrencyTotals;
  tone?: "danger" | "ok";
}) {
  return (
    <div className="ov-money-row">
      <dt>{label}</dt>
      <dd data-tone={totals.length ? tone : undefined}>
        {totals.length === 0 ? (
          <span className="ov-money-none">None</span>
        ) : (
          totals.map((t) => (
            <span key={t.currency} className="ov-money-amount">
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
