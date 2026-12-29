import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vite-plus/test";
import type { Answer as AnswerData } from "../../advisor";
import { common } from "../../copy/common";
import { fixtureKb, runningTank } from "../../domain/planning.fixtures";
import { Answer } from "./Answer";

/** An answer as it was saved before there were steps, sections and a severity. */
const OLD: AnswerData = {
  verdict: "info",
  headline: "Your fish are short of air.",
  reasons: [{ text: "Warm water holds less oxygen." }],
  actions: [],
  facts: [],
  sources: [],
  followUps: ["How often should I change water?"],
  topic: { intent: "health", animals: [], plants: [], materials: [], problems: [], question: "" },
  by: "claude",
};

const show = (answer: AnswerData, compact = false): string =>
  renderToStaticMarkup(
    <MemoryRouter>
      <Answer
        entry={{
          id: "a",
          askedAt: "2026-12-01T08:00:00.000Z",
          question: "Why are my fish gasping?",
          answer,
          outcome: "answered",
          tank: runningTank(),
          applied: {},
        }}
        answer={answer}
        kb={fixtureKb()}
        writing={false}
        onAsk={() => undefined}
        onTry={() => undefined}
        compact={compact}
      />
    </MemoryRouter>,
  );

describe("an answer on the page", () => {
  it("shows the urgency, the steps in order, the reasons and then the headings", () => {
    const page = show({
      ...OLD,
      severity: "stop",
      steps: [{ text: "Add an air stone." }, { text: "Change a quarter of the water." }],
      sections: [{ title: "When to see a vet", points: [{ text: "Two or more fish die." }] }],
    });
    const parts = [
      common.issues.severity.stop,
      "<ol",
      "Add an air stone.",
      "Change a quarter of the water.",
      "Warm water holds less oxygen.",
      "When to see a vet",
      "Two or more fish die.",
    ].map((part) => page.indexOf(part));
    expect(parts).not.toContain(-1);
    expect(parts).toEqual(parts.toSorted((a, b) => a - b));
  });

  it("leaves the first sentence to the title, and says all of it in a narrow pane", () => {
    const answer = { ...OLD, headline: "No. Goldfish eat them." };
    expect(show(answer)).toContain("Goldfish eat them.");
    expect(show(answer)).not.toContain("No.");
    expect(show(answer, true)).toContain("No. Goldfish eat them.");
  });

  it("speaks no verdict that could contradict the words", () => {
    const page = show({ ...OLD, verdict: "yes", headline: "Your tank isn’t overstocked." }, true);
    expect(page).not.toMatch(/Yes|Looks good/);
  });

  it("still opens answers saved without them", () => {
    const page = show(OLD);
    expect(page).toContain("Warm water holds less oxygen.");
    expect(page).not.toContain("<ol");
  });
});
