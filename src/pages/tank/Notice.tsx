import clsx from "clsx";
import { useMemo } from "react";
import { Link } from "react-router";
import { mixCopy } from "../../copy/compatibility";
import { useKb } from "../../data";
import { useDesign, usePrefs } from "../../domain/store";
import { toFix } from "../../domain/toFix";
import { waterNow } from "../../domain/waterNow";
import { SEVERITY, TONE_TEXT } from "../../ui";

/**
 * The one thing worth knowing about the tank itself, under its name: dangerous water, or else what has to be fixed. On
 * a very small window it stands `inFlow` over the question.
 */
export function Notice({ inFlow }: { inFlow?: boolean }) {
  const design = useDesign();
  const kb = useKb();
  const prefs = usePrefs();
  const line = useMemo(() => {
    if (!kb) return null;
    const { alert, link } = waterNow(design, kb, prefs);
    if (alert) return { text: alert, to: link?.to ?? "/plan#water", severity: "stop" as const };
    const { count, items } = toFix(design, kb, prefs);
    return count ? { text: mixCopy.see(count), to: "/stock", severity: items[0].severity } : null;
  }, [design, kb, prefs]);
  if (!line) return null;
  const { tone, icon: Icon } = SEVERITY[line.severity];
  return (
    <Link
      to={line.to}
      className={clsx(
        "pane give pointer-events-auto z-10 flex h-10 items-center gap-2 rounded-full pr-4.5 pl-3 text-sm font-medium shadow-float transition-[opacity,translate] duration-400 ease-settle starting:-translate-y-2 starting:opacity-0 max-md:h-11",
        inFlow
          ? "self-end"
          : "absolute top-18 right-[calc(var(--gutter)-1.25rem)] max-md:top-16 max-md:right-2 low:top-14.5",
      )}
    >
      <Icon className={clsx("size-5 shrink-0", TONE_TEXT[tone])} strokeWidth={2} aria-hidden />
      {line.text}
    </Link>
  );
}
