import clsx from "clsx";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { library } from "../../../copy/library";
import { isCalm, Marker, useIsPhone } from "../../../ui";
import { letterId } from "../lib/letters";

/** The letter whose terms pass under the bar. Nothing is measured where only one is shown. */
function useCurrentLetter(letters: readonly string[], only: string | null): string {
  const [current, setCurrent] = useState(letters[0]);
  useEffect(() => {
    if (only) return;
    const update = () => {
      // A little below the bar, so that a letter counts as soon as a jump has arrived at it.
      const line = window.innerHeight * 0.34;
      const passed = letters.findLast((letter) => {
        const section = document.getElementById(letterId(letter));
        return section !== null && section.getBoundingClientRect().top < line;
      });
      setCurrent(passed ?? letters[0]);
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [letters, only]);
  return only ?? current;
}

interface LettersProps {
  letters: readonly string[];
  /** The one that is shown, where the list holds a single letter at a time. */
  only: string | null;
}

/** The alphabet as links into the list. The red marker is at the letter in view. */
export function Letters({ letters, only }: LettersProps) {
  const current = useCurrentLetter(letters, only);
  const row = useRef<HTMLElement>(null);
  const phone = useIsPhone();
  useEffect(() => {
    const el = row.current;
    const here = el?.querySelector<HTMLElement>("[data-here]");
    if (!el || !here || el.scrollWidth <= el.clientWidth) return;
    const left = here.offsetLeft - (el.clientWidth - here.offsetWidth) / 2;
    el.scrollTo({ left, behavior: isCalm() ? "instant" : "smooth" });
  }, [current]);

  return (
    <nav
      ref={row}
      aria-label={library.term.letters}
      className={clsx("hide-scrollbar overflow-x-auto", phone && "wl-strip overscroll-x-contain")}
    >
      <ul className="relative flex w-max xl:w-full xl:justify-between">
        <Marker />
        {letters.map((letter) => (
          <li key={letter} className="relative" data-here={letter === current ? "" : undefined}>
            <Link
              to={{ hash: letterId(letter) }}
              // The list itself moves up if it has to: see GlossaryIndex.
              replace={only !== null}
              preventScrollReset={only !== null}
              aria-label={library.home.letter(letter)}
              aria-current={letter === current ? "true" : undefined}
              className="title give flex h-11 min-w-9 items-center justify-center rounded-full px-1.5 text-base -outline-offset-2 pointer-coarse:min-w-11"
            >
              {letter}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
