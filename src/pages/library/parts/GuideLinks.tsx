import { Link } from "react-router";
import type { Article } from "../../../data";
import { libraryPath } from "../lib/paths";

/** Guides as titles with their one-sentence summary. */
export function GuideLinks({ guides }: { guides: readonly Article[] }) {
  return (
    <ul className="grid gap-x-12 gap-y-7 sm:grid-cols-2 xl:grid-cols-3">
      {guides.map((guide) => (
        <li key={guide.id}>
          <Link
            to={libraryPath("articles", guide.id)}
            className="group give block origin-left outline-offset-6"
          >
            <span className="title block text-lg text-balance underline decoration-rim underline-offset-4 group-hover:decoration-ink">
              {guide.title}
            </span>
            <span className="mt-1.5 block text-silt">{guide.summary}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
