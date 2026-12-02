import type { FinanceSummaryDto } from "@lifeos/shared";
import type { Db } from "../../lib/db";
import { userTimezone, todayIn } from "../tasks/series";
import { balancesFor } from "./accounts";
import { budgetLine, effectiveBudgets } from "./budgets";
import { num } from "./common";
import { monthRange } from "./period";

/**
 * Definitions (docs/rules.md): income = Σ income; expenses = Σ expenses − Σ refunds + debt repayments paid;
 * net cash flow = income + borrowed + repayments received − expenses. Transfers and debt payments are never income or expense. Month boundaries are
 * in the user's time zone. `month="all"` sums every month.
 */
export async function financeSummary(
  db: Db,
  userId: string,
  monthParam?: string,
): Promise<FinanceSummaryDto> {
  const tz = await userTimezone(db, userId);
  const allTime = monthParam === "all";
  const month = monthParam ?? todayIn(tz).slice(0, 7);
  let start: Date;
  let end: Date;
  if (allTime) {
    // Every month: from the first recorded transaction until now.
    const first = await db.transaction.aggregate({
      where: { userId, deletedAt: null },
      _min: { occurredAt: true },
    });
    end = new Date();
    start = first._min.occurredAt ?? end;
  } else {
    ({ start, end } = monthRange(month, tz));
  }

  const rows = await db.transaction.groupBy({
    by: ["type", "categoryId"],
    where: {
      userId,
      deletedAt: null,
      type: { in: ["INCOME", "EXPENSE", "REFUND"] },
      ...(allTime ? {} : { occurredAt: { gte: start, lt: end } }),
    },
    _sum: { amountMinor: true },
    _count: { _all: true },
  });
  let income = 0n;
  let transactionCount = 0;
  const net = new Map<string | null, bigint>(); // expenses − refunds per category
  for (const r of rows) {
    const amount = r._sum.amountMinor ?? 0n;
    transactionCount += r._count._all;
    if (r.type === "INCOME") income += amount;
    else net.set(r.categoryId, (net.get(r.categoryId) ?? 0n) + (r.type === "EXPENSE" ? amount : -amount));
  }
  const categoryExpenses = [...net.values()].reduce((s, v) => s + v, 0n);

  // Repayments move money but are not income or expense. They still change what is left, so they count in net cash flow.
  // Read from the debt payments themselves, so a repayment with an account is not counted twice.
  const payments = await db.debtPayment.findMany({
    where: { userId, ...(allTime ? {} : { paidAt: { gte: start, lt: end } }) },
    select: { amountMinor: true, debt: { select: { direction: true } } },
  });
  let repaid = 0n;
  let received = 0n;
  for (const p of payments) {
    if (p.debt.direction === "OWE") repaid += p.amountMinor;
    else received += p.amountMinor;
  }
  // Borrowed money is cash in, not income: it is never counted as income or expense.
  const borrowedAgg = await db.transaction.aggregate({
    where: { userId, deletedAt: null, type: "BORROWED", ...(allTime ? {} : { occurredAt: { gte: start, lt: end } }) },
    _sum: { amountMinor: true },
  });
  const borrowed = borrowedAgg._sum.amountMinor ?? 0n;
  // Repayments are spending (they leave your money), so they are part of the expense total.
  const expenses = categoryExpenses + repaid;

  // Budgets are set per month, so an all-time view has none.
  const budgets = allTime ? [] : await effectiveBudgets(db, userId, month);
  const lines = budgets.map((b) =>
    budgetLine(b.categoryId, b.limitMinor, net.get(b.categoryId) ?? 0n, {
      repeats: b.repeats,
      fromMonth: b.month,
    }),
  );
  const budgeted = budgets.reduce((s, b) => s + b.limitMinor, 0n);
  const budgetedSpent = budgets.reduce((s, b) => s + (net.get(b.categoryId) ?? 0n), 0n);

  const accounts = await db.account.findMany({
    where: { userId, archivedAt: null },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  const ledger = await balancesFor(
    db,
    userId,
    accounts.map((a) => a.id),
  );
  const accountBalances = accounts.map((a) => ({
    id: a.id,
    name: a.name,
    balance: a.openingBalanceMinor + (ledger.get(a.id) ?? 0n),
  }));
  const assets = accountBalances.reduce((s, a) => s + a.balance, 0n);

  const debts = await db.debt.findMany({
    where: { userId, deletedAt: null, status: { not: "CANCELLED" } },
    include: { payments: { select: { amountMinor: true } } },
  });
  let receivables = 0n;
  let liabilities = 0n;
  for (const d of debts) {
    const outstanding = d.originalAmountMinor - d.payments.reduce((s, p) => s + p.amountMinor, 0n);
    if (d.direction === "OWED") receivables += outstanding;
    else liabilities += outstanding;
  }

  return {
    month,
    period: { start: start.toISOString(), end: end.toISOString(), timezone: tz },
    currency: "BDT",
    transactionCount,
    incomeMinor: num(income),
    expensesMinor: num(expenses),
    borrowedMinor: num(borrowed),
    debtRepaidMinor: num(repaid),
    debtReceivedMinor: num(received),
    netCashFlowMinor: num(income + borrowed + received - expenses),
    expensesByCategory: [...net.entries()].map(([categoryId, amount]) => ({
      categoryId,
      amountMinor: num(amount),
    })),
    budgets: lines,
    budgetedMinor: num(budgeted),
    unbudgetedSpendMinor: num(categoryExpenses - budgetedSpent),
    accounts: accountBalances.map((a) => ({ id: a.id, name: a.name, balanceMinor: num(a.balance) })),
    assetsMinor: num(assets),
    receivablesMinor: num(receivables),
    liabilitiesMinor: num(liabilities),
    netWorthMinor: num(assets + receivables - liabilities),
  };
}
