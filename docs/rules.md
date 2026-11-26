# Business rules (approved decisions; tests must encode these)

## Money

- BDT stored as **integer paisa** (1 ৳ = 100 paisa) in `BigInt` columns; never floats. One `money` module parses/formats. Amounts in the API are integer minor units.
- Display: taka with 2 decimals. Parsing user input rounds half-up at 2 decimals only at the input boundary.

## Time

- Instants: `timestamptz` (UTC). Date-only concepts (habit log day, journal date, budget month) are `DATE` in the user's time zone.
- Recurring items store local wall time + IANA zone and generate occurrences in that zone.
- Report ranges are half-open `[start, end)` in the user's zone; week start follows the preference.

## Finance

- **Transfers** = two linked ledger legs (shared `transfer_group_id`); excluded from income/expense/net cash flow; total owned funds unchanged.
- **Balance** = opening balance + ledger sum, derived, never stored as a mutable counter.
- **Refund** = a negative expense in the same category (reduces expense totals and budget usage).
- **Debt repayment** = `debt_payment` row reducing the outstanding amount; it creates a ledger movement only if the user selects an account, and is never income/expense. Overpayment rejected.
- **Savings contributions** = explicit records, not income minus expenses.
- Financial writes run in a DB transaction with an idempotency key.

## Goals

Each goal has exactly one progress method: `manual`, `milestones` (completed/total) or `measurable` (current/target). Methods are never mixed. A goal is never auto-completed by date.

## Habits

Adherence = completed ÷ eligible scheduled days; skipped and unscheduled days are excluded. Streaks neither break nor extend on unscheduled or skipped days.

## Tasks

Completed ≠ cancelled. Reopen clears `completed_at`. Overdue is derived (open + past due), never stored. Recurrence is generated idempotently via unique `(series_id, occurrence_date)`.

## Reports

Missing data is `null` (shown as "not recorded"), never 0. Transfers are excluded from income/expense. Month comparisons use equal-length comparable periods.
