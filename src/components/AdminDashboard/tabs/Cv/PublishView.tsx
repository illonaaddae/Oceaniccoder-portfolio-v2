// Puts the CV at a public link, keeps every published version and can put an
// old one back. After the first publish the server rebuilds the PDF after
// each change (api/shared/cv/publish.js); a rollback pauses that.
import { useState } from "react";
import { cvApi } from "@/services/api/cv";
import type { CvPublishResult, CvVersion } from "@/types/cv";
import { useConfirm } from "../../ConfirmContext";
import { Button, Card, FormError, muted, strong, useFocusAfterRender } from "../Finance/ui";
import { Badge } from "./fields";
import type { CvState } from "./useCv";

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
const dateOf = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

/** The public link, with the live version so a cached older copy isn't served. */
export const publicUrl = (latestUrl: string, current: number) => `${latestUrl}?v=${current}`;

function publishedMessage(result: CvPublishResult): string {
  if (result.status === "published" && result.behind)
    return `Published version ${result.version}, but the public link couldn't be updated. Try Update it now.`;
  if (result.status === "published") return `Published version ${result.version}`;
  if (result.status === "synced") return `Your public CV now shows version ${result.version}`;
  return "Your public CV is up to date";
}

/** A heading made focusable, so focus has somewhere to land after a change. */
function focusable(el: HTMLElement | null | undefined) {
  if (el && !el.hasAttribute("tabindex")) el.tabIndex = -1;
  return el;
}

/**
 * One request at a time, its error, and the change itself through
 * state.mutate. The button pressed often goes once the data reloads, so
 * `focusAfter` says where keyboard focus goes instead.
 */
function useRun(state: CvState, focusAfter: () => HTMLElement | null | undefined) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const focusLater = useFocusAfterRender();
  async function run<T>(
    change: (version: string | null) => Promise<T>,
    done: (result: T) => string,
    fallback: string,
  ) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await state.mutate(change);
      state.announce(done(result));
      focusLater(() => focusable(focusAfter()));
    } catch (err) {
      setError(err instanceof Error ? err.message : fallback);
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, run };
}

/**
 * Shown above every view when the public file is older than the live
 * version: the last automatic update failed. Not an alert: nothing is lost,
 * and the owner can update it when she likes.
 */
export function BehindBanner({ state }: { state: CvState }) {
  // The banner goes once the link is up to date: focus the steps below it.
  const { busy, error, run } = useRun(
    state,
    () =>
      document.querySelector<HTMLElement>("[data-cv-view] section h2") ??
      document.querySelector<HTMLElement>("[data-cv-view]"),
  );
  const p = state.data.publish;
  if (!p || (!p.behind && p.current === p.synced)) return null;
  return (
    <div
      className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border p-4"
      style={{
        background: "var(--status-pending-bg)",
        borderColor: "var(--status-pending-border)",
        color: "var(--status-pending-text)",
      }}
    >
      <p className="text-sm">
        <strong>Your public CV is behind.</strong>{" "}
        <span>The link still serves an older version.</span>
      </p>
      <Button
        disabled={busy}
        onClick={() =>
          void run((v) => cvApi.updatePublic(v), publishedMessage, "Couldn't update the public CV.")
        }
      >
        {busy ? "Updating…" : "Update it now"}
      </Button>
      <FormError message={error} />
    </div>
  );
}

function VersionItem({
  v,
  live,
  busy,
  onOpen,
  onRollback,
}: {
  v: CvVersion;
  live: boolean;
  busy: boolean;
  onOpen: () => void;
  onRollback: () => void;
}) {
  return (
    <li
      className="flex flex-wrap items-center justify-between gap-3 border-t py-3 first:border-t-0"
      style={{ borderColor: "var(--border-subtle)" }}
    >
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-2 text-sm font-semibold" style={strong}>
          <span>Version {v.version}</span>
          {live && (
            <>
              <span className="sr-only">, </span>
              <Badge>Live</Badge>
            </>
          )}
        </p>
        <p className="text-sm tabular-nums" style={muted}>
          {dateOf(v.publishedAt)} · {plural(v.pages, "page")} · {v.trigger}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="quiet"
          label={`Open version ${v.version} (opens in a new tab)`}
          onClick={onOpen}
        >
          Open
        </Button>
        {!live && (
          <Button disabled={busy} label={`Roll back to version ${v.version}`} onClick={onRollback}>
            Roll back
          </Button>
        )}
      </div>
    </li>
  );
}

export function PublishView({ state }: { state: CvState }) {
  const confirm = useConfirm();
  const { busy, error, run } = useRun(state, () =>
    document.querySelector<HTMLElement>('[data-view="publish"] h2'),
  );
  const [openError, setOpenError] = useState<string | null>(null);
  const p = state.data.publish;

  async function publishFirst() {
    const ok = await confirm({
      message: "Publish your CV?",
      description:
        "It is built from what is saved now and put at a link anyone can open. After this it updates itself each time you change something.",
      confirmLabel: "Publish",
      variant: "success",
    });
    if (!ok) return;
    await run((v) => cvApi.publish(v), publishedMessage, "Couldn't publish your CV.");
  }

  async function rollback(n: number) {
    const ok = await confirm({
      message: `Roll back to version ${n}?`,
      description:
        "The public link serves that version again. Automatic updates pause, so your next change doesn't replace it.",
      confirmLabel: "Roll back",
    });
    if (!ok) return;
    await run(
      (v) => cvApi.rollback(n, v),
      () => `Rolled back to version ${n}. Automatic updates are paused`,
      "Couldn't roll back.",
    );
  }

  async function openVersion(n: number) {
    setOpenError(null);
    // Opened on the click itself: Safari blocks a tab opened after a request.
    const tab = window.open("", "_blank");
    if (tab) tab.opener = null;
    try {
      const { url } = await cvApi.openVersion(n);
      if (tab) tab.location.href = url;
      else window.open(url, "_blank", "noopener");
    } catch (err) {
      tab?.close();
      setOpenError(err instanceof Error ? err.message : "Couldn't open that version.");
    }
  }

  if (!p) {
    return (
      <Card title="Public CV">
        <p className="mb-3 max-w-prose text-sm" style={muted}>
          Your CV isn&apos;t public yet. Publishing builds it from what is saved now and puts it at
          a link you can share. After that it updates itself each time you change something, and
          every version is kept here.
        </p>
        <Button variant="primary" disabled={busy} onClick={() => void publishFirst()}>
          {busy ? "Publishing…" : "Publish my CV"}
        </Button>
        <div className="mt-3">
          <FormError message={error} />
        </div>
      </Card>
    );
  }

  const setAuto = (on: boolean) =>
    run(
      (v) => cvApi.setAutoUpdate(on, v),
      () => (on ? "Automatic updates are on" : "Automatic updates are paused"),
      "Couldn't change automatic updates.",
    );

  return (
    <div className="space-y-4">
      <Card title="Public CV">
        <p className="mb-3 max-w-prose text-sm" style={muted}>
          {p.paused
            ? `Automatic updates are paused. Version ${p.current} stays live until you turn them back on or publish again.`
            : `Version ${p.current} is live. It updates itself each time you change something.`}
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <a
            href={publicUrl(p.latestUrl, p.current)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4"
            style={strong}
          >
            Open your public CV<span className="sr-only"> (opens in a new tab)</span>
          </a>
          {p.paused ? (
            <>
              <Button variant="primary" disabled={busy} onClick={() => void setAuto(true)}>
                Turn automatic updates back on
              </Button>
              <Button
                disabled={busy}
                onClick={() =>
                  void run((v) => cvApi.publish(v), publishedMessage, "Couldn't publish your CV.")
                }
              >
                Publish now
              </Button>
            </>
          ) : (
            <Button disabled={busy} onClick={() => void setAuto(false)}>
              Pause automatic updates
            </Button>
          )}
        </div>
        <div className="mt-3">
          <FormError message={error} />
        </div>
      </Card>
      <Card title="History">
        <p className="mb-2 text-sm" style={muted}>
          Every published version, newest first. Old versions open for you only.
        </p>
        {/* eslint-disable-next-line jsx-a11y/no-redundant-roles -- Safari drops list semantics once list-style is none */}
        <ol role="list" aria-label="Published versions">
          {p.versions.map((v) => (
            <VersionItem
              key={v.version}
              v={v}
              live={v.version === p.current}
              busy={busy}
              onOpen={() => void openVersion(v.version)}
              onRollback={() => void rollback(v.version)}
            />
          ))}
        </ol>
        <FormError message={openError} />
      </Card>
    </div>
  );
}
