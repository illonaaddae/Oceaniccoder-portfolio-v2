import type { IconType } from "react-icons";
import {
  LuBan,
  LuCheck,
  LuCircleX,
  LuEye,
  LuFilePen,
  LuInbox,
  LuRotateCcw,
  LuTrophy,
} from "react-icons/lu";
import type { ProjectInquiry } from "@/types";

type Status = ProjectInquiry["status"];
type Step = Exclude<Status, "declined">;

const STEPS: { status: Step; label: string; hint: string; icon: IconType }[] = [
  { status: "new", label: "New", hint: "Brief came in", icon: LuInbox },
  { status: "reviewed", label: "Reviewed", hint: "You've read it", icon: LuEye },
  { status: "quoted", label: "Quoted", hint: "Quote sent", icon: LuFilePen },
  { status: "won", label: "Won", hint: "They said yes", icon: LuTrophy },
];

/**
 * Where a brief stands, as a row of steps from New to Won. Each step is a
 * button that moves the brief there; Declined sits apart, as a way out.
 * The parent asks before anything changes, since most changes email the client.
 */
export function StatusStepper({
  status,
  received,
  onChange,
}: {
  status: Status;
  /** When the brief came in, shown under New. */
  received?: string;
  onChange: (next: Status) => void;
}) {
  const declined = status === "declined";
  const at = STEPS.findIndex((s) => s.status === status);

  return (
    <div className="st" data-declined={declined || undefined}>
      {/* eslint-disable-next-line jsx-a11y/no-redundant-roles -- Safari drops list semantics once list-style is none */}
      <ol className="st-steps" role="list" aria-label="Progress">
        {STEPS.map((s, i) => {
          const state = declined ? "off" : i < at ? "done" : i === at ? "current" : "todo";
          const Icon = state === "done" ? LuCheck : s.icon;
          return (
            <li key={s.status} className="st-item" data-state={state}>
              <button
                type="button"
                className="st-step"
                aria-current={state === "current" ? "step" : undefined}
                onClick={() => state !== "current" && onChange(s.status)}
              >
                <span className="st-dot" aria-hidden="true">
                  <Icon />
                </span>
                <span className="st-label">{s.label}</span>
                <span className="sr-only">
                  {state === "done"
                    ? ", done. Move back here"
                    : state === "current"
                      ? ", where it is now"
                      : `, mark as ${s.label.toLowerCase()}`}
                </span>
                {/* The hint repeats the label's meaning; the button's name stays short. */}
                <span className="st-hint" aria-hidden="true">
                  {s.status === "new" && received ? received : s.hint}
                </span>
              </button>
            </li>
          );
        })}
      </ol>

      {declined ? (
        <div className="st-out" data-on>
          <LuCircleX className="st-out-icon" aria-hidden="true" />
          <p className="st-out-text">
            <strong>Declined.</strong> Not going ahead.
          </p>
          <button type="button" className="st-out-btn" onClick={() => onChange("new")}>
            <LuRotateCcw aria-hidden="true" /> Reopen
          </button>
        </div>
      ) : (
        <div className="st-out">
          <p className="st-note">Moving a step emails the client.</p>
          <button
            type="button"
            className="st-out-btn st-decline"
            onClick={() => onChange("declined")}
          >
            <LuBan aria-hidden="true" /> Decline
          </button>
        </div>
      )}
    </div>
  );
}
