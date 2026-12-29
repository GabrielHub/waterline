import { useState } from "react";
import {
  Button,
  Chips,
  ChoicePhrase,
  FilterSentence,
  LevelMark,
  Phrase,
  PictureRow,
  SpeciesFigure,
  Stepper,
  SwitchPhrase,
} from "..";
import type { FilterPart } from "..";
import type { StockingBand } from "../../domain/stocking";
import * as sample from "./samples";

const LEVELS: [number, StockingBand][] = [
  [64, "comfortable"],
  [82, "moderate"],
  [96, "full"],
  [129, "high"],
  [227, "severe"],
];

export function LevelsDemo() {
  return (
    <div className="space-y-6">
      {LEVELS.map(([percent, band]) => (
        <LevelMark key={band} size="line" percent={percent} band={band} />
      ))}
      <LevelMark percent={96} band="full">
        Your estimated stocking level
      </LevelMark>
      <LevelMark size="large" percent={64} band="comfortable">
        Estimated stocking level
      </LevelMark>
    </div>
  );
}

/** The filters of a long list: one of several, any number of several, a limit, a switch and some that are rare. */
export function FiltersDemo() {
  const [group, setGroup] = useState("all");
  const [moods, setMoods] = useState<string[]>([]);
  const [size, setSize] = useState<number | null>(null);
  const [tank, setTank] = useState<number | null>(null);
  const [alone, setAlone] = useState(false);
  const [sort, setSort] = useState("easy");
  const parts: FilterPart[] = [
    {
      kind: "one",
      label: "Group",
      words: { all: "All animals", tetras: "Tetras", plecos: "Plecos" }[group] ?? "",
      set: group !== "all",
      options: [
        { value: "all", label: "All animals", count: 1240 },
        { value: "tetras", label: "Tetras", count: 118 },
        { value: "plecos", label: "Plecos", count: 64 },
      ],
      value: group,
      onChange: setGroup,
    },
    {
      kind: "limit",
      label: "Adult size",
      words: size ? `up to ${size} cm` : "any size",
      set: size !== null,
      stops: [2, 3, 5, 8, 12, 20, 30],
      value: size,
      format: (cm) => `Up to ${cm} cm`,
      none: "Any size",
      onChange: setSize,
    },
    {
      kind: "any",
      label: "Temperament",
      words: moods.length ? moods.join(" or ").toLowerCase() : "any temperament",
      set: moods.length > 0,
      options: ["Peaceful", "Pushy", "Aggressive"].map((value) => ({ value, label: value })),
      value: moods,
      onChange: setMoods,
    },
    {
      kind: "switch",
      label: "Can live alone",
      words: "able to live alone",
      set: alone,
      onChange: setAlone,
    },
    {
      kind: "limit",
      label: "Tank size",
      words: `in tanks from ${tank} L`,
      set: tank !== null,
      rare: true,
      stops: [20, 60, 120, 200, 400],
      value: tank,
      format: (litres) => `Up to ${litres} L`,
      none: "Any tank",
      onChange: setTank,
    },
    {
      kind: "one",
      label: "Order",
      words: { easy: "easiest first", small: "smallest first" }[sort] ?? "",
      set: false,
      sorts: true,
      options: [
        { value: "easy", label: "Easiest first" },
        { value: "small", label: "Smallest first" },
      ],
      value: sort,
      onChange: setSort,
    },
  ];
  const clear = () => {
    setGroup("all");
    setMoods([]);
    setSize(null);
    setTank(null);
    setAlone(false);
  };
  return (
    <FilterSentence parts={parts} show="Show 118 animals" onClear={clear}>
      <p className="text-sm text-silt">118 animals found</p>
    </FilterSentence>
  );
}

export function SentencesDemo() {
  const [filter, setFilter] = useState("strong");
  const [lid, setLid] = useState(false);
  const [days, setDays] = useState<string[]>(["7"]);
  return (
    <div className="space-y-6">
      <div className="title sentence text-lg">
        A{" "}
        <ChoicePhrase
          label={`Change the filter, now ${filter}`}
          options={[
            { value: "gentle", label: "Gentle" },
            { value: "strong", label: "Strong" },
          ]}
          value={filter}
          onChange={setFilter}
        >
          {`${filter} filter`}
        </ChoicePhrase>{" "}
        for{" "}
        <Phrase
          label="Change the size, now 182 L"
          className="w-72 p-5"
          sheet="Tank size"
          footer={(close) => (
            <Button variant="primary" onClick={close}>
              Use this size
            </Button>
          )}
          panel={() => <p>Any controls. On phones this is a sheet with its button in the foot.</p>}
        >
          a 182 L tank
        </Phrase>
        ,{" "}
        <SwitchPhrase checked={lid} onChange={setLid}>
          with a lid
        </SwitchPhrase>
        .
      </div>
      <Chips
        label="Days"
        options={["3", "7", "14"].map((value) => ({ value, label: `${value} days` }))}
        value={days}
        onChange={setDays}
        single
      />
    </div>
  );
}

export function RowsDemo() {
  const [counts, setCounts] = useState([12, 6]);
  return (
    <ul className="space-y-5">
      {sample.sampleKb.species.slice(0, 2).map((species, i) => (
        <li key={species.id}>
          <PictureRow
            picture={<SpeciesFigure species={species} className="w-full" />}
            name={<p className="title text-lg leading-6">{species.name}</p>}
            detail="21% of the limit, room for 9 more"
            control={
              <Stepper
                what={species.name}
                value={counts[i]}
                onChange={(count) => setCounts(counts.with(i, count))}
              />
            }
          />
        </li>
      ))}
    </ul>
  );
}
