// The projects card's catch-up button: the AI writes CV text for every shown
// site project that has none, one project at a time, and it goes straight on
// the CV marked "Written by AI". New and edited projects get theirs when they
// are saved (api/manage), so this is for the ones that were already there.
import { useState } from "react";
import { cvApi } from "@/services/api/cv";
import { Button, FormError, muted, useFocusAfterRender } from "../Finance/ui";
import type { SectionRow } from "./cvItems";
import type { CvState } from "./useCv";

const projectCount = (n: number) => `${n} ${n === 1 ? "project" : "projects"}`;

export function AutoTextButton({ rows, state }: { rows: SectionRow[]; state: CvState }) {
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const focusLater = useFocusAfterRender();
  const { ai, publish, version } = state.data;
  // CV-only projects have no site page to write from; they keep "Draft with AI".
  const waiting = rows.filter((r) => r.waiting && r.record);
  // Like "Draft with AI", it goes once today's AI use is spent.
  const offer = ai.enabled && waiting.length > 0 && ai.used < ai.cap;
  if (!offer && !progress && !error) return null;

  async function run() {
    if (progress) return;
    const list = waiting;
    setError(null);
    let wrote = 0;
    let problem: string | null = null;
    try {
      for (const [i, row] of list.entries()) {
        const text = `Writing ${i + 1} of ${list.length}…`;
        setProgress(text);
        state.announce(text);
        await cvApi.writeWithAi(row.id);
        wrote += 1;
      }
    } catch (err) {
      problem = `${err instanceof Error ? err.message : "Couldn't write that."} Wrote ${wrote} of ${list.length}.`;
    }
    // One rebuild for the whole run, not one per project. While paused (after
    // a rollback) the public CV stays as it is.
    if (wrote > 0 && publish && !publish.paused) {
      try {
        await cvApi.updatePublic(version);
      } catch {
        problem = `${problem ?? ""} Couldn't update the public CV; use Update it now.`.trim();
      }
    }
    await state.reload();
    setProgress(null);
    setError(problem);
    if (!problem) state.announce(`Wrote CV text for ${projectCount(wrote)}`);
    // The button goes once nothing is waiting; focus the first written row.
    if (list[0]) focusLater(() => document.getElementById(`cv-row-${list[0].id}-name`));
  }

  return (
    <div className="mb-3 space-y-2">
      {(offer || progress) && (
        <>
          <p className="text-xs" style={muted}>
            Projects without CV text are left off your CV. The AI can write it from each project's
            page; you can edit any of it.
          </p>
          <Button variant="primary" disabled={progress !== null} onClick={() => void run()}>
            {progress ?? `Write CV text with AI for ${projectCount(waiting.length)}`}
          </Button>
        </>
      )}
      <FormError message={error} />
    </div>
  );
}
