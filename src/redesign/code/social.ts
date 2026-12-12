import { FaGithub, FaInstagram, FaLinkedin, FaXTwitter } from "react-icons/fa6";
import { PERSON } from "../data";

/** Her profiles, in the order the menu and footer list them. */
export const SOCIAL = [
  { label: "GitHub", href: PERSON.github, Icon: FaGithub },
  { label: "LinkedIn", href: PERSON.linkedin, Icon: FaLinkedin },
  { label: "X", href: PERSON.x, Icon: FaXTwitter },
  { label: "Instagram", href: PERSON.instagram, Icon: FaInstagram },
];
