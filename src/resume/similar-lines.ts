/** Lines that say the same in almost the same words. */
const wordsOf = (text: string): Set<string> =>
  new Set(
    (text.toLowerCase().match(/[\p{L}\p{N}+#]+/gu) ?? []).filter(
      (w) => !/^(?:a|an|the|and|of|in|for|to|with|by|on)$/.test(w),
    ),
  );

export function sayTheSame(a: string, b: string): boolean {
  const [x, y] = [wordsOf(a), wordsOf(b)];
  const common = [...x].filter((word) => y.has(word)).length;
  const all = new Set([...x, ...y]).size;
  return all > 0 && common / all >= (Math.min(x.size, y.size) < 4 ? 1 : 0.75);
}

/** Each line that repeats an earlier one. */
export const repeatedLines = (lines: readonly string[]): string[] =>
  lines.filter((line, i) => lines.slice(0, i).some((earlier) => sayTheSame(earlier, line)));
