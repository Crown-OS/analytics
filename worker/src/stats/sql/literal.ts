const encoder = new TextEncoder();

const hex = (value: string) =>
  Array.from(encoder.encode(value), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");

export function lit(value: string | number | boolean | null): string {
  if (value === null) return "NULL";
  if (typeof value === "boolean") return value ? "1" : "0";
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error("non-finite SQL literal");
    return String(value);
  }
  if ([...value].some((char) => char.charCodeAt(0) < 0x20))
    return `CAST(X'${hex(value)}' AS TEXT)`;
  return `'${value.replace(/'/g, "''")}'`;
}

export const litList = (values: (string | number)[]) =>
  `(${values.map(lit).join(", ")})`;

export const jsonPath = (key: string) =>
  lit(`$."${key.replace(/["\\]/g, "")}"`);
