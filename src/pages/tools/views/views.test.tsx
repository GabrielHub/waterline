import type { ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vite-plus/test";
import { calmOutlet } from "../../../copy/flow";
import { tools as copy } from "../../../copy/tools";
import type { Kb } from "../../../data";
import { heatLossPerDegree } from "../../../domain/calculators";
import { waterChangeFor } from "../../../domain/chemistry";
import { flowFit } from "../../../domain/flow";
import { grossLitres, waterLitres } from "../../../domain/geometry";
import { pluralName } from "../../../domain/names";
import { fixtureKb, runningTank } from "../../../domain/planning.fixtures";
import { stockRows } from "../../../domain/stocking";
import { toxinResponse } from "../../../domain/toxins";
import type { Preferences, TankDesign, WaterTest } from "../../../domain/types";
import type { ToolContext } from "../context";
import { percent } from "../format";
import { lidSaving } from "../work";
import { Electricity, Filter } from "./gear";
import { Feeding } from "./other";
import { Co2 } from "./plants";
import { Weight } from "./size";
import { Ammonia, Salt } from "./treat";
import { TopUp, WaterChange } from "./water";

const METRIC: Preferences = { volume: "L", temp: "C", length: "cm", currency: "USD" };
const US: Preferences = { volume: "gal", temp: "F", length: "in", currency: "USD" };
const kb = fixtureKb();
const { items, shared } = copy;

function contextOf(design: TankDesign, prefs = METRIC, library: Kb | null = kb): ToolContext {
  return {
    design,
    kb: library,
    prefs,
    ownTank: true,
    grossL: grossLitres(design.tank),
    waterL: waterLitres(design),
    animals: library ? stockRows(design, library) : [],
  };
}

const tested = (test: Partial<WaterTest>): TankDesign =>
  runningTank({ tests: [{ id: "a", at: "2026-12-01T08:00:00Z", ...test }] });
const untested = runningTank({ tests: [] });
/** Nobody has said that the filter is ready. */
const cyclingTank = runningTank({ tests: [], status: "cycling" });

/** Everything a person reads on the page, for a tank and the numbers in the address. */
function read(
  View: ComponentType<{ ctx: ToolContext }>,
  design: TankDesign,
  search = "",
  prefs = METRIC,
): string {
  const html = renderToStaticMarkup(
    <MemoryRouter initialEntries={[`/tools/any?${search}`]}>
      <View ctx={contextOf(design, prefs)} />
    </MemoryRouter>,
  );
  return html
    .replaceAll(/<[^>]+>/g, "|")
    .replaceAll("\u00a0", " ")
    .replaceAll("&#x27;", "'");
}

describe("the ammonia tool", () => {
  const { status, act, trapped, trappedWhy, zeroSentence } = items.ammonia;

  it("keeps a saved reading of zero", () => {
    const page = read(Ammonia, tested({ ammonia: 0 }));
    expect(page).toContain(status.zero);
    expect(page).toContain(zeroSentence);
  });

  it("passes no judgement on a reading nobody took", () => {
    const page = read(Ammonia, untested);
    expect(page).toContain(shared.example(`0.5 ${shared.ppm}`, shared.tests.ammonia));
    for (const verdict of Object.values(status)) expect(page).not.toContain(verdict);
  });

  it("warns against a large change in acidic water, however much is toxic already", () => {
    for (const search of ["total=6&ph=6.5&temp=24", "total=20&ph=6.9&temp=30"]) {
      const page = read(Ammonia, untested, search);
      expect(page).toContain(status.trapped);
      expect(page).toContain(trapped(false));
      expect(page).toContain(trappedWhy);
      expect(page).not.toContain(status.act);
      expect(page).not.toContain(act(false));
    }
  });

  it("puts the change before the explanation", () => {
    const page = read(Ammonia, untested, "total=1&ph=8.4&temp=26");
    expect(page).toContain(status.act);
    expect(page.indexOf(act(false))).toBeGreaterThan(0);
    expect(page.indexOf(act(false))).toBeLessThan(page.indexOf("8.4"));
    const mild = read(Ammonia, untested, "total=1&ph=6.8&temp=24");
    expect(mild).toContain(status.low);
    expect(mild).toContain(items.ammonia.change("50%", true));
  });

  it("orders no water change in a tank that may hold no animals yet", () => {
    const high = read(Ammonia, cyclingTank, "total=2&ph=8&temp=25");
    expect(high).toContain(act(true));
    expect(high).toContain(items.ammonia.notReady);
    expect(high).toContain(shared.noAnimals);
    expect(high).not.toContain(status.act);
    expect(read(Ammonia, cyclingTank, "total=6&ph=6.5&temp=25")).toContain(trapped(true));
    expect(read(Ammonia, untested, "total=2&ph=8&temp=25")).not.toContain(shared.noAnimals);
  });

  it("asks for a change when a trace of ammonia is over the long-term limit", () => {
    const page = read(Ammonia, untested, "total=0.2&ph=8.6&temp=27");
    expect(page).toContain(status.watch);
    expect(page).toContain(items.ammonia.change("25%", false));
  });

  it("asks for the same change as the plan for any trace of ammonia", () => {
    const search = "total=0.1&ph=7&temp=25";
    const asked = toxinResponse({ ammonia: 0.1, ph: 7, tempC: 25 });
    expect(asked?.percent).toBe(25);
    expect(read(Ammonia, untested, search)).toContain(items.ammonia.change("25%", false));
  });

  it("still calls an example an example after the page is reloaded", () => {
    const link = "total=0.5&ph=7&temp=25";
    const example = shared.example(`0.5 ${shared.ppm}`, shared.tests.ammonia);
    expect(read(Ammonia, untested, `${link}&assumed=total`)).toContain(example);
    expect(read(Ammonia, tested({ ammonia: 0 }), `${link}&assumed=total`)).toContain(example);
    expect(read(Ammonia, untested, link)).not.toContain(example);
  });

  it("says when pH is only an estimate", () => {
    const planned = (source: "measured" | "estimated") =>
      runningTank({ tests: [], water: { ...untested.water, source } });
    expect(read(Ammonia, planned("estimated"), "total=1")).toContain(items.ammonia.phAssumed);
    expect(read(Ammonia, planned("measured"), "total=1")).not.toContain(items.ammonia.phAssumed);
    const both = { ...tested({ ammonia: 1, ph: 7.2 }), water: planned("estimated").water };
    expect(read(Ammonia, both)).not.toContain(items.ammonia.phAssumed);
  });
});

describe("the salt tool", () => {
  const plan = { warmth: "", cycling: false };
  const bottom = pluralName(kb.speciesById.get("bronze-corydoras")?.name ?? "");

  it("asks for no salt at zero nitrite", () => {
    for (const page of [
      read(Salt, tested({ nitrite: 0 })),
      read(Salt, untested, "use=nitrite&nitrite=0"),
    ]) {
      expect(page).toContain(items.salt.none);
      expect(page).toContain(items.salt.noneSentence);
      expect(page).not.toContain(items.salt.plain);
    }
  });

  it("still doses for the other uses when nitrite is zero", () => {
    const page = read(Salt, tested({ nitrite: 0 }), "use=recovery&litres=50");
    expect(page).toContain(`: 50 g ${items.salt.rest}|`);
    expect(page).not.toContain(items.salt.noneSentence);
  });

  it("marks an example, and quotes rates in the reader's units", () => {
    expect(read(Salt, untested)).toContain(shared.example(`1 ${shared.ppm}`, shared.tests.nitrite));
    const search = "use=nitrite&nitrite=1";
    expect(read(Salt, untested, search)).toContain(
      items.salt.sentence.nitrite({ ...plan, rate: items.salt.rate("0.16", false) }),
    );
    expect(read(Salt, untested, search, US)).toContain(
      items.salt.sentence.nitrite({ ...plan, rate: items.salt.rate("0.61", true) }),
    );
  });

  it("asks for a quarter of the water while nitrite is low", () => {
    const rate = items.salt.rate("0.16", false);
    const low = items.salt.sentence.nitriteLow({ ...plan, rate });
    expect(low).toMatch(/25% of the water today/);
    expect(read(Salt, untested, "use=nitrite&nitrite=0.25")).toContain(low);
  });

  it("names the animals that salt can harm", () => {
    const { harms } = items.salt;
    expect(read(Salt, untested, "use=nitrite&nitrite=1")).toContain(harms(bottom));
    expect(read(Salt, untested, "use=nitrite&nitrite=30")).toContain(harms(bottom));
    expect(read(Salt, tested({ nitrite: 0 }))).not.toContain(harms(bottom));
  });

  it("doses only for animals while the filter is not ready", () => {
    const page = read(Salt, cyclingTank, "use=nitrite&nitrite=1");
    const rate = items.salt.rate("0.16", false);
    expect(page).toContain(items.salt.sentence.nitrite({ ...plan, rate, cycling: true }));
    expect(page).toContain(shared.noAnimals);
  });
});

describe("the water change tool", () => {
  const text = items["water-change"];

  it("shows the size of each change when nitrate needs several", () => {
    const page = read(WaterChange, untested, "goal=nitrate&litres=100&from=60&to=20&tap=0");
    expect(page).toContain(`: 43% ${text.figureEach}|`);
    expect(page).toContain(`|43 L|`);
    expect(page).toContain(text.figureTimes(2));
    expect(page).toContain(text.steps(2, 1, "60", "20"));
    // The single change that would do the same: two thirds of the tank.
    expect(page).not.toContain("67%");
    expect(page).not.toContain(text.drifted("80"));
  });

  it("slows down for a tank that has drifted", () => {
    const page = read(WaterChange, untested, "goal=nitrate&litres=100&from=120&to=20&tap=0");
    expect(page).toContain(text.drifted("80"));
    const { steps, everyDays } = waterChangeFor(20, { nitrate: 120, tapNitrate: 0 });
    expect(steps[0]).toBeLessThanOrEqual(30);
    expect(page).toContain(`: ${steps[0]}% ${text.figureEach}|`);
    expect(page).toContain(text.steps(steps.length, everyDays, "120", "20"));
    // A small drop needs no series, however high the reading.
    const once = read(WaterChange, untested, "goal=nitrate&litres=100&from=100&to=80&tap=0");
    expect(once).toContain(text.nitrateSentence("100", "80"));
  });

  it("puts what a bad test asks for today before the usual change", () => {
    const page = read(WaterChange, tested({ ammonia: 1, ph: 8 }));
    expect(page).toMatch(/Water change: 77 L today/);
    expect(page).toMatch(/After that, change [\d.]+ L /);
    expect(read(WaterChange, tested({ ammonia: 0, nitrite: 0 }))).not.toContain("After that");
  });

  it("counts buckets the way people fill them", () => {
    const page = (percent: number, prefs = METRIC) =>
      read(WaterChange, untested, `litres=100&percent=${percent}`, prefs);
    expect(page(5)).toContain("half of a 10 L bucket");
    expect(page(10)).toContain("one 10 L bucket");
    expect(page(35)).toContain("3.5 buckets of 10 L");
    expect(page(38, US)).toContain("2 buckets of 5 gal");
  });
});

describe("the CO2 tool", () => {
  it("gives no figure when carbonate hardness reads zero", () => {
    const page = read(Co2, tested({ kh: 0, ph: 6 }));
    expect(page).toContain(items.co2.noKh.value);
    expect(page).not.toContain(items.co2.meter);
  });
});

describe("the feeding tool", () => {
  it("names one number of meals, and asks fry for the length they have now", () => {
    const { meals, length, lengthNow } = items.feeding;
    const fry = read(Feeding, untested, "who=one&count=500&lengthCm=2&stage=fry");
    expect(fry).toContain(meals.fry);
    expect(fry).not.toContain(meals.adult);
    expect(fry).toContain(lengthNow);
    expect(fry).not.toContain(length);
  });

  it("does not round a trace of food up to a pinch", () => {
    const few = read(Feeding, untested, "who=one&count=1&lengthCm=2&stage=adult");
    expect(few).toContain(items.feeding.pinches(0));
  });
});

describe("the weight tool", () => {
  it("changes its advice when the load grows and the tank does not", () => {
    const { status } = items.weight;
    const size = "lengthCm=90&widthCm=45&heightCm=45&floor=timber&stand=40";
    expect(read(Weight, untested, `${size}&rock=10`)).toContain(status.fine);
    expect(read(Weight, untested, `${size}&rock=700`)).toContain(status["get-advice"]);
  });
});

describe("the filter tool", () => {
  const { status } = items.filter;
  const calm = calmOutlet(pluralName(kb.speciesById.get("honey-gourami")?.name ?? ""));
  const gouramis = runningTank({ livestock: [{ speciesId: "honey-gourami", count: 2 }] });

  it("judges the flow on the box as the plan does", () => {
    for (const [rated, fit] of [
      [400, "weak"],
      [460, "good"],
      [900, "good"],
      [1100, "strong"],
    ] as const) {
      expect(flowFit(rated / 100, "community")).toBe(fit);
      expect(read(Filter, untested, `litres=100&need=community&rated=${rated}`)).toContain(
        status[fit],
      );
    }
  });

  it("asks for a calmed outlet only where the flow would tire the fish", () => {
    expect(read(Filter, gouramis, "need=community")).toContain(calm);
    expect(read(Filter, gouramis, "need=gentle")).not.toContain(calm);
  });
});

describe("running figures", () => {
  it("work out what a lid saves instead of quoting one share", () => {
    const tank = { ...untested.tank, lengthCm: 90, widthCm: 45, heightCm: 45, lid: false };
    const loss = heatLossPerDegree(tank);
    const gear = { filterW: 0, lightW: 0, lightHours: 0, otherW: 0, usdPerKwh: 0.2 };
    const saving = lidSaving(tank, { lossWPerC: loss, waterC: 25, roomC: 18, ...gear });
    expect(saving).toBeCloseTo(0.29, 2);
    const search = `loss=${loss}&water=25&room=18&filterW=0&lightW=0&hours=0&otherW=0`;
    expect(read(Electricity, runningTank({ tank }), search)).toContain(
      items.electricity.lid(percent(saving)),
    );
  });

  it("explain evaporation in the reader's units", () => {
    const text = items["top-up"].method;
    expect(read(TopUp, untested)).toContain(text("25 °C", "2.5 mm", "0.4 mm"));
    expect(read(TopUp, untested, "", US)).toContain(text("77 °F", "0.1 in", "0.02 in"));
  });
});
