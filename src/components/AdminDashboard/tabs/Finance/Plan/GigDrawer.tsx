// The gig money drawer: an amount and the share to invest, and how the plan
// splits it. Emergency money first, then the invested share of the rest, then
// half of what remains to rent and half for her. It shows the split only; she
// records the moves herself with Move money.
import { useId, useState } from "react";
import type { MoneyPlan } from "@/types/finance";
import { today as todayOf } from "@/utils/finance/ledger";
import { activeMoneyPlan, gigSplit } from "@/utils/finance/moneyPlan";
import { paydayPlan } from "@/utils/finance/plan";
import { DetailDrawer } from "../../../shell/DetailDrawer";
import type { FinanceState } from "../useFinance";
import { MoneyField, cedis, inputToMinor, useFocusFirstField, useTheme } from "../ui";
import { planMonthOf } from "./planMonth";

const MIN_SHARE = 50;
const MAX_SHARE = 100;
const STEP = 5;

/** The plan's share, on the slider's steps. */
const startShare = (pct: number) =>
  Number.isFinite(pct)
    ? Math.min(MAX_SHARE, Math.max(MIN_SHARE, Math.round(pct / STEP) * STEP))
    : MIN_SHARE;

export function GigDrawer({
  state,
  open,
  onClose,
}: {
  state: FinanceState;
  open: boolean;
  onClose: () => void;
}) {
  const theme = useTheme();
  const plan = activeMoneyPlan(state.data.moneyPlans ?? [], planMonthOf(state.data, todayOf()));
  return (
    <DetailDrawer open={open} onClose={onClose} theme={theme} title="Gig money">
      {open && plan && <GigForm state={state} plan={plan} />}
    </DetailDrawer>
  );
}

function GigForm({ state, plan: openedPlan }: { state: FinanceState; plan: MoneyPlan }) {
  const shareId = useId();
  const splitId = useId();
  const [plan] = useState(openedPlan);
  const [amount, setAmount] = useState("");
  const [share, setShare] = useState(() => startShare(plan.gigRule.investPct));
  const formRef = useFocusFirstField<HTMLFormElement>();

  const amountMinor = inputToMinor(amount);
  // An emergency pot with no target fills to the payday plan's.
  const today = todayOf();
  const profile = state.data.profile;
  const emergencyTargetMinor = profile
    ? paydayPlan(state.data, profile, planMonthOf(state.data, today), today).emergency.targetMinor
    : 0;
  const split = gigSplit(plan, state.data, amountMinor ?? 0, share, emergencyTargetMinor);
  const fundName = (id: string) => state.data.funds.find((f) => f.id === id)?.name ?? "";
  const lines = [
    {
      label: "Emergency money",
      minor: split.emergencyMinor,
      fund: fundName(split.emergencyFundId),
    },
    { label: "Invest", minor: split.investMinor, fund: fundName(split.investFundId) },
    { label: "Rent", minor: split.rentMinor, fund: fundName(split.rentFundId) },
    { label: "For you", minor: split.personalMinor, fund: "" },
  ];

  return (
    // Nothing to send: Enter in the amount does nothing.
    <form
      ref={formRef}
      onSubmit={(e) => e.preventDefault()}
      className="fin-plan-form"
      aria-label="Gig money"
      noValidate
    >
      <MoneyField
        label="Amount (GH₵)"
        name="amount"
        value={amount}
        onChange={setAmount}
        error={amountMinor === null ? "Amounts must be numbers like 300 or 1,250.50." : null}
      />
      <div className="fin-field fin-gig-share">
        <div className="fin-gig-share-head">
          <label htmlFor={shareId} className="lp-label">
            Invested share
          </label>
          <output htmlFor={shareId} className="fin-gig-share-value">
            {share}%
          </output>
        </div>
        <input
          id={shareId}
          type="range"
          className="fin-gig-range"
          min={MIN_SHARE}
          max={MAX_SHARE}
          step={STEP}
          value={share}
          aria-valuetext={`${share}%`}
          onChange={(e) => setShare(Number(e.target.value))}
        />
      </div>

      <section className="ov-panel fin-card fin-gig-split" aria-labelledby={splitId}>
        <h3 id={splitId} className="fin-plan-group-title">
          The split
        </h3>
        <dl className="fin-gig-lines">
          {lines.map((line) => (
            <div key={line.label}>
              <dt>{line.label}</dt>
              <dd>
                {cedis(line.minor)}
                {line.fund && (
                  <>
                    {" "}
                    <span className="fin-gig-fund">to {line.fund}</span>
                  </>
                )}
              </dd>
            </div>
          ))}
        </dl>
      </section>
      <p className="cw-meta">Record these with Move money.</p>
    </form>
  );
}
