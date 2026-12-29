import { createContext, useContext } from "react";

/** What the line under the sentence says about one of its figures. */
export interface Help {
  /** The name of the figure: "Substrate depth". */
  label: string;
  text?: string;
  error?: string;
}

export interface HelpLine {
  /** The id of the line, for `aria-describedby`. */
  id: string;
  /** Null when there is nothing more to say about this figure. */
  say: (figure: string, help: Help | null) => void;
}

export const HelpContext = createContext<HelpLine>({ id: "", say: () => {} });
export const useHelp = (): HelpLine => useContext(HelpContext);
