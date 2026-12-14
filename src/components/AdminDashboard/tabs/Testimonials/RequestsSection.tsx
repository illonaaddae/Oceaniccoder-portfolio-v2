import React, { useCallback, useEffect, useState } from "react";
import { LuChevronRight } from "react-icons/lu";
import type { Testimonial } from "@/types";
import {
  getTestimonialRequests,
  type TestimonialRequest,
} from "@/services/api/testimonialRequests";
import { Alert, initials, shortDate } from "../shared/listKit";

/** The requests sent, reloaded when `reloadKey` changes (a testimonial came in). */
export function useTestimonialRequests(enabled: boolean, reloadKey: unknown) {
  const [requests, setRequests] = useState<TestimonialRequest[]>([]);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    let active = true;
    getTestimonialRequests().then(
      (r) => {
        if (!active) return;
        setRequests(r.requests);
        setError("");
      },
      (err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : "Couldn't load your requests.");
      },
    );
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => (enabled ? load() : undefined), [enabled, load, reloadKey]);

  /** Puts a just-sent request at the top without asking the server again. */
  const add = (r: TestimonialRequest) => setRequests((list) => [r, ...list]);
  return { requests, error, clearError: () => setError(""), add };
}

type Props = {
  requests: TestimonialRequest[];
  error: string;
  onDismissError: () => void;
  testimonials: Testimonial[];
  onOpen?: (t: Testimonial) => void;
};

/** Who was asked, and whether their words have come in. */
export function RequestsSection({ requests, error, onDismissError, testimonials, onOpen }: Props) {
  if (!requests.length && !error) return null;
  const byId = new Map(testimonials.map((t) => [t.$id, t]));
  const waiting = requests.filter((r) => r.status === "sent").length;

  const body = (r: TestimonialRequest) => (
    <>
      <span className="cw-who">
        <span className="cw-avatar" aria-hidden="true">
          {initials(r.name)}
        </span>
        <span className="cw-who-text">
          <span className="cw-name">{r.name}</span>
          <span className="cw-meta">
            <span className="sr-only">, </span>
            {r.email}
          </span>
        </span>
      </span>
      <span className="cw-status" data-tone={r.status === "received" ? "ok" : "info"}>
        <span className="sr-only">, status </span>
        {r.status === "received" ? "Received" : "Asked"}
      </span>
      <span className="cw-cell cw-date lp-date">
        <span className="sr-only">, asked </span>
        {shortDate(r.sentAt)}
      </span>
    </>
  );

  return (
    <section className="ts-requests" aria-labelledby="ts-requests-h">
      <div className="ts-requests-head">
        <h2 id="ts-requests-h" className="ts-requests-title">
          Requests
        </h2>
        <p className="cw-lede">
          {waiting ? `${waiting} not answered yet` : "Everyone you asked has answered"}
        </p>
      </div>
      {error && <Alert onDismiss={onDismissError}>{error}</Alert>}
      {requests.length > 0 && (
        <div className="cw-list">
          {/* eslint-disable-next-line jsx-a11y/no-redundant-roles -- Safari drops list semantics once list-style is none */}
          <ul role="list" aria-label="Testimonial requests">
            {requests.map((r) => {
              const answer = r.testimonialId ? byId.get(r.testimonialId) : undefined;
              return (
                <li key={r.id}>
                  {answer && onOpen ? (
                    <button
                      type="button"
                      className="cw-row lp-row ts-req-row"
                      aria-haspopup="dialog"
                      onClick={() => onOpen(answer)}
                    >
                      {body(r)}
                      <LuChevronRight className="cw-go" aria-hidden="true" />
                    </button>
                  ) : (
                    <div className="cw-row lp-row ts-req-row">
                      {body(r)}
                      <span className="cw-go" aria-hidden="true" />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}
