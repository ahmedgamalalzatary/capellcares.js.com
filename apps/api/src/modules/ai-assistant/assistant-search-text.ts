/** Folds the spellings shoppers mix up so they still meet: case, Arabic diacritics and tatweel, hamza forms of alef, ta marbuta and alef maqsura. */
export function normalizeSearchText(value: string): string {
  return value
    .toLowerCase()
    .replace(/[ً-ْٰـ]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/\s+/g, " ")
    .trim();
}
