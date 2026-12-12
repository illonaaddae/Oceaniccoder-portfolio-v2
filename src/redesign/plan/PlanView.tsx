import type { ComponentRef, Ref } from "react";
import { LuInfo } from "react-icons/lu";
import type { PayRequest } from "@/components/MaintenancePlan/PlanStatus";
import type { ClientPlan, PlanChoice, PlanMethod, PlanPage } from "@/services/api/maintenancePlan";
import { day } from "@/components/MaintenancePlan/planUi";
import PlanChoose from "./PlanChoose";
import PlanManage, { nextLine, PlanProblem } from "./PlanManage";
import "../pay/receipt.css";
import "./plan.css";

/**
 * The maintenance plan page (/plan/:quoteId) in the new look: choosing a plan,
 * then paying, switching and cancelling it. Only the markup; the page keeps
 * its loading, Paystack and polling logic and passes the state in.
 */
export default function PlanView({
  page,
  plan,
  admin,
  busy,
  checking,
  notice,
  payment,
  problem,
  titleRef,
  problemRef,
  onChoose,
  onPay,
  onCancel,
  onSwitch,
}: {
  page: PlanPage;
  /** The open plan (scheduled, active or overdue), or null to choose one. */
  plan: ClientPlan | null;
  admin: boolean;
  busy: boolean;
  /** A payment is still being confirmed: paying again would charge twice. */
  checking: boolean;
  notice: string | null;
  /** What the payment check says, in words; ok once it's paid. */
  payment: { text: string; ok: boolean } | null;
  problem: string | null;
  titleRef: Ref<ComponentRef<"h1">>;
  problemRef: Ref<ComponentRef<"p">>;
  onChoose: (choice: PlanChoice) => void;
  onPay: (req: PayRequest) => void;
  onCancel: () => void;
  onSwitch: (method: PlanMethod, consent?: boolean) => void;
}) {
  const paused = page.billing === "off";
  const ended =
    page.plan && !plan
      ? page.plan.status === "stopped"
        ? "Your previous plan stopped because a payment wasn't made. You can choose a plan again."
        : page.plan.status === "cancelled"
          ? "Your previous plan is cancelled. You can choose a plan again."
          : null
      : null;
  const errorLine = <PlanProblem text={problem} innerRef={problemRef} />;

  return (
    <div className="pl">
      <div className="pay-intro">
        <p className="mono muted pay-kicker">
          {page.quoteNumber} · {page.title}
        </p>
        <h1 ref={titleRef} tabIndex={-1} className="pay-h1">
          {plan ? "Your maintenance plan" : "Choose a maintenance plan"}
        </h1>
        <p className="pay-lede">
          {plan ? nextLine(page, plan) : ended || `Your plan starts on ${day(page.startsOn)}.`}
        </p>
      </div>

      {admin && (
        <p className="hl-banner hl-banner-sending pl-banner">
          <LuInfo aria-hidden="true" />
          <span>Preview only: the client chooses, pays and cancels here.</span>
        </p>
      )}
      {paused && (
        <p role="status" className="hl-banner hl-banner-sending pl-banner">
          <LuInfo aria-hidden="true" />
          <span>Plan sign-ups and payments are paused right now. Please check back later.</span>
        </p>
      )}
      <div aria-live="polite">
        {notice && <p className="hl-banner hl-banner-success pl-banner">{notice}</p>}
        {payment && (
          <p
            className={`hl-banner pl-banner ${payment.ok ? "hl-banner-success" : "hl-banner-sending"}`}
          >
            {payment.text}
          </p>
        )}
      </div>

      {plan ? (
        <PlanManage
          page={page}
          plan={plan}
          busy={busy}
          payDisabled={admin || paused || checking}
          preview={admin}
          paused={paused}
          onPay={onPay}
          onCancel={onCancel}
          onSwitch={onSwitch}
          footer={errorLine}
        />
      ) : paused ? (
        errorLine
      ) : (
        <PlanChoose
          page={page}
          busy={busy}
          disabled={admin}
          onChoose={onChoose}
          footer={errorLine}
        />
      )}
    </div>
  );
}
