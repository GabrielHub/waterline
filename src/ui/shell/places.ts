import {
  Fish,
  LibraryBig,
  MessageCircleQuestion,
  NotebookPen,
  PencilRuler,
  Waves,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { common } from "../../copy/common";

export interface Place {
  to: string;
  label: string;
  icon: LucideIcon;
}

export const PLACES: readonly Place[] = [
  { to: "/", label: common.nav.tank, icon: Waves },
  { to: "/stock", label: common.nav.stock, icon: Fish },
  { to: "/plan", label: common.nav.plan, icon: NotebookPen },
  { to: "/ask", label: common.nav.ask, icon: MessageCircleQuestion },
  { to: "/library", label: common.nav.library, icon: LibraryBig },
  { to: "/tools", label: common.nav.tools, icon: PencilRuler },
];
