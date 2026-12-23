import {
  Banknote,
  Bell,
  CalendarDays,
  ClipboardList,
  FileSignature,
  FileText,
  LayoutDashboard,
  Receipt,
  Building,
  Users,
  UtensilsCrossed,
  type LucideIcon,
} from "lucide-react";
import type { AppRole } from "@/lib/roles";

export type NavItem = {
  title: string;
  href: string;
  icon: LucideIcon;
  roles: readonly AppRole[];
  /** Módulo ainda não implementado: aparece desabilitado com selo "Em breve". */
  soon?: boolean;
};

export type NavGroup = { label: string; items: NavItem[] };

export const NAV_GROUPS: NavGroup[] = [
  {
    label: "Geral",
    items: [
      { title: "Dashboard", href: "/dashboard", icon: LayoutDashboard, roles: ["FINANCEIRO"] },
      { title: "Chamados", href: "/chamados", icon: ClipboardList, roles: ["FINANCEIRO", "REQUESTER"] },
      { title: "Notificações", href: "/notificacoes", icon: Bell, roles: ["FINANCEIRO", "REQUESTER"] },
    ],
  },
  {
    label: "Financeiro",
    items: [
      { title: "Orçamentos", href: "/orcamentos", icon: FileText, roles: ["FINANCEIRO"] },
      { title: "Notas Fiscais", href: "/notas-fiscais", icon: Receipt, roles: ["FINANCEIRO", "REQUESTER"] },
      { title: "Boletos", href: "/boletos", icon: Banknote, roles: ["FINANCEIRO"] },
      { title: "Contratos", href: "/contratos", icon: FileSignature, roles: ["FINANCEIRO"] },
    ],
  },
  {
    label: "Nutrição",
    items: [
      { title: "Cardápios", href: "/nutricao/cardapios", icon: UtensilsCrossed, roles: ["NUTRITION"] },
      { title: "Refeições", href: "/nutricao/refeicoes", icon: CalendarDays, roles: ["NUTRITION"] },
    ],
  },
  {
    label: "Administração",
    items: [
      { title: "Usuários", href: "/admin/usuarios", icon: Users, roles: ["ADMIN"] },
      { title: "Setores", href: "/admin/setores", icon: Building, roles: ["ADMIN"] },
    ],
  },
];

export function navGroupsFor(role: AppRole) {
  return NAV_GROUPS.map((g) => ({ ...g, items: g.items.filter((i) => i.roles.includes(role)) })).filter(
    (g) => g.items.length > 0,
  );
}

export function titleForPath(pathname: string) {
  const all = NAV_GROUPS.flatMap((g) => g.items);
  const match = all
    .filter((i) => pathname === i.href || pathname.startsWith(`${i.href}/`))
    .sort((a, b) => b.href.length - a.href.length)[0];
  return match?.title ?? "";
}
