/** Cuts a posting into sentences for the readers that need to quote it as evidence. */
const END = /(?<=[.!?])\s+|\n+|\s*[•;]\s*/;

export const sentencesOf = (text: string): string[] =>
  text
    .split(END)
    .map((sentence) => sentence.trim())
    .filter(Boolean);

/** A quotation short enough for a card. */
export const quote = (sentence: string, max = 180): string =>
  sentence.length > max ? `${sentence.slice(0, max - 3).trimEnd()}...` : sentence;
