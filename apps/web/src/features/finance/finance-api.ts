import type {
  AccountDto,
  BudgetLineDto,
  CreateAccountInput,
  CreateDebtInput,
  CreateRecurringInput,
  CreateTransactionInput,
  CreateTransferInput,
  DebtDto,
  FinanceCategoryDto,
  FinanceSummaryDto,
  RecurringDto,
  SavingsGoalDto,
  TransactionDto,
  UpdateRecurringInput,
} from "@lifeos/shared";
import { api } from "@/lib/api";

const idem = (key: string) => ({ "Idempotency-Key": key });
const qs = (p: Record<string, string | undefined>) => {
  const s = new URLSearchParams(Object.entries(p).filter(([, v]) => v) as [string, string][]).toString();
  return s ? `?${s}` : "";
};

export const getSummary = (month: string) => api<FinanceSummaryDto>(`/finance/summary${qs({ month })}`);

export const listAccounts = (includeArchived = false) =>
  api<AccountDto[]>(`/finance/accounts${includeArchived ? "?includeArchived=true" : ""}`);
export const createAccount = (body: CreateAccountInput) =>
  api<AccountDto>("/finance/accounts", { method: "POST", body });
export const updateAccount = (
  id: string,
  body: { archived?: boolean; name?: string; type?: string; openingBalanceMinor?: number },
) => api<AccountDto>(`/finance/accounts/${id}`, { method: "PATCH", body });
export const deleteAccount = (id: string) =>
  api<{ id: string }>(`/finance/accounts/${id}`, { method: "DELETE" });

export const listCategories = (kind?: "income" | "expense") =>
  api<FinanceCategoryDto[]>(`/finance/categories${qs({ kind })}`);
export const createCategory = (body: { name: string; kind: "income" | "expense" }) =>
  api<FinanceCategoryDto>("/finance/categories", { method: "POST", body });
export const deleteCategory = (id: string) =>
  api<{ id: string }>(`/finance/categories/${id}`, { method: "DELETE" });

export interface TxFilters {
  accountId?: string;
  type?: string;
  /** ISO instants, from inclusive, to exclusive. */
  from?: string;
  to?: string;
  cursor?: string;
}
export const listTransactions = (f: TxFilters = {}) =>
  api<{ items: TransactionDto[]; nextCursor: string | null }>(
    `/finance/transactions${qs({ limit: "100", ...f })}`,
  );
export const createTransaction = (body: CreateTransactionInput, key: string) =>
  api<TransactionDto>("/finance/transactions", { method: "POST", body, headers: idem(key) });
export const updateTransaction = (id: string, body: Partial<CreateTransactionInput>) =>
  api<TransactionDto>(`/finance/transactions/${id}`, { method: "PATCH", body });
export const deleteTransaction = (id: string) =>
  api<{ id: string }>(`/finance/transactions/${id}`, { method: "DELETE" });
export const createTransfer = (body: CreateTransferInput, key: string) =>
  api<TransactionDto[]>("/finance/transfers", { method: "POST", body, headers: idem(key) });
export const deleteTransfer = (groupId: string) =>
  api<{ id: string }>(`/finance/transfers/${groupId}`, { method: "DELETE" });

export const listBudgets = (month: string) => api<BudgetLineDto[]>(`/finance/budgets${qs({ month })}`);
export const setBudget = (body: {
  month: string;
  categoryId: string;
  limitMinor: number;
  repeats?: boolean;
}) => api("/finance/budgets", { method: "PUT", body });
/** `scope: "repeat"` only ends the repeating from `month`; the default removes the budget from `month` on. */
export const removeBudget = (month: string, categoryId: string, scope?: "budget" | "repeat") =>
  api(`/finance/budgets${qs({ month, categoryId, scope })}`, { method: "DELETE" });

export const listDebts = () => api<DebtDto[]>("/finance/debts");
export const createDebt = (body: CreateDebtInput) => api<DebtDto>("/finance/debts", { method: "POST", body });
export const updateDebt = (id: string, body: { cancelled?: boolean }) =>
  api<DebtDto>(`/finance/debts/${id}`, { method: "PATCH", body });
export const deleteDebt = (id: string) => api<{ id: string }>(`/finance/debts/${id}`, { method: "DELETE" });
export const addDebtPayment = (
  id: string,
  body: { amountMinor: number; paidAt: string; accountId?: string | null },
  key: string,
) => api<DebtDto>(`/finance/debts/${id}/payments`, { method: "POST", body, headers: idem(key) });
export const removeDebtPayment = (id: string, paymentId: string) =>
  api<DebtDto>(`/finance/debts/${id}/payments/${paymentId}`, { method: "DELETE" });

export const listSavings = () => api<SavingsGoalDto[]>("/finance/savings");
export const createSavings = (body: {
  name: string;
  targetAmountMinor: number;
  targetDate?: string | null;
}) => api<SavingsGoalDto>("/finance/savings", { method: "POST", body });
export const deleteSavings = (id: string) =>
  api<{ id: string }>(`/finance/savings/${id}`, { method: "DELETE" });
export const addContribution = (id: string, body: { amountMinor: number; contributedAt: string }) =>
  api(`/finance/savings/${id}/contributions`, { method: "POST", body });
export const removeContribution = (id: string, contributionId: string) =>
  api(`/finance/savings/${id}/contributions/${contributionId}`, { method: "DELETE" });

export const listRecurring = () => api<RecurringDto[]>("/finance/recurring");
export const createRecurring = (body: CreateRecurringInput, key: string) =>
  api<RecurringDto>("/finance/recurring", { method: "POST", body, headers: idem(key) });
export const updateRecurring = (id: string, body: UpdateRecurringInput) =>
  api<RecurringDto>(`/finance/recurring/${id}`, { method: "PATCH", body });
export const deleteRecurring = (id: string) =>
  api<{ id: string }>(`/finance/recurring/${id}`, { method: "DELETE" });
export const postRecurring = (id: string, body: { dueDate: string; amountMinor?: number }) =>
  api<{ transaction: TransactionDto; recurring: RecurringDto }>(`/finance/recurring/${id}/post`, {
    method: "POST",
    body,
  });
export const skipRecurring = (id: string, dueDate: string) =>
  api<RecurringDto>(`/finance/recurring/${id}/skip`, { method: "POST", body: { dueDate } });
