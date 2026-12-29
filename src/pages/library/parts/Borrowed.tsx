import type { Plant, Species } from "../../../data";
import { pictureOf } from "../../../ui";

interface BorrowedProps {
  subject: Species | Plant;
  /** The strain in the picture. */
  variety?: string;
}

/** Under a name in a list: whose picture it is, when it is not its own. An engraving says so by itself. */
export function Borrowed({ subject, variety }: BorrowedProps) {
  const { kind, note } = pictureOf(subject, variety);
  return kind === "relative" && <span className="mt-1 block text-sm text-silt">{note}</span>;
}
