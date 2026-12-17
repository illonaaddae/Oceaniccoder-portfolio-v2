// The banks she uses, in her order. "How to buy this" shows their steps first.
// Kept with the ledger and never sent to the AI.

import { useId, useRef, useState } from "react";
import type { Institution } from "@/types/finance";
import { financeApi } from "@/services/api/finance";
import type { FinanceState } from "../useFinance";
import { Button, muted, Select, strong, useFocusAfterRender } from "../ui";

const MAX_BANKS = 5;

/** A bank she can keep money at: Bank of Ghana licensed, with fixed deposits, not the Treasury. */
// Same rule as the server: the Treasury entry takes no fixed deposits.
export const isBank = (i: Institution) =>
  i.regulator === "BoG" && i.kinds.includes("fixed_deposit");

/** Her banks as institutions, in her order, skipping any no longer on the list. */
export function myBanksOf(state: FinanceState): Institution[] {
  const byId = new Map((state.data.institutions ?? []).map((i) => [i.id, i]));
  return (state.data.myBanks ?? []).flatMap((id) => byId.get(id) ?? []);
}

export function YourBanks({ state }: { state: FinanceState }) {
  const titleId = useId();
  const banks = myBanksOf(state);
  const chosen = new Set(banks.map((b) => b.id));
  const offered = (state.data.institutions ?? []).filter((i) => isBank(i) && !chosen.has(i.id));
  const [pick, setPick] = useState("");
  const [busy, setBusy] = useState(false);
  const focusAfter = useFocusAfterRender();
  const rows = useRef(new Map<string, HTMLLIElement>());
  const buttonId = (bankId: string, by: -1 | 1) => `${titleId}-${bankId}-${by < 0 ? "up" : "down"}`;

  async function save(next: string[], said: string, row?: HTMLElement | null) {
    if (busy) return;
    setBusy(true);
    try {
      await state.mutate((v) => financeApi.saveMyBanks(next, v), { row });
      state.announce(said);
    } catch (err) {
      state.report(err, "Couldn't save your banks.");
    } finally {
      setBusy(false);
    }
  }

  function move(index: number, by: -1 | 1) {
    const ids = banks.map((b) => b.id);
    const [bank] = ids.splice(index, 1);
    ids.splice(index + by, 0, bank);
    // The row moves in the list; focus stays on the button she pressed.
    focusAfter(() => document.getElementById(buttonId(bank, by)));
    void save(ids, `${banks[index].name} moved ${by < 0 ? "up" : "down"}. Your banks saved`);
  }

  return (
    <section role="group" aria-labelledby={titleId} className="space-y-2">
      <h3 id={titleId} className="text-sm font-semibold" style={strong}>
        Your banks
      </h3>
      <p className="text-sm" style={muted}>
        How to buy this shows these banks&apos; steps first, in this order. Never sent to the AI.
      </p>
      {banks.length > 0 && (
        <ol className="fin-inst-rows" data-row-list tabIndex={-1}>
          {banks.map((b, i) => (
            <li
              key={b.id}
              className="fin-inst-row"
              ref={(el) => {
                if (el) rows.current.set(b.id, el);
                else rows.current.delete(b.id);
              }}
            >
              <span
                data-row-name
                tabIndex={-1}
                className="text-sm font-semibold outline-none"
                style={strong}
              >
                {b.name}
              </span>
              <span className="flex flex-wrap gap-1">
                <Button
                  variant="quiet"
                  id={buttonId(b.id, -1)}
                  label={`Move ${b.name} up`}
                  disabled={busy || i === 0}
                  onClick={() => move(i, -1)}
                >
                  Up
                </Button>
                <Button
                  variant="quiet"
                  id={buttonId(b.id, 1)}
                  label={`Move ${b.name} down`}
                  disabled={busy || i === banks.length - 1}
                  onClick={() => move(i, 1)}
                >
                  Down
                </Button>
                <Button
                  variant="danger"
                  label={`Remove ${b.name} from your banks`}
                  disabled={busy}
                  onClick={() => {
                    const row = rows.current.get(b.id);
                    void save(
                      banks.filter((x) => x.id !== b.id).map((x) => x.id),
                      `${b.name} removed from your banks`,
                      row,
                    );
                  }}
                >
                  Remove
                </Button>
              </span>
            </li>
          ))}
        </ol>
      )}
      {banks.length < MAX_BANKS && offered.length > 0 && (
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-0 flex-1">
            <Select
              label="Add a bank"
              value={pick}
              options={[
                { value: "", label: "Choose a bank" },
                ...offered.map((i) => ({ value: i.id, label: i.name })),
              ]}
              onChange={setPick}
            />
          </div>
          <Button
            disabled={busy || !pick}
            onClick={() => {
              const bank = offered.find((i) => i.id === pick);
              if (!bank) return;
              setPick("");
              void save([...banks.map((x) => x.id), bank.id], `${bank.name} added to your banks`);
            }}
          >
            Add
          </Button>
        </div>
      )}
    </section>
  );
}
