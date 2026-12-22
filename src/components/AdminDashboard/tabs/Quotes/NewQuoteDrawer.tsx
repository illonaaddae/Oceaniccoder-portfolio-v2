import { useCallback, useState } from "react";
import { LuFilePlus2 } from "react-icons/lu";
import { quoteToDraft } from "@/utils/quoteMath";
import QuoteEditor, { Summary } from "./QuoteEditor";
import { DetailDrawer } from "../../shell/DetailDrawer";
import type { QuoteDraft } from "@/types/quote";
import { DISCARD, useConfirmOrNative } from "../../ConfirmContext";
import { backupKey, clearBackup } from "./draftBackup";
import "./quotes.css";

/**
 * A new quote, in the same wide drawer an open quote uses: the steps on the
 * left, the live totals on the right. Saving opens the saved quote.
 */
export default function NewQuoteDrawer({
  theme,
  initial,
  onClose,
  onSaved,
}: {
  theme: string;
  initial?: Partial<QuoteDraft>;
  onClose: () => void;
  onSaved: (id: string) => void;
}) {
  const confirm = useConfirmOrNative();
  const [live, setLive] = useState<{ draft: QuoteDraft; dirty: boolean }>(() => ({
    draft: quoteToDraft(initial),
    dirty: false,
  }));
  const onChange = useCallback((draft: QuoteDraft, dirty: boolean) => {
    setLive({ draft, dirty });
  }, []);
  const close = async () => {
    if (live.dirty && !(await confirm(DISCARD))) return;
    if (live.dirty) clearBackup(backupKey());
    onClose();
  };

  return (
    <DetailDrawer
      open
      onClose={() => void close()}
      theme={theme === "light" ? "light" : "dark"}
      size="wide"
      lead={
        <span className="qw-chip" aria-hidden="true">
          <LuFilePlus2 />
        </span>
      }
      title="New quote"
      subtitle={live.draft.title || "Fill in each step, then send it from Review."}
    >
      <div className="qw-grid" data-mode="edit">
        <div className="qw-main">
          <QuoteEditor
            theme={theme}
            initial={initial}
            embedded
            onChange={onChange}
            onClose={onClose}
            onSaved={onSaved}
          />
        </div>
        <div className="qw-side">
          <Summary draft={live.draft} sticky={false} />
        </div>
      </div>
    </DetailDrawer>
  );
}
