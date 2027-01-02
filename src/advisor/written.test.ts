import { describe, expect, it } from "vite-plus/test";
import { advisorCopy } from "../copy/advisor";
import type { Answer } from "./types";
import { asWritten, HEADINGS, readWritten } from "./written";

const ANSWER = `verdict: maybe
Yes, once you add a lid.
- Bettas jump, and your tank has no cover.
! Keep only one male.
source: species/betta
source: articles/lids
next: How many bettas can I keep?`;

const [WHY, NEXT, VET] = HEADINGS;
const URGENT = `verdict: act now
Your fish are short of air. Act now.
1. Point the filter outlet at the surface.
2. Change a quarter of the water.
! Do not add medicine.
# ${WHY}
- Warm water holds less oxygen.
# ${VET}
- Two or more fish die.
source: problems/low-oxygen
next: How often should I change water?`;

describe("answers as Claude writes them", () => {
  it("drops a dose of a medicine, and keeps the rest", () => {
    const { headline, reasons } = readWritten(
      "verdict: maybe\nUse 2 g of salt per litre.\n- Move the shrimp first. Then add 5 mL of the medicine\n- Add air, and wait",
      true,
    );
    expect(headline).toBe(advisorCopy.medicines.labelDose);
    expect(reasons.map((r) => r.text)).toEqual(["Move the shrimp first.", "Add air, and wait"]);
  });

  it("reads every part", () => {
    expect(readWritten(ANSWER, true)).toEqual({
      verdict: "maybe",
      headline: "Yes, once you add a lid.",
      steps: [],
      reasons: [
        { text: "Bettas jump, and your tank has no cover." },
        { text: "Keep only one male.", severity: "warn" },
      ],
      sections: [],
      records: ["species/betta", "articles/lids"],
      followUps: ["How many bettas can I keep?"],
    });
  });

  it("reads what to do, in order, how urgent it is and what can wait", () => {
    expect(readWritten(URGENT, true)).toEqual({
      verdict: "info",
      severity: "stop",
      headline: "Your fish are short of air. Act now.",
      steps: [
        { text: "Point the filter outlet at the surface." },
        { text: "Change a quarter of the water." },
      ],
      reasons: [{ text: "Do not add medicine.", severity: "warn" }],
      sections: [
        { title: WHY, points: [{ text: "Warm water holds less oxygen." }] },
        { title: VET, points: [{ text: "Two or more fish die." }] },
      ],
      records: ["problems/low-oxygen"],
      followUps: ["How often should I change water?"],
    });
  });

  it.each([
    ["act now", "info", "stop"],
    ["Act today", "info", "warn"],
    ["no", "no", undefined],
    ["act soon", "info", undefined],
    ["stop", "info", undefined],
  ])("takes only the verdicts it knows: %s", (word, verdict, severity) => {
    const written = readWritten(`verdict: ${word}\nTest the water.`, true);
    expect([written.verdict, written.severity]).toEqual([verdict, severity]);
  });

  it("takes only the headings it knows, once each and never empty", () => {
    const text = `Test the water.
# ${NEXT}
# ${WHY.toUpperCase()}
- One.
# Summary
- Two.
## **${WHY}**
- Three.`;
    expect(readWritten(text, true)).toMatchObject({
      reasons: [{ text: "Two." }],
      sections: [{ title: WHY, points: [{ text: "One." }, { text: "Three." }] }],
    });
  });

  it.each([ANSWER, URGENT])("never shows part of a label while the text arrives", (whole) => {
    const { headline: full } = readWritten(whole, true);
    for (let end = 0; end <= whole.length; end += 1) {
      const { headline, steps, reasons, sections } = readWritten(whole.slice(0, end), false);
      const points = [...steps, ...reasons, ...sections.flatMap((s) => s.points)];
      for (const text of [headline, ...points.map((r) => r.text)])
        expect(text).not.toMatch(/verdict|source|next|species|^s|^n|^v|^\d|#/);
      expect(full).toContain(headline);
    }
  });

  it("shows a sentence while it grows", () => {
    expect(readWritten("verdict: yes\nYes, 6 more", false).headline).toBe("Yes, 6 more");
    expect(readWritten("verdict: yes\nYes.\n- They need", false).reasons).toEqual([
      { text: "They need" },
    ]);
  });

  it("copes with an answer that leaves the form", () => {
    const written = readWritten("## **Yes** \u2014 add them.\n\n1) Test it.\n* Add six.", true);
    expect(written).toMatchObject({
      verdict: "info",
      headline: "Yes, add them.",
      steps: [{ text: "Test it." }],
      reasons: [{ text: "Add six." }],
    });
  });

  it("puts an earlier answer into the same form", () => {
    const { records, followUps, ...parts } = readWritten(URGENT, true);
    const earlier: Answer = {
      ...parts,
      reasons: [{ text: "Do not", detail: "add medicine.", severity: "warn" }],
      actions: [],
      facts: [],
      sources: [],
      followUps,
      topic: {
        intent: "health",
        animals: [],
        plants: [],
        materials: [],
        problems: [],
        question: "",
      },
      by: "local",
    };
    expect(records).toHaveLength(1);
    expect(asWritten(earlier)).toBe(URGENT.slice(0, URGENT.indexOf("\nsource:")));
    // Answers saved before there were steps and sections have neither.
    const { steps: _steps, sections: _sections, severity: _severity, ...old } = earlier;
    expect(asWritten({ ...old, verdict: "yes" })).toBe(
      "verdict: yes\nYour fish are short of air. Act now.\n! Do not add medicine.",
    );
  });

  it("is empty when nothing was written", () => {
    expect(readWritten("", true).headline).toBe("");
    expect(readWritten("verdict: yes\n", true).headline).toBe("");
  });
});
