// "How to buy this" for one option in the brief: the steps for its kind of
// investment, her banks first, from the guide in utils/finance/howToBuy.ts.
// The only AI part is the minimum, kept on the server only when the
// provider's own site gave it.

import { useId } from "react";
import type { BriefOption, Institution } from "@/types/finance";
import { HOW_TO_BUY, isStale, routesFor, type BuyRoute } from "@/utils/finance/howToBuy";
import { DetailDrawer } from "../../../shell/DetailDrawer";
import { dayLabel } from "../PlanCards";
import { cedis, muted, strong, useTheme } from "../ui";
import { OutLink, Summary } from "./links";

export function HowToBuyDrawer({
  option,
  myBanks,
  today,
  onClose,
}: {
  option: BriefOption | null;
  /** Her banks, in her order, already resolved against the list. */
  myBanks: Institution[];
  today: string;
  onClose: () => void;
}) {
  const theme = useTheme();
  return (
    <DetailDrawer
      open={option !== null}
      onClose={onClose}
      theme={theme}
      title={option ? `How to buy: ${option.product}` : ""}
    >
      {option && <Steps option={option} myBanks={myBanks} today={today} />}
    </DetailDrawer>
  );
}

function Steps({
  option,
  myBanks,
  today,
}: {
  option: BriefOption;
  myBanks: Institution[];
  today: string;
}) {
  const { mine, general } = routesFor(option, myBanks);
  const sellsAtAnyBank = option.kind === "tbill" || option.kind === "bond";
  return (
    <div className="space-y-5 text-sm" style={strong}>
      <p>{HOW_TO_BUY[option.kind].about}</p>
      {option.minimumGhs !== undefined && option.minimumSourceUrl && (
        <p>
          {`From ${cedis(Math.round(option.minimumGhs * 100))}, on ${option.institutionName}'s site.`}{" "}
          <OutLink href={option.minimumSourceUrl} more="for the minimum ">
            Source
          </OutLink>
        </p>
      )}
      {sellsAtAnyBank && myBanks.length === 0 && (
        <p style={muted}>Add your banks in Brief settings to see their steps first.</p>
      )}
      {mine.map(({ bank, route }) => (
        <Section key={bank.id} title={route?.title ?? `Through ${bank.name}`}>
          {route ? (
            <Route route={route} today={today} />
          ) : (
            <p style={muted}>{`No steps for ${bank.name} yet. Use the steps below.`}</p>
          )}
        </Section>
      ))}
      {mine.length === 0 ? (
        <Section title={general.title}>
          <Route route={general} today={today} />
        </Section>
      ) : (
        sellsAtAnyBank && (
          <details>
            <Summary>Any other bank or broker</Summary>
            <Route route={general} today={today} />
          </details>
        )
      )}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="space-y-2">
      <h3 id={id} className="text-base font-semibold">
        {title}
      </h3>
      {children}
    </section>
  );
}

function Route({ route, today }: { route: BuyRoute; today: string }) {
  const stale = route.checkedOn !== undefined && isStale(route.checkedOn, today);
  return (
    <div className="space-y-2">
      {stale && route.checkedOn && (
        <p style={muted}>
          {`These steps were checked on ${dayLabel(route.checkedOn)} and may have changed.`}
        </p>
      )}
      <ol className="list-decimal space-y-1 pl-5">
        {route.steps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
      {route.bring && route.bring.length > 0 && (
        <>
          <p className="font-semibold">Bring</p>
          <ul className="list-disc space-y-1 pl-5">
            {route.bring.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </>
      )}
      <p>
        {route.checkedOn ? (
          <OutLink href={route.sourceUrl} more="on the page these steps come from ">
            {`Checked ${dayLabel(route.checkedOn)}`}
          </OutLink>
        ) : (
          <OutLink href={route.sourceUrl} more="for their fixed deposit details ">
            Their website
          </OutLink>
        )}
      </p>
    </div>
  );
}
