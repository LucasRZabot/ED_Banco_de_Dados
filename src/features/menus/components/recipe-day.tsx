"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { MealService } from "@/generated/prisma/enums";
import { RECIPE_SERVICES } from "../labels";
import { MealItemManager, type MealFoodRow } from "./meal-item-manager";

export type RecipeServiceGroup = {
  service: MealService;
  label: string;
  templateId: string;
  items: MealFoodRow[];
};

export function RecipeDay({
  slug,
  groups,
  initialService,
}: {
  slug: string;
  groups: RecipeServiceGroup[];
  initialService: MealService;
}) {
  const router = useRouter();
  const [service, setService] = useState<MealService>(
    RECIPE_SERVICES.includes(initialService as (typeof RECIPE_SERVICES)[number]) ? initialService : "LUNCH",
  );
  const group = groups.find((item) => item.service === service) ?? groups[0];

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap gap-2">
        {groups.map((item) => (
          <Button
            key={item.service}
            size="sm"
            variant={item.service === service ? "default" : "outline"}
            onClick={() => {
              setService(item.service);
              router.replace(`/nutricao/refeicoes/${slug}?servico=${item.service}`);
            }}
          >
            {item.label} ({item.items.length})
          </Button>
        ))}
      </div>
      {group ? (
        <Card>
          <CardHeader>
            <CardTitle>{group.label}</CardTitle>
            <CardDescription>
              Inclua, edite ou exclua os alimentos. Eles ficam disponíveis para entrar no cardápio.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <MealItemManager templateId={group.templateId} items={group.items} />
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
