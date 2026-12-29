import type { ReactNode } from "react";
import { library } from "../../../copy/library";
import type { Article } from "../../../data";
import { Band, SourceList, TextLink } from "../../../ui";
import { GuideLinks } from "./GuideLinks";
import { Section } from "./Section";

interface FootProps {
  guides?: readonly Article[];
  guidesTitle?: string;
  /** The way to more of the same kind. */
  more?: { to: string; label: string };
  sources?: Parameters<typeof SourceList>[0]["sources"];
  confidence?: Parameters<typeof SourceList>[0]["confidence"];
  /** Chapters that stand on the bottom as well, for pages whose water is all picture. */
  children?: ReactNode;
}

/** On the tank bottom, under every page about one thing: what to read next and where it all comes from. */
export function DetailFoot(props: FootProps) {
  const { guides = [], guidesTitle, more, sources, confidence, children } = props;
  if (!guides.length && !more && !sources && !children) return null;
  return (
    <Band kind="bed" className="z-[1]">
      <div className="space-y-24 max-md:space-y-16">
        {children}
        {guides.length > 0 && (
          <Section title={guidesTitle ?? library.animal.guides}>
            <GuideLinks guides={guides} />
          </Section>
        )}
        {(more || sources) && (
          <div className="space-y-5">
            {more && (
              <p>
                <TextLink to={more.to}>{more.label}</TextLink>
              </p>
            )}
            {sources && confidence && <SourceList sources={sources} confidence={confidence} />}
          </div>
        )}
      </div>
    </Band>
  );
}
