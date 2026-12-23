import "@/lib/auth-host";
import type { NextAuthConfig } from "next-auth";
import { canAccessPath, homePathFor, type AppRole } from "@/lib/roles";

const PUBLIC_PATHS = ["/login"];

const maxAgeHours = Number(process.env.AUTH_SESSION_MAX_AGE_HOURS ?? 10);

/**
 * Configuração sem Prisma/bcrypt, usada pelo proxy. O proxy só faz o redirecionamento grosso
 * a partir do JWT; a autorização de verdade é refeita no servidor (lib/dal.ts) contra o banco.
 */
export const authConfig = {
  pages: { signIn: "/login" },
  session: { strategy: "jwt", maxAge: maxAgeHours * 60 * 60 },
  providers: [],
  callbacks: {
    authorized({ auth, request: { nextUrl } }) {
      const { pathname } = nextUrl;
      const role = auth?.user?.role as AppRole | undefined;

      if (PUBLIC_PATHS.some((p) => pathname === p)) return true;
      // Host error/callback URLs like /login/callback must not go through Auth.js.
      if (pathname.startsWith("/login/")) return Response.redirect(new URL("/login", nextUrl));
      if (!auth?.user) return false;

      if (pathname === "/") return Response.redirect(new URL(homePathFor(role), nextUrl));
      if (!canAccessPath(role, pathname)) return Response.redirect(new URL(homePathFor(role), nextUrl));
      return true;
    },
    jwt({ token, user }) {
      if (user) {
        token.id = user.id!;
        token.role = user.role;
        token.sessionVersion = user.sessionVersion ?? 0;
      }
      return token;
    },
    session({ session, token }) {
      session.user.id = token.id;
      session.user.role = token.role;
      session.user.sessionVersion = token.sessionVersion ?? 0;
      return session;
    },
  },
} satisfies NextAuthConfig;
