import { z } from "zod";

/** Largest single amount accepted: ৳100 billion in paisa. Well inside the safe-integer range. */
export const MAX_MINOR = 10_000_000_000_000;

export const ACCOUNT_TYPES = ["cash", "bank", "mobile_wallet", "other"] as const;
export const TX_INPUT_TYPES = ["income", "expense", "refund"] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];
export type TxInputType = (typeof TX_INPUT_TYPES)[number];
export type TxType =
  | "income"
  | "expense"
  | "refund"
  | "transfer_out"
  | "transfer_in"
  | "debt_payment_out"
  | "debt_payment_in"
  | "borrowed";

const uuid = z.string().uuid();
const isoInstant = z.string().datetime();
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");
const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Use YYYY-MM");
const name = z.string().trim().min(1, "Required").max(80);
/** Positive amount in paisa. */
export const amountMinor = z
  .number()
  .int("Amount must be in whole paisa")
  .min(1, "Enter an amount above zero")
  .max(MAX_MINOR);
const text = (max: number) => z.string().trim().max(max);

// ---- accounts ------------------------------------------------------------------------
export const createAccountSchema = z.object({
  name,
  type: z.enum(ACCOUNT_TYPES),
  /** Can be negative (e.g. an overdrawn account). */
  openingBalanceMinor: z.number().int().min(-MAX_MINOR).max(MAX_MINOR).optional(),
});
export const updateAccountSchema = z
  .object({
    name: name.optional(),
    type: z.enum(ACCOUNT_TYPES).optional(),
    openingBalanceMinor: z.number().int().min(-MAX_MINOR).max(MAX_MINOR).optional(),
    archived: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, "Provide at least one field");
export type CreateAccountInput = z.infer<typeof createAccountSchema>;

// ---- categories ----------------------------------------------------------------------
export const createFinanceCategorySchema = z.object({ name, kind: z.enum(["income", "expense"]) });
export const updateFinanceCategorySchema = z.object({ name });

// ---- transactions --------------------------------------------------------------------
const tags = z.array(z.string().trim().min(1).max(30)).max(5);
const txFields = z.object({
  accountId: uuid,
  categoryId: uuid.nullable().optional(),
  amountMinor,
  occurredAt: isoInstant,
  description: text(500).nullable().optional(),
  tags: tags.optional(),
});
export const createTransactionSchema = txFields.extend({ type: z.enum(TX_INPUT_TYPES) });
export const updateTransactionSchema = txFields
  .partial()
  .refine((v) => Object.keys(v).length > 0, "Provide at least one field");
export type CreateTransactionInput = z.infer<typeof createTransactionSchema>;
export type UpdateTransactionInput = z.infer<typeof updateTransactionSchema>;

export const createTransferSchema = z
  .object({
    fromAccountId: uuid,
    toAccountId: uuid,
    amountMinor,
    occurredAt: isoInstant,
    description: text(500).nullable().optional(),
  })
  .refine((v) => v.fromAccountId !== v.toAccountId, {
    message: "Choose two different accounts",
    path: ["toAccountId"],
  });
export const updateTransferSchema = z
  .object({
    fromAccountId: uuid.optional(),
    toAccountId: uuid.optional(),
    amountMinor: amountMinor.optional(),
    occurredAt: isoInstant.optional(),
    description: text(500).nullable().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, "Provide at least one field");
export type CreateTransferInput = z.infer<typeof createTransferSchema>;

export const listTransactionsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: uuid.optional(),
  from: isoInstant.optional(),
  to: isoInstant.optional(),
  accountId: uuid.optional(),
  categoryId: uuid.optional(),
  type: z.enum(["income", "expense", "refund", "transfer", "debt_payment", "borrowed"]).optional(),
});
export type ListTransactionsQuery = z.infer<typeof listTransactionsQuerySchema>;

// ---- budgets -------------------------------------------------------------------------
export const upsertBudgetSchema = z.object({
  month,
  categoryId: uuid,
  limitMinor: z.number().int().min(0).max(MAX_MINOR),
  /** Use the same budget for this month and every later month, until it is stopped or replaced. */
  repeats: z.boolean().optional(),
});
export const budgetQuerySchema = z.object({ month });
/**
 * What DELETE /budgets removes: `budget` (default) = the budget from this month on; `repeat` = only the repeating
 * from this month on (the budgets themselves, including one set for this month, stay).
 */
export const removeBudgetQuerySchema = budgetQuerySchema.extend({
  categoryId: uuid,
  scope: z.enum(["budget", "repeat"]).optional(),
});
/** `month=all` sums every month (no budgets, since those belong to a month). */
export const summaryQuerySchema = z.object({ month: month.or(z.literal("all")).optional() });

// ---- debts ---------------------------------------------------------------------------
export const createDebtSchema = z
  .object({
    direction: z.enum(["owe", "owed"]),
    counterparty: name,
    originalAmountMinor: amountMinor,
    dueDate: isoDate.nullable().optional(),
    note: text(1000).nullable().optional(),
    /** "I owe": the money was received into this account. Creates a borrowed cash-in (not income). */
    accountId: uuid.nullable().optional(),
    receivedAt: isoInstant.optional(),
  })
  .refine((v) => !v.accountId || v.direction === "owe", {
    message: "Only money you borrow can be received into an account",
    path: ["accountId"],
  });
export const updateDebtSchema = z
  .object({
    counterparty: name.optional(),
    dueDate: isoDate.nullable().optional(),
    note: text(1000).nullable().optional(),
    cancelled: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, "Provide at least one field");
export const createDebtPaymentSchema = z.object({
  amountMinor,
  paidAt: isoInstant,
  /** Optional: when given, the repayment also moves money in/out of that account (never income/expense). */
  accountId: uuid.nullable().optional(),
  note: text(500).nullable().optional(),
});
export type CreateDebtInput = z.infer<typeof createDebtSchema>;

// ---- savings -------------------------------------------------------------------------
export const createSavingsGoalSchema = z.object({
  name,
  targetAmountMinor: amountMinor,
  targetDate: isoDate.nullable().optional(),
});
export const updateSavingsGoalSchema = z
  .object({
    name: name.optional(),
    targetAmountMinor: amountMinor.optional(),
    targetDate: isoDate.nullable().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, "Provide at least one field");
export const createContributionSchema = z.object({
  amountMinor,
  contributedAt: isoInstant,
  note: text(500).nullable().optional(),
});

// ---- DTOs (all money is integer paisa) ----------------------------------------------
export interface AccountDto {
  id: string;
  name: string;
  type: AccountType;
  currency: "BDT";
  openingBalanceMinor: number;
  /** Opening balance + every ledger entry. Derived on read, never stored. */
  balanceMinor: number;
  archived: boolean;
}
export interface FinanceCategoryDto {
  id: string;
  name: string;
  kind: "income" | "expense";
}
export interface TransactionDto {
  id: string;
  type: TxType;
  /** Null for a repayment that was not paid from an account. */
  accountId: string | null;
  categoryId: string | null;
  amountMinor: number;
  occurredAt: string;
  description: string | null;
  tags: string[];
  /** Both legs of a transfer share this id. */
  transferGroupId: string | null;
  /** The other account of a transfer leg. */
  counterAccountId: string | null;
}
export interface BudgetLineDto {
  categoryId: string;
  limitMinor: number;
  /** Expenses minus refunds in the category for the month. */
  spentMinor: number;
  remainingMinor: number;
  /** The budget repeats every month from `fromMonth`. */
  repeats: boolean;
  /** The month the budget was set in. An earlier month than the one shown means it carries over. */
  fromMonth: string;
  /** spent ÷ limit; null when the limit is zero. */
  percentUsed: number | null;
  state: "ok" | "warning" | "over";
}
export interface DebtDto {
  id: string;
  direction: "owe" | "owed";
  counterparty: string;
  originalAmountMinor: number;
  paidMinor: number;
  outstandingMinor: number;
  dueDate: string | null;
  status: "open" | "settled" | "cancelled";
  note: string | null;
  payments: {
    id: string;
    amountMinor: number;
    paidAt: string;
    accountId: string | null;
    note: string | null;
  }[];
}
export interface SavingsGoalDto {
  id: string;
  name: string;
  targetAmountMinor: number;
  savedMinor: number;
  percent: number;
  targetDate: string | null;
  contributions: { id: string; amountMinor: number; contributedAt: string; note: string | null }[];
}
export interface FinanceSummaryDto {
  /** YYYY-MM, or "all" for every month together. */
  month: string;
  period: { start: string; end: string; timezone: string };
  currency: "BDT";
  /** How many active income/expense/refund entries fall in the month, so the UI can say "nothing recorded". */
  transactionCount: number;
  incomeMinor: number;
  expensesMinor: number;
  /** Money received from loans in the month. Cash in, never income. */
  borrowedMinor: number;
  /** Repayments of debts I owe that were paid in the month. Already included in expensesMinor. */
  debtRepaidMinor: number;
  /** Repayments of money owed to me that came in during the month (money in). */
  debtReceivedMinor: number;
  /** Income + borrowed + repayments received − expenses: what is left of the month's money. */
  netCashFlowMinor: number;
  expensesByCategory: { categoryId: string | null; amountMinor: number }[];
  budgets: BudgetLineDto[];
  budgetedMinor: number;
  /** Net spending in categories that have no budget this month (including uncategorised). */
  unbudgetedSpendMinor: number;
  accounts: { id: string; name: string; balanceMinor: number }[];
  assetsMinor: number;
  receivablesMinor: number;
  liabilitiesMinor: number;
  netWorthMinor: number;
}
