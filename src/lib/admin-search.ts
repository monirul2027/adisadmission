/**
 * Admin table search: matches a query against the given field values
 * (student name, father's name, application/test number) case-insensitively.
 * An empty or whitespace-only query matches everything.
 */
export function matchesSearch(
  search: string,
  ...values: (string | null | undefined)[]
): boolean {
  const query = search.trim().toLowerCase();
  if (!query) return true;
  return values.some(v => typeof v === "string" && v.toLowerCase().includes(query));
}
