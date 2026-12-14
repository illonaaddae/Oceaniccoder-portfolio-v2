import type { ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import type { TabType } from "../SidebarParts/types";
import { tabSearch } from "./useTabParam";

/** A real link to a dashboard tab (?tab=…), so it opens in a new tab too. */
export function TabLink({
  tab,
  className,
  children,
  ...rest
}: {
  tab: TabType;
  className?: string;
  children: ReactNode;
  "aria-label"?: string;
}) {
  const [params] = useSearchParams();
  return (
    <Link to={{ search: tabSearch(params, tab) }} className={className} {...rest}>
      {children}
    </Link>
  );
}
