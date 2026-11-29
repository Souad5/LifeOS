-- A budget can repeat every month from its month onward (until stopped).
ALTER TABLE "budgets" ADD COLUMN "repeats" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "repeat_until" TEXT;
