import { describe, it, expect, vi, afterEach } from "vitest";
import {
  cancelPlan,
  checkPlanPayment,
  choosePlan,
  fetchPlanPage,
  payPlan,
  switchPlanMethod,
} from "./maintenancePlan";
import { planAccessTarget } from "./access";

const ref = { id: "q1", s: "sig/+=" };
const ok = (body: unknown) =>
  vi.fn().mockImplementation(async () => new Response(JSON.stringify(body), { status: 200 }));

afterEach(() => vi.unstubAllGlobals());

describe("maintenance plan service", () => {
  it("loads the page with the signed link, and the admin preview flag", async () => {
    const fetchMock = ok({ page: { title: "Store" } });
    vi.stubGlobal("fetch", fetchMock);
    expect(await fetchPlanPage(ref, { admin: true })).toEqual({ title: "Store" });
    expect(fetchMock.mock.calls[0][0]).toBe("/api/quote-plan?id=q1&s=sig%2F%2B%3D&admin=1");
  });

  it("posts each action with the link", async () => {
    const fetchMock = ok({ ok: true });
    vi.stubGlobal("fetch", fetchMock);
    await choosePlan(ref, {
      planId: "care",
      period: "month",
      method: "card",
      email: "a@b.co",
      consent: true,
    });
    await payPlan(ref, { email: "a@b.co", channel: "momo", network: "mtn" });
    await cancelPlan(ref);
    await switchPlanMethod(ref, { method: "card", consent: true });
    const bodies = fetchMock.mock.calls.map((c) => JSON.parse(c[1].body));
    expect(bodies).toEqual([
      {
        action: "choose",
        planId: "care",
        period: "month",
        method: "card",
        email: "a@b.co",
        consent: true,
        id: "q1",
        s: "sig/+=",
      },
      { action: "pay", email: "a@b.co", channel: "momo", network: "mtn", id: "q1", s: "sig/+=" },
      { action: "cancel", id: "q1", s: "sig/+=" },
      { action: "method", method: "card", consent: true, id: "q1", s: "sig/+=" },
    ]);
  });

  it("checks a payment by reference", async () => {
    const fetchMock = ok({ state: "paid" });
    vi.stubGlobal("fetch", fetchMock);
    expect(await checkPlanPayment(ref, "Q-1-M1-1-AB")).toEqual({ state: "paid" });
    expect(fetchMock.mock.calls[0][0]).toBe(
      "/api/quote-plan?id=q1&s=sig%2F%2B%3D&reference=Q-1-M1-1-AB",
    );
  });

  it("unlocks through quote-access with the plan link", async () => {
    const fetchMock = ok({ locked: true });
    vi.stubGlobal("fetch", fetchMock);
    await planAccessTarget(ref).send();
    expect(fetchMock.mock.calls[0][0]).toBe("/api/quote-access");
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      action: "send",
      plan: { id: "q1", s: "sig/+=" },
    });
  });
});
