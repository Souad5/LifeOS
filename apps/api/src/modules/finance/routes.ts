import { Router } from "express";
import {
  budgetQuerySchema,
  removeBudgetQuerySchema,
  createAccountSchema,
  createContributionSchema,
  createDebtPaymentSchema,
  createDebtSchema,
  createSavingsGoalSchema,
  summaryQuerySchema,
  updateDebtSchema,
  updateSavingsGoalSchema,
  upsertBudgetSchema,
  createFinanceCategorySchema,
  createRecurringSchema,
  postRecurringSchema,
  skipRecurringSchema,
  updateRecurringSchema,
  createTransactionSchema,
  createTransferSchema,
  listTransactionsQuerySchema,
  updateAccountSchema,
  updateFinanceCategorySchema,
  updateTransactionSchema,
  updateTransferSchema,
} from "@lifeos/shared";
import { z } from "zod";
import { createOnce } from "../../lib/create";
import { asyncHandler, idParam, ok, parseWith } from "../../lib/http";
import { requireAuth } from "../../middleware/auth";
import type { AppContext } from "../../middleware/context";
import { removeBudget, setBudget } from "./budgets";
import { financeSummary } from "./summary";
import {
  createRecurring,
  listRecurring,
  postRecurring,
  skipRecurring,
  softDeleteRecurring,
  updateRecurring,
} from "./recurring";
import { addPayment, createDebt, listDebts, removePayment, softDeleteDebt, updateDebt } from "./debts";
import {
  addContribution,
  createSavings,
  listSavings,
  removeContribution,
  softDeleteSavings,
  updateSavings,
} from "./savings";
import { createAccount, deleteAccount, listAccounts, updateAccount } from "./accounts";
import {
  createFinanceCategory,
  deleteFinanceCategory,
  listFinanceCategories,
  renameFinanceCategory,
} from "./categories";
import {
  createTransaction,
  createTransfer,
  deleteTransfer,
  getTransaction,
  listTransactions,
  softDeleteTransaction,
  updateTransaction,
  updateTransfer,
} from "./transactions";

const flag = z.object({
  includeArchived: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
});
const kindQuery = z.object({ kind: z.enum(["income", "expense"]).optional() });

export function financeRoutes(ctx: AppContext) {
  const router = Router();
  router.use(requireAuth);
  const uid = (req: { auth?: { userId: string } }) => req.auth!.userId;
  const db = ctx.db;

  // accounts
  router.get(
    "/accounts",
    asyncHandler(async (req, res) =>
      ok(res, await listAccounts(db, uid(req), parseWith(flag, req.query).includeArchived)),
    ),
  );
  router.post(
    "/accounts",
    asyncHandler(async (req, res) =>
      ok(res, await createAccount(db, uid(req), parseWith(createAccountSchema, req.body)), 201),
    ),
  );
  router.patch(
    "/accounts/:id",
    asyncHandler(async (req, res) =>
      ok(res, await updateAccount(db, uid(req), idParam(req), parseWith(updateAccountSchema, req.body))),
    ),
  );
  router.delete(
    "/accounts/:id",
    asyncHandler(async (req, res) => {
      await deleteAccount(db, uid(req), idParam(req));
      ok(res, { id: idParam(req) });
    }),
  );

  // categories
  router.get(
    "/categories",
    asyncHandler(async (req, res) =>
      ok(res, await listFinanceCategories(db, uid(req), parseWith(kindQuery, req.query).kind)),
    ),
  );
  router.post(
    "/categories",
    asyncHandler(async (req, res) =>
      ok(
        res,
        await createFinanceCategory(db, uid(req), parseWith(createFinanceCategorySchema, req.body)),
        201,
      ),
    ),
  );
  router.patch(
    "/categories/:id",
    asyncHandler(async (req, res) =>
      ok(
        res,
        await renameFinanceCategory(
          db,
          uid(req),
          idParam(req),
          parseWith(updateFinanceCategorySchema, req.body).name,
        ),
      ),
    ),
  );
  router.delete(
    "/categories/:id",
    asyncHandler(async (req, res) => {
      await deleteFinanceCategory(db, uid(req), idParam(req));
      ok(res, { id: idParam(req) });
    }),
  );

  // transactions
  router.get(
    "/transactions",
    asyncHandler(async (req, res) =>
      ok(res, await listTransactions(db, uid(req), parseWith(listTransactionsQuerySchema, req.query))),
    ),
  );
  router.post(
    "/transactions",
    asyncHandler(async (req, res) => {
      const input = parseWith(createTransactionSchema, req.body);
      const r = await createOnce(db, req, "finance.transaction.create", input, (tx) =>
        createTransaction(tx, uid(req), input),
      );
      ok(res, r.body, r.status);
    }),
  );
  router.get(
    "/transactions/:id",
    asyncHandler(async (req, res) => ok(res, await getTransaction(db, uid(req), idParam(req)))),
  );
  router.patch(
    "/transactions/:id",
    asyncHandler(async (req, res) =>
      ok(
        res,
        await updateTransaction(db, uid(req), idParam(req), parseWith(updateTransactionSchema, req.body)),
      ),
    ),
  );
  router.delete(
    "/transactions/:id",
    asyncHandler(async (req, res) => {
      await softDeleteTransaction(db, uid(req), idParam(req));
      ok(res, { id: idParam(req) });
    }),
  );

  // transfers (two linked legs, handled as one unit)
  router.post(
    "/transfers",
    asyncHandler(async (req, res) => {
      const input = parseWith(createTransferSchema, req.body);
      const r = await createOnce(db, req, "finance.transfer.create", input, (tx) =>
        createTransfer(tx, uid(req), input),
      );
      ok(res, r.body, r.status);
    }),
  );
  router.patch(
    "/transfers/:id",
    asyncHandler(async (req, res) =>
      ok(res, await updateTransfer(db, uid(req), idParam(req), parseWith(updateTransferSchema, req.body))),
    ),
  );
  router.delete(
    "/transfers/:id",
    asyncHandler(async (req, res) => {
      await deleteTransfer(db, uid(req), idParam(req));
      ok(res, { id: idParam(req) });
    }),
  );

  // budgets + summary
  router.get(
    "/summary",
    asyncHandler(async (req, res) =>
      ok(res, await financeSummary(db, uid(req), parseWith(summaryQuerySchema, req.query).month)),
    ),
  );
  router.get(
    "/budgets",
    asyncHandler(async (req, res) =>
      ok(res, (await financeSummary(db, uid(req), parseWith(budgetQuerySchema, req.query).month)).budgets),
    ),
  );
  router.put(
    "/budgets",
    asyncHandler(async (req, res) =>
      ok(res, await setBudget(db, uid(req), parseWith(upsertBudgetSchema, req.body))),
    ),
  );
  router.delete(
    "/budgets",
    asyncHandler(async (req, res) => {
      const q = parseWith(removeBudgetQuerySchema, req.query);
      await removeBudget(db, uid(req), q.month, q.categoryId, q.scope);
      ok(res, { month: q.month, categoryId: q.categoryId });
    }),
  );

  // debts and receivables
  router.get(
    "/debts",
    asyncHandler(async (req, res) => ok(res, await listDebts(db, uid(req)))),
  );
  router.post(
    "/debts",
    asyncHandler(async (req, res) => {
      const input = parseWith(createDebtSchema, req.body);
      ok(res, await db.$transaction((tx) => createDebt(tx, uid(req), input)), 201);
    }),
  );
  router.patch(
    "/debts/:id",
    asyncHandler(async (req, res) =>
      ok(res, await updateDebt(db, uid(req), idParam(req), parseWith(updateDebtSchema, req.body))),
    ),
  );
  router.delete(
    "/debts/:id",
    asyncHandler(async (req, res) => {
      await softDeleteDebt(db, uid(req), idParam(req));
      ok(res, { id: idParam(req) });
    }),
  );
  router.post(
    "/debts/:id/payments",
    asyncHandler(async (req, res) => {
      const id = idParam(req);
      const input = parseWith(createDebtPaymentSchema, req.body);
      const r = await createOnce(db, req, `finance.debt.payment:${id}`, input, (tx) =>
        addPayment(tx, uid(req), id, input),
      );
      ok(res, r.body, r.status);
    }),
  );
  router.delete(
    "/debts/:id/payments/:pid",
    asyncHandler(async (req, res) =>
      ok(res, await removePayment(db, uid(req), idParam(req), idParam(req, "pid"))),
    ),
  );

  // savings goals
  router.get(
    "/savings",
    asyncHandler(async (req, res) => ok(res, await listSavings(db, uid(req)))),
  );
  router.post(
    "/savings",
    asyncHandler(async (req, res) =>
      ok(res, await createSavings(db, uid(req), parseWith(createSavingsGoalSchema, req.body)), 201),
    ),
  );
  router.patch(
    "/savings/:id",
    asyncHandler(async (req, res) =>
      ok(res, await updateSavings(db, uid(req), idParam(req), parseWith(updateSavingsGoalSchema, req.body))),
    ),
  );
  router.delete(
    "/savings/:id",
    asyncHandler(async (req, res) => {
      await softDeleteSavings(db, uid(req), idParam(req));
      ok(res, { id: idParam(req) });
    }),
  );
  router.post(
    "/savings/:id/contributions",
    asyncHandler(async (req, res) =>
      ok(
        res,
        await addContribution(db, uid(req), idParam(req), parseWith(createContributionSchema, req.body)),
        201,
      ),
    ),
  );
  router.delete(
    "/savings/:id/contributions/:cid",
    asyncHandler(async (req, res) => {
      await removeContribution(db, uid(req), idParam(req), idParam(req, "cid"));
      ok(res, { id: idParam(req, "cid") });
    }),
  );

  router.get(
    "/recurring",
    asyncHandler(async (req, res) => ok(res, await listRecurring(db, uid(req)))),
  );
  router.post(
    "/recurring",
    asyncHandler(async (req, res) => {
      const input = parseWith(createRecurringSchema, req.body);
      const r = await createOnce(db, req, "finance.recurring.create", input, (tx) =>
        createRecurring(tx, uid(req), input),
      );
      ok(res, r.body, r.status);
    }),
  );
  router.patch(
    "/recurring/:id",
    asyncHandler(async (req, res) =>
      ok(res, await updateRecurring(db, uid(req), idParam(req), parseWith(updateRecurringSchema, req.body))),
    ),
  );
  router.delete(
    "/recurring/:id",
    asyncHandler(async (req, res) => {
      await softDeleteRecurring(db, uid(req), idParam(req));
      ok(res, { id: idParam(req) });
    }),
  );
  router.post(
    "/recurring/:id/post",
    asyncHandler(async (req, res) =>
      ok(res, await postRecurring(db, uid(req), idParam(req), parseWith(postRecurringSchema, req.body))),
    ),
  );
  router.post(
    "/recurring/:id/skip",
    asyncHandler(async (req, res) =>
      ok(
        res,
        await skipRecurring(db, uid(req), idParam(req), parseWith(skipRecurringSchema, req.body).dueDate),
      ),
    ),
  );

  return router;
}
