-- AlterTable
ALTER TABLE "tasks" ADD COLUMN     "taskId" TEXT,
ALTER COLUMN "description" DROP NOT NULL;

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "userId" TEXT;
