/* global module */
// A copy of src/utils/finance/bills.ts for the daily bill reminders
// (api/bill-reminders-due). src/utils/finance/bills.test.ts checks that both
// give the same month; change them together.

const SOON_DAYS = 3;

const norm = (category) => category.trim().toLowerCase();
const monthOf = (date) => date.slice(0, 7);
const daysFrom = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

function dueOn(month, day) {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${month}-${String(Math.min(day, last)).padStart(2, "0")}`;
}

function billsThisMonth(bills, txns, month, today) {
  const spent = new Map();
  for (const t of txns)
    if (t.type === "expense" && monthOf(t.date) === month)
      spent.set(norm(t.category), (spent.get(norm(t.category)) ?? 0) + t.amountMinor);

  const rows = (bills ?? [])
    .filter((b) => !b.archived)
    .map((bill) => {
      const paidMinor = spent.get(norm(bill.category)) ?? 0;
      const leftMinor = Math.max(0, bill.amountMinor - paidMinor);
      if (bill.type === "prepaid")
        return {
          bill,
          paidMinor,
          leftMinor,
          dueOn: null,
          daysLeft: null,
          state: paidMinor > bill.amountMinor ? "over" : "within",
        };
      const due = dueOn(month, bill.dueDay);
      const daysLeft = daysFrom(today, due);
      return {
        bill,
        paidMinor,
        leftMinor,
        dueOn: due,
        daysLeft,
        state:
          leftMinor === 0
            ? "paid"
            : daysLeft < 0
              ? "overdue"
              : daysLeft <= SOON_DAYS
                ? "soon"
                : "due",
      };
    })
    .sort((a, b) =>
      a.dueOn && b.dueOn
        ? a.dueOn.localeCompare(b.dueOn) || a.bill.name.localeCompare(b.bill.name)
        : a.dueOn
          ? -1
          : b.dueOn
            ? 1
            : a.bill.name.localeCompare(b.bill.name),
    );

  const totalMinor = rows.reduce((acc, r) => acc + r.bill.amountMinor, 0);
  const paidMinor = rows.reduce((acc, r) => acc + Math.min(r.paidMinor, r.bill.amountMinor), 0);
  return { rows, totalMinor, paidMinor, leftMinor: totalMinor - paidMinor };
}

module.exports = { billsThisMonth, SOON_DAYS };
