import { useEffect, useState } from "react";

const SETTLE_MS = 180;

/**
 * Text of a search box whose value lives in the address. Typing stays instant; the address follows when the
 * typing pauses. A value that changes from outside, such as "Clear filters", replaces the text.
 */
export function useQueryText(
  committed: string,
  commit: (query: string) => void,
): [string, (text: string) => void] {
  const [text, setText] = useState(committed);
  const [seen, setSeen] = useState(committed);
  const [sent, setSent] = useState(committed);
  if (seen !== committed) {
    setSeen(committed);
    if (committed !== sent) setText(committed);
  }
  const wanted = text.trim();
  useEffect(() => {
    if (wanted === committed) return;
    const timer = setTimeout(() => {
      setSent(wanted);
      commit(wanted);
    }, SETTLE_MS);
    return () => clearTimeout(timer);
  }, [wanted, committed, commit]);
  return [text, setText];
}
