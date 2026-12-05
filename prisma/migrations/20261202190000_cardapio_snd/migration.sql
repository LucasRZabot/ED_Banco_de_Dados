-- AlterEnum
ALTER TYPE "Role" ADD VALUE 'NUTRITION';

-- CreateEnum
CREATE TYPE "Weekday" AS ENUM ('MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY');

-- CreateEnum
CREATE TYPE "MealService" AS ENUM ('BREAKFAST', 'LUNCH', 'SNACK', 'DINNER', 'SUPPER');

-- CreateEnum
CREATE TYPE "RecipeType" AS ENUM ('STANDARD', 'SOFT', 'PUREED', 'LIQUID', 'LOW_SODIUM', 'DIABETES', 'ENTERAL');

-- CreateTable
CREATE TABLE "meal_templates" (
    "id" TEXT NOT NULL,
    "weekday" "Weekday" NOT NULL,
    "service" "MealService" NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "meal_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "meal_items" (
    "id" TEXT NOT NULL,
    "templateId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "quantity" DECIMAL(10,3) NOT NULL,
    "unit" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "meal_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "menus" (
    "id" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "startsOn" DATE NOT NULL,
    "endsOn" DATE NOT NULL,
    "recipeType" "RecipeType" NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "menus_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "menu_components" (
    "id" TEXT NOT NULL,
    "menuId" TEXT NOT NULL,
    "weekday" "Weekday" NOT NULL,
    "service" "MealService" NOT NULL,
    "sourceItemId" TEXT,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "quantity" DECIMAL(10,3) NOT NULL,
    "unit" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "menu_components_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "meal_templates_weekday_service_key" ON "meal_templates"("weekday", "service");

-- CreateIndex
CREATE INDEX "meal_items_templateId_position_idx" ON "meal_items"("templateId", "position");

-- CreateIndex
CREATE INDEX "menus_startsOn_endsOn_idx" ON "menus"("startsOn", "endsOn");

-- CreateIndex
CREATE INDEX "menus_createdById_idx" ON "menus"("createdById");

-- CreateIndex
CREATE UNIQUE INDEX "menu_components_menuId_sourceItemId_key" ON "menu_components"("menuId", "sourceItemId");

-- CreateIndex
CREATE INDEX "menu_components_menuId_weekday_service_position_idx" ON "menu_components"("menuId", "weekday", "service", "position");

-- CreateIndex
CREATE INDEX "menu_components_sourceItemId_idx" ON "menu_components"("sourceItemId");

-- AddForeignKey
ALTER TABLE "meal_items" ADD CONSTRAINT "meal_items_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "meal_templates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "menus" ADD CONSTRAINT "menus_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "menu_components" ADD CONSTRAINT "menu_components_menuId_fkey" FOREIGN KEY ("menuId") REFERENCES "menus"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "menu_components" ADD CONSTRAINT "menu_components_sourceItemId_fkey" FOREIGN KEY ("sourceItemId") REFERENCES "meal_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "meal_items" ADD CONSTRAINT "meal_items_quantity_chk" CHECK ("quantity" > 0);
ALTER TABLE "meal_items" ADD CONSTRAINT "meal_items_name_chk" CHECK (btrim("name") <> '');
ALTER TABLE "meal_items" ADD CONSTRAINT "meal_items_unit_chk" CHECK ("unit" IN ('KG', 'G', 'MG', 'L', 'ML', 'UN'));

ALTER TABLE "menus" ADD CONSTRAINT "menus_description_chk" CHECK (btrim("description") <> '');
ALTER TABLE "menus" ADD CONSTRAINT "menus_period_chk" CHECK ("endsOn" >= "startsOn");

ALTER TABLE "menu_components" ADD CONSTRAINT "menu_components_quantity_chk" CHECK ("quantity" > 0);
ALTER TABLE "menu_components" ADD CONSTRAINT "menu_components_name_chk" CHECK (btrim("name") <> '');
ALTER TABLE "menu_components" ADD CONSTRAINT "menu_components_unit_chk" CHECK ("unit" IN ('KG', 'G', 'MG', 'L', 'ML', 'UN'));
