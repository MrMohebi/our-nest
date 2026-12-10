// Emoji detection that works for every emoji a phone keyboard can type:
// skin tones, flags, keycaps and multi-person (ZWJ) sequences are all one "grapheme".

const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
const EMOJI = /\p{Extended_Pictographic}|\p{Regional_Indicator}|⃣/u;

/** The longest single emoji in UTF-16 units is about 20 (a family with skin tones); allow headroom. */
export const MAX_EMOJI_LENGTH = 32;

/** True when `s` is exactly one emoji. */
export function isEmoji(s: string): boolean {
  if (!s || s.length > MAX_EMOJI_LENGTH) return false;
  const parts = [...graphemes.segment(s)];
  return parts.length === 1 && EMOJI.test(s);
}

/** The first emoji in some typed text, if any. */
export function firstEmoji(s: string): string | undefined {
  for (const { segment } of graphemes.segment(s)) if (EMOJI.test(segment) && segment.length <= MAX_EMOJI_LENGTH) return segment;
  return undefined;
}
