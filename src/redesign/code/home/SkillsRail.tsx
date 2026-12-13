import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { getSkills } from "@/services/api/skills";
import { renderIconByComponent } from "@/utils/data/skillIconRegistry";
import { PROJECTS } from "../../data";
import { groupSkills, type ShownSkill, type SkillRow } from "./skillsData";
import snapshot from "./skillsSnapshot.json";
import { useRailEdges } from "../useRailEdges";

/**
 * Skills, live from the dashboard's Skills tab (the snapshot, taken
 * 2026-12-11, shows first and in local dev, where /api isn't served).
 * Loaded as its own chunk, since the icon map is large.
 */
export default function SkillsRail() {
  const [rows, setRows] = useState<SkillRow[]>(snapshot as SkillRow[]);
  const [index, setIndex] = useState(0);
  const tabs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    let alive = true;
    getSkills()
      .then((live) => {
        if (alive && live.length) setRows(live);
      })
      .catch(() => {
        /* No /api (local dev) or a failed read: the snapshot stays. */
      });
    return () => {
      alive = false;
    };
  }, []);

  const groups = useMemo(() => groupSkills(rows, PROJECTS), [rows]);
  const rail = useRef<HTMLDivElement>(null);
  useRailEdges(rail, groups.length);
  const current = Math.min(index, groups.length - 1);
  const group = groups[current];
  if (!group) return null;

  const onKey = (e: KeyboardEvent) => {
    const last = groups.length - 1;
    let next = current;
    if (e.key === "ArrowRight") next = current === last ? 0 : current + 1;
    else if (e.key === "ArrowLeft") next = current === 0 ? last : current - 1;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = last;
    else return;
    e.preventDefault();
    setIndex(next);
    tabs.current[next]?.focus();
    tabs.current[next]?.scrollIntoView({ block: "nearest", inline: "nearest" });
  };

  return (
    <>
      <div
        ref={rail}
        role="tablist"
        aria-label="Skill areas"
        className="c-rail hs-rail"
        onKeyDown={onKey}
      >
        {groups.map((g, i) => (
          <button
            key={g.category}
            ref={(el) => {
              tabs.current[i] = el;
            }}
            role="tab"
            type="button"
            id={`hs-tab-${i}`}
            aria-selected={i === current}
            aria-controls="hs-skills-panel"
            tabIndex={i === current ? 0 : -1}
            onClick={() => setIndex(i)}
          >
            {g.label}
            <span className="hs-rail-count mono" aria-hidden="true">
              {g.skills.length}
            </span>
            <span className="sr-only">, {g.skills.length} skills</span>
          </button>
        ))}
      </div>

      <div
        id="hs-skills-panel"
        role="tabpanel"
        aria-labelledby={`hs-tab-${current}`}
        // No control inside, so the panel itself is the Tab stop after the tabs.
        tabIndex={0}
        className="hs-skills-panel"
        key={group.category}
      >
        <ul className="hs-chips">
          {group.skills.map((s) => (
            <SkillChip key={s.name} skill={s} />
          ))}
        </ul>
      </div>
    </>
  );
}

function SkillChip({ skill }: { skill: ShownSkill }) {
  const icon = renderIconByComponent(skill.icon, "hs-chip-icon");
  return (
    <li className="hs-chip">
      {icon && (
        <span className="hs-chip-mark" aria-hidden="true">
          {icon}
        </span>
      )}
      {skill.name}
    </li>
  );
}
