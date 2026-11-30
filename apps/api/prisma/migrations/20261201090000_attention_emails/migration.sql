-- Email alerts for things that need attention, and the record of what was last emailed.
ALTER TABLE "user_preferences"
    ADD COLUMN "attention_emails" BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN "attention_email_key" TEXT;
