-- CreateEnum
CREATE TYPE "GoalCategory" AS ENUM ('CAREER', 'FINANCIAL', 'LEARNING', 'WELLNESS', 'PERSONAL', 'CUSTOM');

-- CreateEnum
CREATE TYPE "GoalStatus" AS ENUM ('NOT_STARTED', 'IN_PROGRESS', 'COMPLETED', 'PAUSED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "GoalProgressMethod" AS ENUM ('MANUAL', 'MILESTONES', 'MEASURABLE');

-- CreateEnum
CREATE TYPE "MilestoneStatus" AS ENUM ('OPEN', 'COMPLETED');

-- AlterTable
ALTER TABLE "tasks" ADD COLUMN     "goal_id" UUID;

-- CreateTable
CREATE TABLE "goals" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "notes" TEXT,
    "category" "GoalCategory" NOT NULL DEFAULT 'PERSONAL',
    "custom_category" TEXT,
    "priority" "TaskPriority" NOT NULL DEFAULT 'MEDIUM',
    "status" "GoalStatus" NOT NULL DEFAULT 'NOT_STARTED',
    "target_date" DATE,
    "completed_at" TIMESTAMPTZ,
    "progress_method" "GoalProgressMethod" NOT NULL DEFAULT 'MANUAL',
    "manual_percent" INTEGER NOT NULL DEFAULT 0,
    "target_value" INTEGER,
    "current_value" INTEGER NOT NULL DEFAULT 0,
    "unit" TEXT,
    "deleted_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "goals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "milestones" (
    "id" UUID NOT NULL,
    "goal_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "due_date" DATE,
    "status" "MilestoneStatus" NOT NULL DEFAULT 'OPEN',
    "completed_at" TIMESTAMPTZ,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "milestones_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "goals_user_id_deleted_at_idx" ON "goals"("user_id", "deleted_at");

-- CreateIndex
CREATE INDEX "milestones_goal_id_sort_order_idx" ON "milestones"("goal_id", "sort_order");

-- CreateIndex
CREATE INDEX "tasks_user_id_goal_id_idx" ON "tasks"("user_id", "goal_id");

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_goal_id_fkey" FOREIGN KEY ("goal_id") REFERENCES "goals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goals" ADD CONSTRAINT "goals_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "milestones" ADD CONSTRAINT "milestones_goal_id_fkey" FOREIGN KEY ("goal_id") REFERENCES "goals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "milestones" ADD CONSTRAINT "milestones_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "goals" ADD CONSTRAINT "goals_manual_percent_chk" CHECK ("manual_percent" BETWEEN 0 AND 100);
ALTER TABLE "goals" ADD CONSTRAINT "goals_values_chk" CHECK ("current_value" >= 0 AND ("target_value" IS NULL OR "target_value" > 0));
ALTER TABLE "goals" ADD CONSTRAINT "goals_completed_at_chk" CHECK (("status" = 'COMPLETED') = ("completed_at" IS NOT NULL));
ALTER TABLE "goals" ADD CONSTRAINT "goals_custom_category_chk" CHECK ("category" <> 'CUSTOM' OR "custom_category" IS NOT NULL);
ALTER TABLE "milestones" ADD CONSTRAINT "milestones_completed_at_chk" CHECK (("status" = 'COMPLETED') = ("completed_at" IS NOT NULL));
