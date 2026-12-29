import { common } from "../../copy/common";

/** First load only. Says nothing for a moment, because most pages are ready sooner. */
export function PageLoading() {
  return (
    <div className="flex min-h-dvh items-start justify-center pt-[30dvh]">
      <p role="status" className="wl-late text-sm text-silt">
        {common.shell.loading}
      </p>
    </div>
  );
}
