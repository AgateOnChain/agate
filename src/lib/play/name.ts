/** Names that would pass for the project itself. */
const RESERVED = /agate|official|^(admin|moderator|mod|team|support|system|staff|you|someone|anonymous)$/;
/** Slurs, spelled backwards so that they do not stand in the code. */
const SLURS = /reggin|aggin|toggaf|ekik|dratsab|tnuc|tsipar|reltih|ihsuk|yknart|kcuf|izan|yssup/;

export const NAME_MAX = 18;

/** Names that read the same are the same name: "Stone_Cutter" and "stone cutter". */
export const foldName = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * Checks a player name. Letters without accents only, because letters of other alphabets can imitate
 * them, and no dots or slashes, so a name cannot advertise a website.
 */
export function checkName(raw: unknown): { name: string } | { problem: string } {
  const name = typeof raw === "string" ? raw.trim().replace(/\s+/g, " ") : "";
  if (name.length < 2 || name.length > NAME_MAX) return { problem: `A name has 2 to ${NAME_MAX} characters.` };
  if (!/^[A-Za-z0-9 _-]+$/.test(name)) return { problem: "Use the letters A to Z, numbers, spaces, - and _." };
  const folded = foldName(name);
  if (folded.length < 2) return { problem: "Use at least two letters or numbers." };
  if (RESERVED.test(folded)) return { problem: "This name is kept for the project. Pick another one." };
  const plain = folded.replace(/[013457]/g, (d) => ({ 0: "o", 1: "i", 3: "e", 4: "a", 5: "s", 7: "t" })[d]!);
  if (SLURS.test([...plain].reverse().join(""))) return { problem: "Pick another name." };
  return { name };
}
