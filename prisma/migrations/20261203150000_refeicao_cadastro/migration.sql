CREATE SEQUENCE "meal_templates_code_seq";

ALTER TABLE "meal_templates" ADD COLUMN "code" INTEGER;
UPDATE "meal_templates" SET "code" = nextval('"meal_templates_code_seq"') WHERE "code" IS NULL;
ALTER TABLE "meal_templates" ALTER COLUMN "code" SET NOT NULL;
ALTER TABLE "meal_templates" ALTER COLUMN "code" SET DEFAULT nextval('"meal_templates_code_seq"');
ALTER SEQUENCE "meal_templates_code_seq" OWNED BY "meal_templates"."code";
SELECT setval('"meal_templates_code_seq"', (SELECT COALESCE(MAX("code"), 1) FROM "meal_templates"));
CREATE UNIQUE INDEX "meal_templates_code_key" ON "meal_templates"("code");

ALTER TABLE "meal_templates" ADD COLUMN "description" TEXT NOT NULL DEFAULT '';
ALTER TABLE "meal_templates" ADD COLUMN "servedAt" TEXT NOT NULL DEFAULT '';
ALTER TABLE "meal_templates" ADD COLUMN "durationMinutes" INTEGER;
ALTER TABLE "meal_templates" ADD COLUMN "forPatients" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "meal_templates" ADD COLUMN "forProfessionals" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "meal_templates" ADD COLUMN "reportGroup" TEXT NOT NULL DEFAULT '';
ALTER TABLE "meal_templates" ADD COLUMN "organization" TEXT NOT NULL DEFAULT '';
ALTER TABLE "meal_templates" ADD COLUMN "facility" TEXT NOT NULL DEFAULT '';
