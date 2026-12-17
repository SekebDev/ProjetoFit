-- AlterTable
ALTER TABLE "PlanExercise" ADD COLUMN     "label" TEXT,
ADD COLUMN     "optional" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "perSide" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "restMaxSec" INTEGER,
ADD COLUMN     "rirMax" INTEGER,
ADD COLUMN     "rirMin" INTEGER,
ADD COLUMN     "supersetGroup" TEXT,
ADD COLUMN     "technique" TEXT,
ADD COLUMN     "techniqueScope" TEXT NOT NULL DEFAULT 'LAST';

-- AlterTable
ALTER TABLE "SetLog" ADD COLUMN     "drops" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "partialReps" INTEGER;

-- AlterTable
ALTER TABLE "WorkoutPlan" ADD COLUMN     "phases" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "startDate" DATE;
