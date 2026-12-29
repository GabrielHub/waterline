import { advisorCopy as say } from "../../copy/advisor";
import { reason } from "../context";
import type { Context, Draft } from "../context";
import type { Reply } from "../understand";
import { answerContents } from "./overview";
import { planChange, toxinsKnown, waterFirst } from "./shared";

/** Ammonia or nitrite cannot wait until somebody has found the right words. */
function water(c: Context): Pick<Draft, "severity" | "reasons" | "actions"> {
  const plan = waterFirst(c);
  if (!plan) return {};
  return {
    severity: "warn",
    reasons: [
      reason(say.health.known(toxinsKnown(c)), "warn"),
      reason(plan.first, "warn"),
      plan.then ? reason(plan.then) : null,
    ],
    actions: [planChange(c, plan.percent)],
  };
}

/** What Ask says when a question could mean several things, does not say about whom it is, or is no question at all. */
export function answerBack(c: Context, reply: Reply): Draft {
  const s = say.replies;
  const next = [say.ask.whatNext, say.ask.status, say.ask.tasks];
  switch (reply.say) {
    case "unsure":
    case "whichAnimal":
    case "whichPlant":
    case "whichValue": {
      const first = water(c);
      const hint =
        reply.say === "unsure"
          ? s.unsureHint
          : reply.choices.length
            ? null
            : s.nameIt(reply.example);
      return {
        verdict: "info",
        headline: s[reply.say],
        ...first,
        reasons: [...(first.reasons ?? []), hint === null ? null : reason(hint)],
        choices: [...reply.choices],
      };
    }
    case "app":
      return {
        verdict: "info",
        headline: s.app,
        actions: [
          { type: "open-page", page: "setup", label: say.actions.setUp },
          { type: "open-page", page: "stock", label: say.actions.openStock },
          { type: "open-page", page: "plan", label: say.actions.openPlan },
        ],
        followUps: next,
      };
    case "mine":
      return answerContents(c);
    case "cannotSee":
      return {
        verdict: "info",
        headline: s.cannotSee,
        actions: [{ type: "open-page", page: "library", label: say.actions.openPlants }],
      };
    default:
      return { verdict: "info", headline: s[reply.say], followUps: next };
  }
}
