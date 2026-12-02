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
- **Debt repayment** = `debt_payment` row reducing the outstanding amount. It is spending: it counts in the expense total (and so in "Left this month"), whether or not it was paid from an account. It creates a ledger movement only if the user selects an account. Overpayment rejected.
- **Borrowed money** = `BORROWED` cash-in, created when a debt you owe is recorded with the account it was received into. It is cash, never income. It adds to the account balance and to "Left this month".
- **Net cash flow** ("Left this month") = income + borrowed + repayments received − expenses, where expenses already include debt repayments paid.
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

## Recurrence

- Rule kinds: `daily`, `every_n_days`, `weekdays`, `monthly_day` (day 31 clamps to the month's last day), each with an optional `until` date **or** `count` (the first N occurrences of the series).
- Occurrences are real task rows generated from today through today + 60 days (inclusive) in the user's zone, at the series' local wall time and IANA zone (spring-forward gaps resolve to the next valid time). Unique `(series_id, occurrence_date)` keeps generation idempotent; deleted occurrences are never regenerated.
- Edit scopes: **this** edits one row and detaches it from later series edits; **series** updates the template and open, untouched rows from today on; **future** ends the old series the day before, starts a new one (remaining `count` is carried over) and moves open untouched rows. Completed, cancelled, detached and deleted rows are never overwritten; their dates are recorded in the new series' `skipDates` so they are not generated twice. On the first occurrence, `future` behaves like `series`.
- Delete scopes mirror edit scopes and only remove open occurrences; the series then ends.
