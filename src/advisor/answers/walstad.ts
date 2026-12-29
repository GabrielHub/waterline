import { advisorCopy as say } from "../../copy/advisor";
import { bedLitres, hasBed, substrateLitres } from "../../domain/geometry";
import { listNames, pluralName } from "../../domain/names";
import {
  CAP_CM,
  DIRT_ID,
  disturbsCap,
  SOIL_CM,
  splitBed,
  WALSTAD_BED,
} from "../../domain/substrate";
import { fmtLength, fmtVolume } from "../../domain/units";
import { citeArticles, openRecord, reason } from "../context";
import type { Context, Draft } from "../context";
import type { Query } from "../understand";
import { planChange, toxinsKnown, waterFirst } from "./shared";

/** Give the amounts for a planned slope, or a level bed when the owner is exploring the method. */
function layersFor({ design, prefs }: Context, dirt: boolean): string {
  const { frontCm, backCm } = WALSTAD_BED;
  const litres = dirt ? bedLitres(design) : substrateLitres(design.tank, frontCm, backCm);
  const { baseL, capL } = splitBed(DIRT_ID, litres, design.tank);
  const amount = dirt ? say.walstad.current : say.walstad.amount;
  return amount(fmtVolume(baseL, prefs), fmtVolume(capL, prefs));
}

/** The soil and cap are an example for a new setup, never a suggestion to dig up a running tank. */
export function answerWalstad(
  c: Context,
  topic: Exclude<Query["walstad"], "changes" | undefined>,
): Draft {
  const { design, kb, prefs } = c;
  const s = say.walstad;
  const guide = kb.articlesById.get("dirted-tank");
  const open = guide ? openRecord("articles", guide) : null;
  const urgent = waterFirst(c);
  const dirt = design.substrateId === DIRT_ID && hasBed(design);
  const diggers = c.kept
    .filter(({ species }) => disturbsCap(species))
    .map(({ species }) => pluralName(species.name));
  const layers = s.layers(fmtLength(SOIL_CM, prefs), fmtLength(CAP_CM, prefs));
  const bed = dirt
    ? reason(s.covered)
    : design.status === "planning"
      ? reason(s.planned)
      : reason(s.existing, "warn");
  const planting = reason(design.plantLevel === "heavy" ? s.dense : s.sparse);
  const [headline, detail] = {
    depth: [layers, layersFor(c, dirt)],
    method: [s.method, s.book],
    cycle: [s.wait, s.tests],
    filter: [s.filter, s.air],
  }[topic];
  return {
    verdict: "info",
    severity: urgent ? "stop" : undefined,
    headline: urgent?.first ?? headline,
    steps: urgent
      ? [urgent.then ? reason(urgent.then) : null, reason(say.health.known(toxinsKnown(c)), "warn")]
      : [],
    reasons: [
      urgent ? reason(headline) : null,
      reason(detail),
      bed,
      diggers.length ? reason(s.digging(listNames(diggers)), "warn") : null,
      planting,
      reason(s.stock),
      topic === "method" ? reason(layers) : null,
    ],
    actions: [
      urgent ? planChange(c, urgent.percent) : null,
      open,
      { type: "open-page", page: "plan", label: say.actions.openPlan },
    ],
    sources: citeArticles(
      kb,
      "dirted-tank",
      ...(urgent ? ["reading-test-results"] : []),
      ...(topic === "cycle" ? ["fishless-cycling"] : []),
    ),
    followUps: [say.ask.whatPlants, say.ask.waterChange, say.ask.status],
  };
}
