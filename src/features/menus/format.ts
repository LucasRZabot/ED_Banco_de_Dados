export function decimalToInput(value: { toString(): string }) {
  const raw = value.toString();
  if (!raw.includes(".")) return raw;
  const [int, frac] = raw.split(".");
  const trimmed = frac.replace(/0+$/, "");
  return trimmed ? `${int}.${trimmed}` : int;
}

export function formatQuantity(value: string) {
  const n = Number(value);
  if (!Number.isFinite(n)) return value;
  return new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 }).format(n);
}
