-- Borrowed money: cash that came in when a debt was recorded. It is not income.
ALTER TYPE "TxType" ADD VALUE 'BORROWED';

-- Links a BORROWED row to the debt it came from.
ALTER TABLE "transactions" ADD COLUMN "debt_id" UUID;
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_debt_id_fkey"
  FOREIGN KEY ("debt_id") REFERENCES "debts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
