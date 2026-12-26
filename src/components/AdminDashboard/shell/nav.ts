import type { IconType } from "react-icons";
import {
  LuBriefcase,
  LuCalendar,
  LuChartColumn,
  LuChartLine,
  LuCircleUser,
  LuCreditCard,
  LuDatabase,
  LuFilePen,
  LuFolderKanban,
  LuIdCard,
  LuImage,
  LuInbox,
  LuLink,
  LuLayoutDashboard,
  LuMail,
  LuMessageSquare,
  LuNewspaper,
  LuPiggyBank,
  LuQuote,
  LuReceipt,
  LuSettings,
  LuHouse,
  LuUser,
  LuWallet,
  LuWrench,
  LuGlobe,
} from "react-icons/lu";
import type { TabType } from "../SidebarParts/types";
import { allTabs } from "../SidebarParts/tabs";

/**
 * The dashboard's navigation, as agreed on 2026-12-13 (plan.html, "A clearer
 * sidebar"): six groups in the order Illona works, 22 items since Traffic and
 * Links joined Site. About page is one
 * item holding the five tabs that feed the site's About page.
 */

export type GroupId = "today" | "clients" | "site" | "about" | "me" | "system";

export interface NavItem {
  /** The tab it opens, or "about-page" for the item that holds five tabs. */
  id: TabType | "about-page";
  label: string;
  icon: IconType;
  /** Tabs this item shows. One for most items, five for About page. */
  tabs: TabType[];
  /** A short line under the label in the phone's More sheet. */
  hint: string;
}

export interface NavGroup {
  id: GroupId;
  label: string;
  icon: IconType;
  items: NavItem[];
}

export const ABOUT_PAGE_TABS: TabType[] = [
  "about",
  "skills",
  "certifications",
  "education",
  "journey",
];

export const ABOUT_TAB_LABELS: Record<string, string> = {
  about: "About",
  skills: "Skills",
  certifications: "Certifications",
  education: "Education",
  journey: "Journey",
};

const one = (id: TabType, label: string, icon: IconType, hint: string): NavItem => ({
  id,
  label,
  icon,
  tabs: [id],
  hint,
});

export const NAV_GROUPS: NavGroup[] = [
  {
    id: "today",
    label: "Today",
    icon: LuHouse,
    items: [
      one("overview", "Overview", LuLayoutDashboard, "What needs you now"),
      one("messages", "Messages", LuInbox, "Notes from Say hello"),
      one("bookings", "Bookings", LuCalendar, "Calls people booked"),
    ],
  },
  {
    id: "clients",
    label: "Clients and money",
    icon: LuWallet,
    items: [
      one("client-work", "Client work", LuBriefcase, "Project briefs"),
      one("quotes", "Quotes", LuFilePen, "Sent, accepted, paid in stages"),
      one("invoices", "Invoices", LuReceipt, "What clients owe"),
      one("payments", "Payments", LuCreditCard, "Money that came in"),
      one("maintenance", "Maintenance", LuWrench, "Monthly and yearly plans"),
      one("emails", "Emails", LuMail, "What the site sent clients"),
      one("analytics", "Money report", LuChartColumn, "Money in and out over time"),
    ],
  },
  {
    id: "site",
    label: "Site",
    icon: LuGlobe,
    items: [
      one("projects", "Projects", LuFolderKanban, "Case studies and builds"),
      one("blog", "Blog", LuNewspaper, "Posts and drafts"),
      one("gallery", "Gallery", LuImage, "Photos on the site"),
      one("testimonials", "Testimonials", LuQuote, "Kind words"),
      one("comments", "Comments", LuMessageSquare, "On your posts"),
      one("links", "Links", LuLink, "Your link in bio page"),
      one("traffic", "Traffic", LuChartLine, "Who came, and from where"),
    ],
  },
  {
    id: "about",
    label: "About page",
    icon: LuUser,
    items: [
      {
        id: "about-page",
        label: "About page",
        icon: LuCircleUser,
        tabs: ABOUT_PAGE_TABS,
        hint: "About, skills, certifications, education, journey",
      },
    ],
  },
  {
    id: "me",
    label: "Me",
    icon: LuPiggyBank,
    items: [
      one("finance", "Finance", LuPiggyBank, "Private. Never on the site"),
      one("cv", "CV", LuIdCard, "Your CV and its versions"),
    ],
  },
  {
    id: "system",
    label: "System",
    icon: LuSettings,
    items: [
      one("storage", "Storage", LuDatabase, "Files and clean-up"),
      one("settings", "Settings", LuSettings, "Site settings"),
    ],
  },
];

/**
 * Hidden on the public, read-only /dashboard: money, bookings, traffic,
 * config and private tools (the same list the old sidebar used).
 */
export const PRIVATE_TABS: TabType[] = [
  "settings",
  "bookings",
  "client-work",
  "quotes",
  "maintenance",
  "emails",
  "invoices",
  "payments",
  "analytics",
  "traffic",
  "storage",
  "finance",
  "cv",
  "links",
];

/** Tabs whose lists still read the top bar's filter field. */
export const FILTER_TABS: TabType[] = [
  "skills",
  "certifications",
  "gallery",
  "education",
  "journey",
];

export function visibleGroups(isReadOnly: boolean): NavGroup[] {
  if (!isReadOnly) return NAV_GROUPS;
  return NAV_GROUPS.map((g) => ({
    ...g,
    items: g.items.filter((i) => i.tabs.some((t) => !PRIVATE_TABS.includes(t))),
  })).filter((g) => g.items.length > 0);
}

const TAB_IDS = new Set<string>(allTabs.map((t) => t.id));

export function isTabType(value: string | null | undefined): value is TabType {
  return !!value && TAB_IDS.has(value);
}

export function itemFor(tab: TabType): NavItem {
  for (const g of NAV_GROUPS) for (const i of g.items) if (i.tabs.includes(tab)) return i;
  return NAV_GROUPS[0].items[0];
}

export function groupOf(tab: TabType): NavGroup {
  return NAV_GROUPS.find((g) => g.items.some((i) => i.tabs.includes(tab))) ?? NAV_GROUPS[0];
}

/** The page title for a tab: the item's label, or the About tab's own name. */
export function titleFor(tab: TabType): string {
  const item = itemFor(tab);
  return item.id === "about-page" ? (ABOUT_TAB_LABELS[tab] ?? item.label) : item.label;
}
