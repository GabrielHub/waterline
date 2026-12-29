import { ExternalLink } from "lucide-react";
import { common } from "../copy/common";
import type { Source } from "../data/schema";
import { Disclosure } from "./Disclosure";

interface SourceListProps {
  sources: readonly Source[];
  confidence?: "high" | "medium" | "low";
  /** Starts unfolded. */
  open?: boolean;
  className?: string;
}

const host = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
};

/** Where a fact comes from and how sure it is, one click away. */
export function SourceList({ sources, confidence, open = false, className }: SourceListProps) {
  if (!sources.length) return null;
  const unique = [...new Map(sources.map((source) => [source.url, source])).values()];
  return (
    <Disclosure summary={common.sources.summary(unique.length)} open={open} className={className}>
      <div className="text-sm">
        {confidence && <p className="mb-3 text-silt">{common.sources.confidence[confidence]}</p>}
        <ol className="space-y-2">
          {unique.map((source) => (
            <li key={source.url}>
              <a
                href={source.url}
                target="_blank"
                rel="noreferrer"
                className="group/link inline-block max-md:py-1.5"
              >
                <span className="underline decoration-rim underline-offset-3 group-hover/link:decoration-ink">
                  {source.title}
                </span>{" "}
                {/* Moves to the next line whole, and only breaks where it is longer than a line. */}
                <span className="inline-block max-w-full wrap-anywhere text-silt">
                  {host(source.url)}
                  <ExternalLink className="ml-1 inline size-3.5 align-[-2px]" aria-hidden />
                  <span className="sr-only"> ({common.sources.newTab})</span>
                </span>
              </a>
            </li>
          ))}
        </ol>
      </div>
    </Disclosure>
  );
}
