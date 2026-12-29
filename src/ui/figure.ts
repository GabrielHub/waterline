/** One place of a figure, or the words between two figures. */
export interface FigureCell {
  /** The same place keeps its key when the figure gets longer: ones stay ones. */
  key: string;
  text: string;
  /** Digits and single signs roll. Words change at once. */
  rolls: boolean;
}

const PARTS = /(\d[\d,]*)(\.\d+)?|[^\d]+/g;

/** Takes a text with figures apart: "$1,468" is a sign, a thousand, a comma, and so on. */
export function figureCells(text: string): FigureCell[] {
  const cells: FigureCell[] = [];
  let figure = 0;
  for (const [all, whole, fraction] of text.matchAll(PARTS)) {
    if (whole === undefined) {
      cells.push({ key: `${figure}words`, text: all, rolls: all.length === 1 });
      continue;
    }
    let place = whole.replaceAll(",", "").length;
    for (const char of whole) {
      if (char === ",") cells.push({ key: `${figure}comma${place}`, text: char, rolls: true });
      else cells.push({ key: `${figure}place${--place}`, text: char, rolls: true });
    }
    for (const [i, char] of (fraction ?? "").split("").entries())
      cells.push({ key: `${figure}after${i}`, text: char, rolls: true });
    figure += 1;
  }
  return cells;
}

/** The first number in a text, to tell more from less. NaN when there is none. */
export function amountIn(text: string): number {
  const found = /[-−]?\d[\d,]*(\.\d+)?/.exec(text);
  return found ? Number(found[0].replaceAll(",", "").replace("−", "-")) : Number.NaN;
}
