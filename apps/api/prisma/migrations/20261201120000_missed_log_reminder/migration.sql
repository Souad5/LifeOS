-- Reminder when nothing was logged in a day: the local date of the last reminder sent.
ALTER TABLE "user_preferences" ADD COLUMN "missed_log_reminder_date" TEXT;
