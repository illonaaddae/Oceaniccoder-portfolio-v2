import { formatMinor, formatDate } from "@/utils/quoteMath";

/** Shared looks for the plan page: design tokens only, 44px targets. */
export const fieldCls =
  "w-full min-h-11 rounded-xl border px-3 text-base bg-[var(--bg-primary)] text-[var(--text-primary)] border-[var(--border-subtle)]";
export const primaryBtn =
  "inline-flex w-full sm:w-auto min-h-12 items-center justify-center rounded-xl px-6 font-semibold text-white disabled:opacity-60";
export const secondaryBtn =
  "inline-flex min-h-11 items-center justify-center rounded-xl border px-4 font-semibold border-[var(--border-subtle)] text-[var(--text-primary)] disabled:opacity-60";
export const choiceCls =
  "flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border p-4 border-[var(--border-subtle)] has-[:checked]:border-[var(--accent-teal)]";
export const radioCls = "mt-0.5 h-5 w-5 shrink-0 accent-[var(--accent-teal)]";

export const money = (minor: number, currency: string) => formatMinor(minor, currency);
/** "19 Jan 2027" for a "2027-01-19" day. */
export const day = (iso: string | null | undefined) => formatDate(iso ? `${iso}T12:00:00Z` : null);
