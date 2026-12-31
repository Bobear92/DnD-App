// Is a name that is stored on a report also in the text of an issue? Whole names only, ignoring capitals, accents, spaces
// and punctuation: "Old Tom" is found in "old-tom", "OldTom" and "Old Tom's", but not in "Tom" or "gold tomb".

const splitWords = (text: string): string[] =>
  text
    .normalize('NFKD')
    .replace(/[\p{M}\p{Cf}]/gu, '') // accents, and characters that take no space
    .toLowerCase()
    .match(/[\p{L}\p{N}]+/gu) ?? [];

/** What a reader sees: without HTML tags and link addresses, which could otherwise split a name in two. */
const asShown = (text: string): string => text.replace(/<[^>]*>/g, '').replace(/\]\([^)]*\)/g, ']');

export function containsName(text: string, name: string): boolean {
  return contains(text, name) || contains(asShown(text), name);
}

function contains(text: string, name: string): boolean {
  const wanted = splitWords(name).join('');
  if (!wanted) return name.trim() !== '' && text.includes(name.trim()); // only symbols, such as an emoji

  // All words run together, remembering where each one starts and ends, so a match can't begin or stop inside a word.
  const words = splitWords(text);
  const joined = words.join('');
  const edges = new Set([0]);
  let length = 0;
  for (const word of words) edges.add((length += word.length));
  for (let at = joined.indexOf(wanted); at !== -1; at = joined.indexOf(wanted, at + 1)) {
    if (edges.has(at) && edges.has(at + wanted.length)) return true;
  }
  return false;
}
