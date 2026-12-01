/** "AB123456" → "••••3456". The last four characters stay so staff can tell numbers apart; short numbers are fully masked. */
export function maskIdNumber(value: string | null | undefined): string {
  const v = (value ?? "").trim();
  if (!v) return "";
  if (v.length <= 6) return "•".repeat(v.length);
  return `••••${v.slice(-4)}`;
}

/** What the report prints: the full number only when asked for, otherwise masked. */
export function displayIdNumber(value: string | null | undefined, full: boolean): string {
  return full ? (value ?? "") : maskIdNumber(value);
}
