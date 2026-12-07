# Finance plan setup: create the funds it needs (short design)

Approved by the owner on 2026-12-06 ("okay build it").

## Why

The owner opened Plan setup with no funds yet. "Rent fund", "Short-term pot"
and "Long-term pot" were dropdowns whose only choice was "None", and she
couldn't tell what they were for. "Spending category for transport" was also
confusing. Setup should work for someone who has never opened Funds.

## What

- Plan settings create the funds the plan needs, in the same save as the
  settings (one server write, so the version guard never sees two writes):
  - **Rent fund** (group rent), with "Rent for the year (GH₵)" and "Rent
    renews on" fields that become its target and target date. Both optional.
  - **Emergency fund** (group emergency), created when there is no active
    one, because savings go there until it holds N months of living costs.
  - **Short-term pot** and **Long-term pot** (group wealth: investments that
    are never spent from).
- When matching funds already exist (rent funds for rent, wealth funds for
  the pots), the slot is a dropdown of those funds plus "Create a new one".
  With none, there is no dropdown: the form says what will be created.
  "None" is gone.
- Each slot has a one-line plain explanation.
- "Spending category for transport" leaves the form. The saved value is kept
  (default "Transport").
- Savings %, emergency months and short-term % move under "More settings"
  (closed by default) with their defaults shown.

## Server

`saveProfile` takes an optional `newFunds` object with the keys `rent`,
`emergency`, `shortTerm` and `longTerm`. Each value holds fund fields, and
the group is set by the key. Each new fund is created in the same batch as
the profile, and the profile's matching reference points at it. Unknown
keys, or a key given together with a fund id for the same slot, are refused.

## Approaches considered

- **Chosen: create in one write with the profile.** It is atomic, and a
  failure leaves nothing half made.
- Client creates funds one by one and then saves the profile: rejected.
  Each write moves the ledger version, so it needs reload juggling, and a
  failure halfway leaves stray funds.
- Send her to Funds first: rejected. That is what confused her.

## Left to the builder

Copy, layout and default fund names ("Rent", "Emergency fund",
"Short-term pot", "Long-term pot").
