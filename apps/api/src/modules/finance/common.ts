import type { TxType } from "@lifeos/shared";
import type { TxType as DbTxType } from "@prisma/client";
import { AppError } from "../../lib/errors";

/** Money columns are BigInt paisa; the API speaks plain integers (all within Number's safe range, see MAX_MINOR). */
export const num = (b: bigint | number): number => Number(b);

/** Effect of each ledger entry type on its account's balance. */
export const SIGN: Record<DbTxType, 1 | -1> = {
  INCOME: 1,
  EXPENSE: -1,
  REFUND: 1,
  TRANSFER_OUT: -1,
  TRANSFER_IN: 1,
  DEBT_PAYMENT_OUT: -1,
  DEBT_PAYMENT_IN: 1,
  BORROWED: 1,
};

export const lowerType = (t: DbTxType): TxType => t.toLowerCase() as TxType;

export const bad = (field: string, message: string) =>
  new AppError("VALIDATION_ERROR", "Some fields are invalid", { [field]: message });

export const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
export const asDate = (s: string | null | undefined) => (s ? new Date(`${s}T00:00:00.000Z`) : s);
