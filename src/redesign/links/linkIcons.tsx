import { createElement } from "react";
import type { IconType } from "react-icons";
import {
  SiApplemusic,
  SiGithub,
  SiInstagram,
  SiLinkedin,
  SiSpotify,
  SiTiktok,
  SiX,
  SiYoutube,
} from "react-icons/si";
import { LuGlobe, LuLink, LuMail, LuPenLine, LuQuote, LuUser, LuWrench } from "react-icons/lu";
import type { LinkIcon } from "./model";

/** Brand marks for the platforms, Lucide for the rest. */
const ICONS: Record<LinkIcon, IconType> = {
  instagram: SiInstagram,
  linkedin: SiLinkedin,
  youtube: SiYoutube,
  tiktok: SiTiktok,
  github: SiGithub,
  x: SiX,
  spotify: SiSpotify,
  applemusic: SiApplemusic,
  mail: LuMail,
  user: LuUser,
  pen: LuPenLine,
  quote: LuQuote,
  globe: LuGlobe,
  link: LuLink,
  tool: LuWrench,
};

/**
 * The icon for a saved item. The server keeps any string here, so a name
 * this build doesn't know (or none) shows the plain link icon.
 */
export function iconFor(name: unknown): IconType {
  return typeof name === "string" && Object.prototype.hasOwnProperty.call(ICONS, name)
    ? ICONS[name as LinkIcon]
    : LuLink;
}

export function LinkGlyph({ name }: { name: unknown }) {
  return createElement(iconFor(name), { "aria-hidden": true, focusable: false });
}
