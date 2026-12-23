import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { MealRegistry } from "@/features/menus/components/meal-registry";
import { listMealRegistry } from "@/features/menus/queries";

export const metadata: Metadata = { title: "Refeições" };

export default function MealsPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <MealsContent />
    </Suspense>
  );
}

async function MealsContent() {
  const meals = await listMealRegistry();

  return (
    <div className="grid gap-3">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight">Refeições</h2>
        <p className="text-sm text-muted-foreground">Menu &gt; Refeições</p>
      </div>
      <MealRegistry meals={meals} />
    </div>
  );
}
