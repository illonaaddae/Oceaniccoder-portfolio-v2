/**
 * Feature lines come from the dashboard as one plain sentence each. The list
 * sets the opening phrase darker so it can be skimmed, and the sentence still
 * reads straight through: "Group booking| with live seat counts, …".
 *
 * A lead the dashboard writes itself ("Admin console: …") is kept with its
 * colon. Otherwise the phrase ends at the first joint that comes early enough
 * to be a name for the thing, not half the sentence.
 */
const JOINTS = [" with ", "; ", ", ", " through ", " by "];
const MIN = 8;
const MAX = 56;

export function featureLead(line: string): { lead: string; rest: string } {
  const colon = line.indexOf(": ");
  if (colon > 0 && colon < 40) {
    return { lead: line.slice(0, colon + 1), rest: line.slice(colon + 1) };
  }
  const at = JOINTS.map((j) => line.indexOf(j))
    .filter((i) => i >= MIN && i <= MAX)
    .sort((a, b) => a - b)[0];
  if (at !== undefined) return { lead: line.slice(0, at), rest: line.slice(at) };
  // No joint early enough: a long line leads with its first three words, so
  // no line turns into a whole bold sentence.
  const words = line.split(" ");
  if (words.length > 6) {
    const lead = words.slice(0, 3).join(" ");
    return { lead, rest: line.slice(lead.length) };
  }
  return { lead: line, rest: "" };
}
