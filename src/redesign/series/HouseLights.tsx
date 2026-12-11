import type { ThemePref } from "../shared";

const NEXT: Record<ThemePref, ThemePref> = { dark: "light", light: "system", system: "dark" };
const WORD: Record<ThemePref, string> = {
  dark: "Lights down",
  light: "Lights up",
  system: "Lights auto",
};
/** How many of the five dimmer bars are lit. */
const LEVEL: Record<ThemePref, number> = { dark: 1, light: 5, system: 3 };

/**
 * The theme as the house lights of a screening room: down for dark, up for
 * light, auto to follow the device. Drawn as a player's brightness meter.
 */
export function HouseLights({ pref, choose }: { pref: ThemePref; choose: (p: ThemePref) => void }) {
  return (
    <button
      type="button"
      className="s-lights"
      onClick={() => choose(NEXT[pref])}
      aria-label={`Theme: ${WORD[pref]}. Switch to ${WORD[NEXT[pref]]}`}
    >
      <span className="s-lights-meter" aria-hidden="true">
        {[1, 2, 3, 4, 5].map((n) => (
          <i key={n} data-on={n <= LEVEL[pref] ? "" : undefined} />
        ))}
      </span>
      <span className="s-lights-word">{WORD[pref]}</span>
    </button>
  );
}
