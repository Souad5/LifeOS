-- CreateEnum
CREATE TYPE "HabitTracking" AS ENUM ('YES_NO', 'QUANTITY', 'DURATION');

-- CreateEnum
CREATE TYPE "HabitStatus" AS ENUM ('ACTIVE', 'PAUSED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "HabitLogStatus" AS ENUM ('COMPLETED', 'SKIPPED', 'INCOMPLETE');

-- CreateTable
CREATE TABLE "habits" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "tracking_type" "HabitTracking" NOT NULL DEFAULT 'YES_NO',
    "target_value" INTEGER,
    "unit" TEXT,
    "schedule" JSONB NOT NULL,
    "start_date" DATE NOT NULL,
    "end_date" DATE,
    "status" "HabitStatus" NOT NULL DEFAULT 'ACTIVE',
    "deleted_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "habits_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "habit_logs" (
    "id" UUID NOT NULL,
    "habit_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "local_date" DATE NOT NULL,
    "status" "HabitLogStatus" NOT NULL,
    "value" INTEGER,
    "note" TEXT,
    "completed_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "habit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "habits_user_id_deleted_at_idx" ON "habits"("user_id", "deleted_at");

-- CreateIndex
CREATE INDEX "habit_logs_user_id_local_date_idx" ON "habit_logs"("user_id", "local_date");

-- CreateIndex
CREATE UNIQUE INDEX "habit_logs_habit_id_local_date_key" ON "habit_logs"("habit_id", "local_date");

-- AddForeignKey
ALTER TABLE "habits" ADD CONSTRAINT "habits_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "habit_logs" ADD CONSTRAINT "habit_logs_habit_id_fkey" FOREIGN KEY ("habit_id") REFERENCES "habits"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "habit_logs" ADD CONSTRAINT "habit_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "habits" ADD CONSTRAINT "habits_dates_chk" CHECK ("end_date" IS NULL OR "end_date" >= "start_date");
ALTER TABLE "habit_logs" ADD CONSTRAINT "habit_logs_value_chk" CHECK ("value" IS NULL OR "value" >= 0);
