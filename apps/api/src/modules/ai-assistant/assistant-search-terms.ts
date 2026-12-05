import { normalizeSearchText } from "./assistant-search-text.js";

/**
 * Words that mean the same to a shopper, across Arabic and English (product data is mixed, and shoppers use either).
 * A query word or phrase found here also matches every other entry in its group. Spelling variants (ة/ه, أ/ا) are folded by normalizeSearchText.
 */
const SYNONYM_GROUPS: string[][] = [
  ["dandruff", "flakes", "flaky", "قشرة"],
  ["hair fall", "hair loss", "hairfall", "تساقط", "تساقط الشعر", "وقوع الشعر"],
  ["hair growth", "growth", "إنبات", "تطويل"],
  ["hair", "شعر"],
  ["scalp", "فروة الرأس", "فروة"],
  ["skin", "بشرة"],
  ["face", "facial", "وجه"],
  ["body", "جسم"],
  ["dry", "dryness", "جاف", "جافة", "جفاف"],
  ["oily", "دهني", "دهنية"],
  ["acne", "pimples", "pimple", "breakouts", "حب الشباب", "حبوب"],
  ["whitening", "brightening", "lightening", "تفتيح", "تبييض"],
  ["dark spots", "pigmentation", "تصبغات", "بقع", "كلف"],
  ["dark circles", "هالات"],
  ["wrinkles", "anti aging", "anti-aging", "تجاعيد"],
  ["itch", "itchy", "itching", "حكة", "هرش"],
  ["frizz", "frizzy", "هيشان", "منكوش"],
  ["moisturizer", "moisturizing", "hydrating", "moisture", "مرطب", "ترطيب"],
  ["sunscreen", "sunblock", "spf", "واقي شمس", "صن بلوك"],
  ["shampoo", "شامبو"],
  ["conditioner", "بلسم"],
  ["serum", "سيروم"],
  ["cream", "كريم"],
  ["oil", "زيت", "زيوت"],
  ["soap", "صابون", "صابونة"],
  ["scrub", "exfoliating", "مقشر", "صنفرة", "سكراب"],
  ["mask", "ماسك"],
  ["lotion", "لوشن"],
  ["deodorant", "مزيل عرق", "مزيل العرق"],
  ["lips", "lip", "شفايف", "شفاه"],
  ["perfume", "fragrance", "mist", "عطر", "برفان"],
  ["gift", "gifts", "هدية", "هدايا"],
  ["kids", "children", "baby", "أطفال", "بيبي"],
  ["men", "رجالي", "رجال"]
];

/** Words in a shopper's question that say nothing about the item, so they must not match anything. */
const STOPWORDS = new Set([
  "the", "an", "and", "or", "for", "with", "my", "is", "are", "to", "of", "in", "on", "it", "do", "you", "your", "have", "has",
  "any", "some", "what", "which", "need", "want", "something", "product", "products", "me",
  "في", "من", "على", "عن", "ايه", "إيه", "عايز", "عايزة", "عاوز", "عاوزة", "عندي", "عندكم", "محتاج", "محتاجة", "حاجة",
  "منتج", "منتجات", "ليا", "انا", "أنا", "هل", "ممكن"
].map(normalizeSearchText));

const ARABIC_PREFIXES = ["وال", "بال", "كال", "فال", "لل", "ال"];
const ARABIC_SUFFIXES = ["ات", "ين", "تي", "ها", "ي", "ه"];
const MIN_STEM_LENGTH = 3;

/** A light stem so word forms meet: one Arabic prefix (the article or a joined preposition) and one ending; an English plural s. */
export function stemToken(token: string): string {
  if (/^[a-z0-9-]+$/.test(token)) {
    if (token.length > 4 && token.endsWith("ies")) return `${token.slice(0, -3)}y`;
    if (token.length > 3 && token.endsWith("s") && !token.endsWith("ss")) return token.slice(0, -1);
    return token;
  }
  let stem = token;
  const prefix = ARABIC_PREFIXES.find((value) => stem.startsWith(value) && stem.length - value.length >= MIN_STEM_LENGTH);
  if (prefix) stem = stem.slice(prefix.length);
  const suffix = ARABIC_SUFFIXES.find((value) => stem.endsWith(value) && stem.length - value.length >= MIN_STEM_LENGTH);
  if (suffix) stem = stem.slice(0, -suffix.length);
  return stem;
}

const SPLIT = /[\s,.;:!?()/\\"'،؛؟]+/;

const groups = SYNONYM_GROUPS.map((group) => group.map(normalizeSearchText));
// Longest phrases first, so "تساقط الشعر" is taken whole before "شعر" alone.
const phrases = groups
  .flatMap((group) => group.filter((member) => member.includes(" ")).map((phrase) => ({ phrase, group })))
  .sort((a, b) => b.phrase.length - a.phrase.length);

function alternativesOf(group: string[], ...extra: string[]): string[] {
  return [...new Set([...extra, ...group, ...group.map(stemToken)])];
}

/**
 * The query as a list of terms; each term is the set of strings that count as a match for it (the word, its stem and its synonyms).
 * An item covers a term when any one of them appears in its text.
 */
export function queryTerms(query: string): string[][] {
  let text = ` ${normalizeSearchText(query).split(SPLIT).filter(Boolean).join(" ")} `;
  const terms: string[][] = [];

  for (const { phrase, group } of phrases) {
    if (text.includes(` ${phrase} `)) {
      terms.push(alternativesOf(group));
      text = text.replace(` ${phrase} `, " ");
    }
  }

  const tokens = [...new Set(text.split(" ").filter((token) => token.length >= 2 && !STOPWORDS.has(token)))];
  for (const token of tokens) {
    const stem = stemToken(token);
    if (STOPWORDS.has(stem)) continue;
    const group = groups.find((members) => members.some((member) => !member.includes(" ") && (member === token || stemToken(member) === stem)));
    terms.push(group ? alternativesOf(group, token, stem) : [...new Set([token, stem])]);
  }
  return terms;
}
