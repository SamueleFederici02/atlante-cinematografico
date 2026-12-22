/** "2026-10-12" → "12 ottobre 2026", senza passare da UTC. */
export function formatDate(iso: string): string {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(year!, month! - 1, day!).toLocaleDateString("it-IT", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

export const formatRating = (rating: number) => rating.toLocaleString("it-IT");

/** "2026-10" → "Ottobre 2026" */
export function formatMonth(key: string): string {
  const [year, month] = key.split("-").map(Number);
  const text = new Date(year!, month! - 1, 1).toLocaleDateString("it-IT", { month: "long", year: "numeric" });
  return text[0]!.toUpperCase() + text.slice(1);
}
