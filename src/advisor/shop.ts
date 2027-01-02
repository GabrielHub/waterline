import type { Kb } from "../data/kb";
import { sizeFit } from "../domain/productFit";
import { harmsOf, worstOf } from "../domain/productRisks";
import type { TankDesign } from "../domain/types";
import { movedBy } from "../domain/water";
import { lexiconFor } from "./lexicon";
import { goodsIn, MARK, siblingOf } from "./products";
import type { Goods } from "./products";
import { hasValues } from "./read";
import type { Topic } from "./types";
import { understand } from "./understand";
import type { Query } from "./understand";

/** What somebody wants to know about a product. */
export type Aspect =
  /** Whether it suits this tank, or harms what lives in it. */
  | "fit"
  /** How much of it, and how often. */
  | "dose"
  | "flow"
  | "price"
  | "about";

const DOSE =
  /\b(how (much|many|often|long)|dos(e|es|age|ing)|mls?|capfuls?|caps?|drops|teaspoons?|scoops?)\b/;
const PRICE = new RegExp(
  `\\b(price|cost|costs|expensive)\\b|\\bhow much (is|are|for) (an? |the )?${MARK}\\b`,
);
const FLOW =
  /\b(flow ?rate|gph|lph|rated|turnover|how (strong|powerful|many (watts|gallons|litres|liters)))\b|\b(gallons|litres|liters) (per|an) hour\b/;
const ABOUT =
  /^is xprod an? |\b(what (is|does|are|do)|whats|what .* (for|do)|how does|any good|worth|reviews?|tell me|same as|difference|does .* (work|do anything))\b/;

/**
 * Something else is the matter, and the product only happens to be part of it: "my aquaclear is noisy", "my shrimp died
 * after i used ich-x". The question is then heard with "filter" and "medicine" in place of the names.
 */
const ELSEWHERE = new RegExp(
  [
    "\\b(nois\\w*|loud|rattl\\w*|humm\\w*|leak\\w*|stopped|broken?|clog\\w*|stuck|not (working|running|pumping|heating))\\b",
    `\\b(clean|cleaning|rinse|rinsing|wash|unclog|install|prime)\\b.*\\b${MARK}\\b`,
    `\\b${MARK}\\b.*\\b(reads?|says|showed|shows|says|reading|turned)\\b`,
    "\\b(died|dead|dying|dies|gasping|sick|cloudy)\\b",
    "\\b(alternatives?|instead)\\b",
    "\\b(not|isnt|isn't|stopped) (moving|breathing|eating|swimming)\\b|\\bsuck\\w*\\b",
    "\\bhow much water\\b",
    "\\bhow long (after|before|until|till)\\b|\\bwhen can i\\b",
  ].join("|"),
);

/** "Is it safe with shrimp", "and how much": still about the product of the answer before. */
const LEANS = /\b(it|its|that one|this one)\b|^(and|what about|how about|how much|with)\b/;

function goodsFor(kb: Kb, question: string, topic: Topic | null): Goods | null {
  const lexicon = lexiconFor(kb);
  const found = goodsIn(kb, question, (word) => lexicon.knows(word));
  const before = topic?.products?.flatMap((id) => kb.productsById.get(id) ?? []) ?? [];
  if (found || !before.length) return found;
  const text = question.toLowerCase().replace(/\bthe (first|second|other) one\b/, "it");
  const nth = /\bthe (second|other) one\b/i.test(question) ? 1 : 0;
  const which = text === question.toLowerCase() ? before : before.slice(nth, nth + 1);
  if (!which.length) return null;
  if (!LEANS.test(text) || text.split(" ").length > 9) return null;
  const [first] = before;
  const sibling = siblingOf(kb, first, text);
  if (sibling) return { products: [sibling], line: false, plainly: "filter", marked: MARK };
  const marked = text.replace(/\b(it|its|that one|this one)\b/, MARK);
  return {
    products: which,
    line: false,
    plainly: question,
    marked: marked.includes(MARK) ? marked : `${MARK} ${marked}`,
  };
}

const aspectOf = ({ marked, products }: Goods, sized: boolean): Aspect => {
  if (PRICE.test(marked)) return "price";
  if (FLOW.test(marked)) return "flow";
  if (DOSE.test(marked)) return products[0]?.kind === "kit" ? "fit" : "dose";
  if (ABOUT.test(marked)) return "about";
  // The name alone: what a filter is matters less than whether it does for this tank.
  return marked.split(" ").length > 1 || sized ? "fit" : "about";
};

/** Something is done to the thing itself: "aquaclear 50 sponge change how often". */
const CARE = new RegExp(
  `\\b(replac\\w*|chang\\w*|clean\\w*)\\b(?!.* (with|by|for|to) )(?!.*\\bwater\\b)`,
);

const SIZED = new Set(["filter", "heater", "light", "kit", "air"]);

/** Names of things that the library also has as a material, which the rules for materials know better. */
const isMaterial = (goods: Goods, kb: Kb): boolean =>
  !goods.unknown &&
  // Two of them side by side are compared, which the rules for one material do not do.
  (goods.products.length === 1 || goods.line) &&
  goods.products.every(
    (p) =>
      (p.kind === "substrate" || p.kind === "ornament") && kb.materialsById.has(p.materialId ?? ""),
  );

/**
 * Whether the thing itself is the trouble and not what it is made of: a castle that is taller than the water, or a hide
 * that bettas get stuck in. The rules for materials would call the same resin or coconut fine.
 */
function isTrouble(
  { products }: Goods,
  asked: Query["animals"],
  design: TankDesign,
  kb: Kb,
): boolean {
  const [p, second] = products;
  if (!p || second) return false;
  const reason = sizeFit(p, design, kb)?.reason;
  if (reason === "tooWide" || reason === "tooTall") return true;
  // What a stone does to the water comes before what the notes on one brand of it say.
  const material = kb.materialsById.get(p.materialId ?? "");
  if (material && (movedBy(material, "raises") || movedBy(material, "lowers"))) return false;
  const livestock = asked.length
    ? asked.map(({ item }) => ({ speciesId: item.id, count: 1 }))
    : design.livestock;
  return worstOf(harmsOf(p, { ...design, livestock }, kb)) !== "info";
}

/**
 * A question with a brand in it. `query` answers one about the product itself. `reworded` is the question to hear in
 * place of one where the product only plays a part.
 */
export function shopQuestion(
  question: string,
  design: TankDesign,
  kb: Kb,
  topic: Topic | null,
): { query: Query } | { reworded: string } | null {
  const goods = goodsFor(kb, question, topic);
  if (!goods) return null;
  const plain = understand(goods.plainly, design, kb, null);
  const [first] = goods.products;
  const aspect = aspectOf(goods, first !== undefined && SIZED.has(first.kind));
  if (
    (isMaterial(goods, kb) && !(aspect === "fit" && isTrouble(goods, plain.animals, design, kb))) ||
    hasValues(plain) ||
    ELSEWHERE.test(goods.marked) ||
    (first?.kind === "filter" && CARE.test(goods.marked))
  )
    return { reworded: goods.plainly };
  return {
    query: {
      ...plain,
      raw: question,
      intent: "product",
      goods,
      aspect,
      linked: true,
      basic: undefined,
      reply: undefined,
      unknown: [],
      materials: [],
    },
  };
}
