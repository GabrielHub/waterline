import { TriangleAlert } from "lucide-react";
import { tools as copy } from "../../../copy/tools";
import { KbRetry } from "../../../ui";

/** Says what the figures leave out while the library is missing, and gets it. */
export const NoLibrary = () => (
  <div role="alert" className="space-y-4">
    <p className="title flex max-w-[46ch] gap-3 text-xl max-md:text-lg">
      <TriangleAlert className="mt-1 size-6 shrink-0 text-amber" aria-hidden />
      {copy.shared.noLibrary}
    </p>
    <KbRetry />
  </div>
);
