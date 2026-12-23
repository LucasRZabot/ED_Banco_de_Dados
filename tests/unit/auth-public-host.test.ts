import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { isCsrfOriginAllowed } from "next/dist/server/app-render/csrf-protection";
import {
  GROK_BUILD_ACTION_ORIGINS,
  applyPublicAuthHostHeaders,
  publicHostnameFromHeaders,
} from "@/lib/auth-public-host";

describe("origens das Server Actions no Grok Build", () => {
  it("next.config libera *.apps.grok.bot", () => {
    const src = readFileSync("next.config.ts", "utf8");
    expect(src).toMatch(/allowedOrigins:\s*\[\s*\.\.\.GROK_BUILD_ACTION_ORIGINS\s*\]/);
    expect(GROK_BUILD_ACTION_ORIGINS).toEqual(["*.apps.grok.bot", "**.apps.grok.bot"]);
  });

  it("CSRF do Next aceita o host público e recusa outros", () => {
    const allowed = [...GROK_BUILD_ACTION_ORIGINS];
    expect(isCsrfOriginAllowed("hspinhais-fat.apps.grok.bot", allowed)).toBe(true);
    expect(isCsrfOriginAllowed("other.apps.grok.bot", allowed)).toBe(true);
    expect(isCsrfOriginAllowed("evil.example.com", allowed)).toBe(false);
    expect(isCsrfOriginAllowed("apps.grok.bot", allowed)).toBe(false);
  });
});

describe("publicHostnameFromHeaders", () => {
  it("usa Origin *.apps.grok.bot e reescreve X-Forwarded-Host", () => {
    const headers = new Headers({
      origin: "https://hspinhais-fat.apps.grok.bot",
      host: "hspinhais-fat-apps-example.vercel.app",
      "x-forwarded-host": "hspinhais-fat-apps-example.vercel.app",
    });
    expect(publicHostnameFromHeaders(headers)).toBe("hspinhais-fat.apps.grok.bot");
    const next = applyPublicAuthHostHeaders(headers);
    expect(next.get("x-forwarded-host")).toBe("hspinhais-fat.apps.grok.bot");
    expect(next.get("host")).toBe("hspinhais-fat.apps.grok.bot");
  });

  it("ignora Origin que não é grok.bot", () => {
    const headers = new Headers({ origin: "https://evil.example.com" });
    expect(publicHostnameFromHeaders(headers)).toBeNull();
    expect(applyPublicAuthHostHeaders(headers)).toBe(headers);
  });
});
