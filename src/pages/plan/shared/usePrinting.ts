import { useCallback, useEffect, useState } from "react";
import { flushSync } from "react-dom";
import { useTankTools } from "../../../ui";

/** Everything about the tank, or only what to buy. */
export type Paper = "plan" | "list";

/** Prints the plan when the tank menu asked for it, on this page or on another one that led here, and the list on demand. */
export function usePrinting(): [paper: Paper, printList: () => void] {
  const [paper, setPaper] = useState<Paper>("plan");
  useEffect(() => {
    const back = () => setPaper("plan");
    window.addEventListener("afterprint", back);
    return () => window.removeEventListener("afterprint", back);
  }, []);
  const printList = useCallback(() => {
    flushSync(() => setPaper("list"));
    window.print();
  }, []);
  const wanted = useTankTools((s) => s.printing);
  useEffect(() => {
    // Asked of the store again, because an effect can run twice.
    if (!wanted || !useTankTools.getState().printing) return;
    useTankTools.setState({ printing: false });
    // After the menu has gone and the page has been drawn. The browser stands still while it prints.
    window.setTimeout(() => void document.fonts.ready.then(() => window.print()), 300);
  }, [wanted]);
  return [paper, printList];
}
