import { NextResponse } from "next/server";
import NextAuth from "next-auth";
import { authConfig } from "@/auth.config";
import { applyPublicAuthHostHeaders } from "@/lib/auth-public-host";

const { auth } = NextAuth(authConfig);

export default auth((req) => {
  const headers = applyPublicAuthHostHeaders(req.headers);
  if (headers === req.headers) return;
  return NextResponse.next({ request: { headers } });
});

export const config = {
  // API e assets ficam de fora: as rotas de API validam a sessão por conta própria.
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|svg|ico)$).*)"],
};
