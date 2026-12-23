import { NextRequest } from "next/server";
import { handlers } from "@/auth";
import { applyPublicAuthHostHeaders } from "@/lib/auth-public-host";

function withPublicAuthHost(handler: (req: NextRequest) => Promise<Response>) {
  return (req: NextRequest) => {
    const headers = applyPublicAuthHostHeaders(req.headers);
    return handler(headers === req.headers ? req : new NextRequest(req, { headers }));
  };
}

export const GET = withPublicAuthHost(handlers.GET);
export const POST = withPublicAuthHost(handlers.POST);
