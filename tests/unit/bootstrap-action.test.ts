import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const signIn = vi.fn();
vi.mock("@/auth", () => ({
  signIn: (...args: unknown[]) => signIn(...args),
  signOut: vi.fn(),
}));

const transaction = vi.fn();
vi.mock("@/lib/db", () => ({
  db: { $transaction: (...args: unknown[]) => transaction(...args) },
}));

vi.mock("@/lib/dal", () => ({ requireUser: vi.fn() }));
vi.mock("@/lib/password", async (importOriginal) => {
  const orig = await importOriginal<typeof import("@/lib/password")>();
  return { ...orig, hashPassword: vi.fn(async () => "hashed") };
});

import { bootstrapFirstAdmin } from "@/app/(auth)/actions";

function form(overrides: Record<string, string> = {}) {
  const data = new FormData();
  data.set("name", "Tecnico da Informatica");
  data.set("email", "ti@hospital.local");
  data.set("password", "SenhaForte12");
  data.set("confirmPassword", "SenhaForte12");
  data.set("setupSecret", "xxxxxxxxxxxxxxxx");
  for (const [k, v] of Object.entries(overrides)) data.set(k, v);
  return data;
}

describe("bootstrapFirstAdmin", () => {
  beforeEach(() => {
    signIn.mockReset();
    transaction.mockReset();
    process.env.BOOTSTRAP_SECRET = "bootstrap-secret-16";
  });

  it("devolve erro em português quando o código de setup é inválido", async () => {
    const state = await bootstrapFirstAdmin(undefined, form({ setupSecret: "codigo-errado-16xx" }));
    expect(state).toEqual({ error: "Código de setup inválido." });
    expect(transaction).not.toHaveBeenCalled();
    expect(signIn).not.toHaveBeenCalled();
  });

  it("não propaga falha do signIn depois de criar o ADMIN", async () => {
    transaction.mockImplementation(async (fn: (tx: { user: { count: () => Promise<number>; create: () => Promise<void> } }) => Promise<void>) => {
      await fn({ user: { count: async () => 0, create: async () => undefined } });
    });
    signIn.mockRejectedValue(new Error("OAuthCallbackError"));

    const state = await bootstrapFirstAdmin(undefined, form({ setupSecret: "bootstrap-secret-16" }));
    expect(transaction).toHaveBeenCalled();
    expect(state).toEqual({ redirectTo: "/login" });
  });
});
