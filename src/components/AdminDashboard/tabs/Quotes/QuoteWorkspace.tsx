import { useCallback, useEffect, useRef, useState } from "react";
import { LuFileText } from "react-icons/lu";
import { quoteAdmin } from "@/services/api/quotes";
import { quoteToDraft } from "@/utils/quoteMath";
import QuoteEditor, { Summary } from "./QuoteEditor";
import { backupKey, clearBackup } from "./draftBackup";
import QuoteSidebar from "./QuoteSidebar";
import { DetailDrawer } from "../../shell/DetailDrawer";
import { DISCARD, useConfirmOrNative } from "../../ConfirmContext";
import "./quotes.css";
import type { QuoteDetailResponse, QuoteDraft, QuoteStatus } from "@/types/quote";

export const STATUS_LABEL: Record<QuoteStatus, string> = {
  draft: "Draft",
  sent: "Sent",
  accepted: "Accepted",
  declined: "Declined",
  expired: "Expired",
  cancelled: "Cancelled",
};

/**
 * One quote, in a wide side drawer over the list. A draft is the editable
 * stepper; any other status shows the same sections read-only. The side
 * column carries the totals, status, client link, payment stages and actions,
 * and stays put when the quote switches mode.
 */
export default function QuoteWorkspace({
  id,
  theme,
  onBack,
}: {
  id: string;
  theme: string;
  onBack: () => void;
}) {
  const [data, setData] = useState<QuoteDetailResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const confirm = useConfirmOrNative();
  const [live, setLive] = useState<{
    draft: QuoteDraft;
    dirty: boolean;
    invalid: boolean;
  } | null>(null);
  // The newest client link from any action (send, New link). `get` never
  // returns one, so it is kept here for the editor's "Quote sent" panel.
  const [link, setLink] = useState<string | null>(null);
  // Keeps the editor (and its "Quote sent" panel) up after Save and send.
  const [showSent, setShowSent] = useState(false);
  // Bumped when a sidebar action changes the status, so the editor starts
  // again from the server's copy (e.g. after Revise).
  const [generation, setGeneration] = useState(0);

  // Two saves in a row start two reloads; only the newest may land.
  const loads = useRef(0);
  const load = useCallback(async () => {
    const ticket = ++loads.current;
    try {
      const next = await quoteAdmin<QuoteDetailResponse>("get", { id });
      if (ticket !== loads.current) return;
      setData(next);
      setError(null);
    } catch (e) {
      if (ticket !== loads.current) return;
      setError(e instanceof Error ? e.message : "Couldn't load the quote.");
    }
  }, [id]);
  useEffect(() => {
    void load();
  }, [load]);

  const onChange = useCallback((draft: QuoteDraft, dirty: boolean, invalid: boolean) => {
    setLive({ draft, dirty, invalid });
  }, []);

  const editable = data ? data.quote.status === "draft" || showSent : false;
  const dirty = editable && !!live?.dirty;
  const invalid = editable && !!live?.invalid;

  const back = async () => {
    if (dirty && !(await confirm(DISCARD))) return;
    if (dirty) clearBackup(backupKey(id));
    onBack();
  };

  const quote = data?.quote;
  const summaryDraft = data ? (editable && live ? live.draft : quoteToDraft(data.quote)) : null;

  return (
    <DetailDrawer
      open
      onClose={() => void back()}
      theme={theme === "light" ? "light" : "dark"}
      size="wide"
      lead={
        <span className="qw-chip" aria-hidden="true">
          <LuFileText />
        </span>
      }
      title={quote ? quote.title || "Untitled quote" : "Quote"}
      subtitle={
        quote ? (
          <>
            <span className="qw-num">{quote.quoteNumber}</span> · {quote.clientName}
            <span className="qw-status" data-status={quote.status}>
              {STATUS_LABEL[quote.status] ?? quote.status}
            </span>
          </>
        ) : undefined
      }
    >
      {!data || !quote || !summaryDraft ? (
        error ? (
          <div className="qw-error" role="alert">
            <p>{error}</p>
            <button type="button" className="rd-btn rd-btn-secondary" onClick={() => void load()}>
              Try again
            </button>
          </div>
        ) : (
          <div className="qw-grid" aria-busy="true">
            <span className="ov-skel qw-skel-main" />
            <span className="ov-skel qw-skel-side" />
            <span className="sr-only" role="status">
              Loading the quote…
            </span>
          </div>
        )
      ) : (
        <div className="qw-grid" data-mode={editable ? "edit" : "view"}>
          <div className="qw-main">
            <QuoteEditor
              key={`${generation}-${editable ? "edit" : "view"}`}
              theme={theme}
              quoteId={quote.id}
              initial={quoteToDraft(quote)}
              embedded
              readOnly={!editable}
              onChange={onChange}
              onClose={back}
              link={link}
              onSent={() => {
                setShowSent(true);
                void load();
              }}
              onSaved={() => {
                setShowSent(false);
                void load();
              }}
            />
          </div>
          <div className="qw-side">
            <Summary draft={summaryDraft} sticky={false} />
            <QuoteSidebar
              key={quote.id}
              data={data}
              theme={theme}
              sendBlocked={dirty || invalid}
              sendBlockedReason={invalid ? "invalid" : "unsaved"}
              onChanged={(next) => {
                if (next.link) setLink(next.link);
                if (next.quote.status !== quote.status) {
                  setShowSent(false);
                  setGeneration((g) => g + 1);
                }
                setData(next);
              }}
            />
          </div>
        </div>
      )}
    </DetailDrawer>
  );
}
