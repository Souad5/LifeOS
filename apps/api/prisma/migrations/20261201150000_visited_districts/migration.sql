-- CreateTable
CREATE TABLE "visited_districts" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "district_code" TEXT NOT NULL,
    "visited_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "visited_districts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "visited_districts_user_id_district_code_key" ON "visited_districts"("user_id", "district_code");

-- AddForeignKey
ALTER TABLE "visited_districts" ADD CONSTRAINT "visited_districts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
