import { LuCopy } from "react-icons/lu";
import { useDash } from "../../shell/DashContext";
import { PLATFORM_LINKS } from "./pageEdits";

/** One /links address per platform, so Traffic shows where visits come from. */
export function SourceLinks() {
  const { toast } = useDash();
  const copy = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Link copied");
    } catch {
      toast.error("Couldn't copy. Select the link and copy it.");
    }
  };
  return (
    // eslint-disable-next-line jsx-a11y/no-redundant-roles -- Safari drops list semantics once list-style is none
    <ul role="list" className="lk-sources">
      {PLATFORM_LINKS.map((p) => (
        <li key={p.label} className="lk-source">
          <span className="lk-row-text">
            <span className="lk-row-title">{p.label}</span>
            <span className="cw-meta lk-url">{p.url}</span>
          </span>
          <button
            type="button"
            className="rd-btn rd-btn-secondary cw-btn"
            aria-label={`Copy the ${p.label} link`}
            onClick={() => void copy(p.url)}
          >
            <LuCopy aria-hidden="true" /> Copy
          </button>
        </li>
      ))}
    </ul>
  );
}
