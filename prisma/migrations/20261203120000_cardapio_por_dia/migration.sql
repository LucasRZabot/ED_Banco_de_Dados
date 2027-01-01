-- O mesmo alimento do almoço pode entrar em dias diferentes do cardápio.
ALTER TABLE "menu_components" ADD COLUMN "servedOn" DATE;

UPDATE "menu_components" AS c
SET "servedOn" = sub.day
FROM (
  SELECT c2.id,
    (
      SELECT gs::date
      FROM "menus" m
      CROSS JOIN LATERAL generate_series(m."startsOn", m."endsOn", interval '1 day') AS gs
      WHERE m.id = c2."menuId"
        AND EXTRACT(DOW FROM gs)::int = (
          CASE c2."weekday"
            WHEN 'SUNDAY' THEN 0
            WHEN 'MONDAY' THEN 1
            WHEN 'TUESDAY' THEN 2
            WHEN 'WEDNESDAY' THEN 3
            WHEN 'THURSDAY' THEN 4
            WHEN 'FRIDAY' THEN 5
            WHEN 'SATURDAY' THEN 6
          END
        )
      ORDER BY gs
      LIMIT 1
    ) AS day
  FROM "menu_components" c2
) AS sub
WHERE c.id = sub.id AND sub.day IS NOT NULL;

UPDATE "menu_components" AS c
SET "servedOn" = m."startsOn"
FROM "menus" m
WHERE m.id = c."menuId" AND c."servedOn" IS NULL;

ALTER TABLE "menu_components" ALTER COLUMN "servedOn" SET NOT NULL;

DROP INDEX "menu_components_menuId_sourceItemId_key";
DROP INDEX "menu_components_menuId_weekday_service_position_idx";

CREATE UNIQUE INDEX "menu_components_menuId_servedOn_service_sourceItemId_key" ON "menu_components"("menuId", "servedOn", "service", "sourceItemId");
CREATE INDEX "menu_components_menuId_servedOn_service_position_idx" ON "menu_components"("menuId", "servedOn", "service", "position");
