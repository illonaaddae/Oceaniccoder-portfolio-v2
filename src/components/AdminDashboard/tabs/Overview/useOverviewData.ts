import { useCallback, useEffect, useRef, useState } from "react";
import type { Invoice } from "@/types";
import type { Payment } from "@/services/api/payments";
import type { QuoteSummary } from "@/types/quote";
import { getInvoices } from "@/services/api/invoices";
import { getPayments } from "@/services/api/payments";
import { getBookings, type Booking } from "@/services/api/bookings";
import { quoteAdmin } from "@/services/api/quotes";

export const OVERVIEW_TIMEOUT_MS = 15_000;

/** One source: its rows once loaded, or why it couldn't load. */
export interface Slot<T> {
  data: T[] | null;
  error: string | null;
}

export interface OverviewData {
  loading: boolean;
  quotes: Slot<QuoteSummary>;
  invoices: Slot<Invoice>;
  payments: Slot<Payment>;
  bookings: Slot<Booking>;
  reload: () => void;
}

const empty = <T>(): Slot<T> => ({ data: null, error: null });

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const id = setTimeout(() => reject(new Error("timed out")), ms);
    p.then(
      (v) => {
        clearTimeout(id);
        resolve(v);
      },
      (e: unknown) => {
        clearTimeout(id);
        reject(e instanceof Error ? e : new Error(String(e)));
      },
    );
  });
}

async function settle<T>(p: Promise<T[]>, what: string): Promise<Slot<T>> {
  try {
    return { data: await withTimeout(p, OVERVIEW_TIMEOUT_MS), error: null };
  } catch (e) {
    const why = e instanceof Error && e.message === "timed out" ? " (it took too long)" : "";
    return { data: null, error: `Couldn't load ${what}${why}.` };
  }
}

/**
 * The money and bookings the admin Overview needs, read in parallel. Each
 * source fails on its own, so one slow API doesn't blank the page. The
 * read-only dashboard asks for none of it.
 */
export function useOverviewData(enabled: boolean): OverviewData {
  const [state, setState] = useState(() => ({
    loading: enabled,
    quotes: empty<QuoteSummary>(),
    invoices: empty<Invoice>(),
    payments: empty<Payment>(),
    bookings: empty<Booking>(),
  }));
  const run = useRef(0);

  const load = useCallback(async () => {
    const id = ++run.current;
    setState((s) => ({ ...s, loading: true }));
    const [quotes, invoices, payments, bookings] = await Promise.all([
      settle(
        quoteAdmin<{ quotes: QuoteSummary[] }>("list").then((r) => r.quotes),
        "quotes",
      ),
      settle(getInvoices(), "invoices"),
      settle(getPayments(), "payments"),
      settle(getBookings(), "bookings"),
    ]);
    // A newer load, or leaving the page, wins.
    if (id !== run.current) return;
    setState({ loading: false, quotes, invoices, payments, bookings });
  }, []);

  useEffect(() => {
    if (!enabled) return;
    void load();
    // Leaving the page drops any answer still on its way.
    const runs = run;
    return () => {
      runs.current++;
    };
  }, [enabled, load]);

  return { ...state, reload: () => void load() };
}
