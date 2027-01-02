import clsx from "clsx";
import { Check, Copy, Fish, Heart, Pencil, Plus, Thermometer, Trash2 } from "lucide-react";
import { useState } from "react";
import type { ReactNode } from "react";
import { useDesign, usePrefs } from "../../domain/store";
import type { Species } from "../../data/schema";
import { useKb } from "../../data";
import { fmt, fmtRange } from "../../domain/units";
import {
  AskBox,
  Button,
  ButtonLink,
  Checkbox,
  Combobox,
  Cutaway,
  Dialog,
  Disclosure,
  EmptyState,
  Field,
  IconButton,
  IssueList,
  LineChart,
  MenuItem,
  Meter,
  NumberField,
  Page,
  PlantFigure,
  Popover,
  QuestionList,
  RangeBar,
  Rolling,
  SearchField,
  Segmented,
  Select,
  Sheet,
  Slider,
  SourceList,
  SpeciesFigure,
  Stepper,
  Switch,
  TextArea,
  TextInput,
  TextLink,
  toast,
  Tooltip,
  Verdict,
} from "..";
import type { VerdictKind } from "..";
import { FiltersDemo, LevelsDemo, RowsDemo, SentencesDemo } from "./NewParts";
import * as sample from "./samples";

const STRATA = ["air", "deep", "bed", "pane"] as const;

/** One part of the kit in every stratum, side by side. */
function Everywhere({ name, children }: { name: string; children: ReactNode }) {
  return (
    <section aria-label={name} id={name.toLowerCase().replaceAll(" ", "-")}>
      <div className="grid md:grid-cols-2 xl:grid-cols-4">
        {STRATA.map((stratum) => (
          <div key={stratum} className={clsx(stratum, "min-w-0 bg-paper px-6 py-10")}>
            <h2 className="mb-6 text-xl">
              {name} <span className="font-normal text-silt">{stratum}</span>
            </h2>
            {children}
          </div>
        ))}
      </div>
    </section>
  );
}

function Part({ name, children }: { name: string; children: ReactNode }) {
  return (
    <section className="py-10">
      <h2 className="mb-5 text-xl">{name}</h2>
      {children}
    </section>
  );
}

const SCENES = {
  community: sample.community,
  neons: sample.neons,
  oscar: sample.oscar,
  empty: sample.empty,
  crowded: sample.crowded,
  cube: sample.cube,
};
type SceneName = keyof typeof SCENES;

function CutawayDemo() {
  const own = useDesign();
  const kb = useKb();
  const [name, setName] = useState<SceneName | "own">("community");
  const [neons, setNeons] = useState(30);
  const [considering, setConsidering] = useState(false);
  const [picked, setPicked] = useState("");
  const base = name === "own" ? own : SCENES[name];
  const design =
    name === "neons" ? { ...base, livestock: [{ speciesId: "neon-tetra", count: neons }] } : base;
  return (
    <>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <Segmented
          label="Tank"
          value={name}
          bright
          onChange={setName}
          options={[
            { value: "community", label: "Community" },
            { value: "neons", label: "Neons" },
            { value: "oscar", label: "Oscar" },
            { value: "empty", label: "Empty" },
            { value: "crowded", label: "Crowded" },
            { value: "cube", label: "Cube" },
            { value: "own", label: "Yours" },
          ]}
        />
        <Stepper what="neon tetras" value={neons} onChange={setNeons} max={300} />
        <Checkbox label="Consider 6 rasboras" checked={considering} onChange={setConsidering} />
        <span className="text-sm text-silt">{picked}</span>
      </div>
      <Cutaway
        design={design}
        kb={name === "own" ? kb : sample.sampleKb}
        onPick={setPicked}
        preview={considering ? { speciesId: "harlequin-rasbora", count: 6 } : null}
      />
    </>
  );
}

function ButtonsDemo() {
  const [saved, setSaved] = useState(true);
  return (
    <div className="flex flex-wrap items-center gap-2.5">
      <Button variant="primary" size="lg">
        Fill the tank
      </Button>
      <Button size="lg">Start over</Button>
      <Button variant="primary" icon={Plus}>
        Add 6 cardinal tetras
      </Button>
      <Button icon={Fish}>Compare</Button>
      <Button variant="quiet">Not now</Button>
      <Button variant="danger" icon={Trash2}>
        Delete tank
      </Button>
      <Button variant="primary" busy>
        Saving
      </Button>
      <Button disabled>Unavailable</Button>
      <Button variant="primary" disabled>
        Unavailable
      </Button>
      <Button size="sm">Small</Button>
      <Button size="sm" variant="primary">
        Small
      </Button>
      <Button size="sm" variant="quiet">
        Small
      </Button>
      <ButtonLink to="/stock">Go to stock</ButtonLink>
      <IconButton icon={Heart} label="Save to list" onClick={() => setSaved(!saved)} />
      <IconButton
        icon={Heart}
        label="Saved"
        pressed={saved}
        variant="secondary"
        onClick={() => setSaved(!saved)}
      />
      <IconButton icon={Pencil} label="Rename" size="sm" />
      <TextLink to="/method">How the numbers are worked out</TextLink>
    </div>
  );
}

function FiguresInPlace() {
  const [n, setN] = useState(65);
  const add = (by: number) => () => setN((now) => Math.max(0, now + by));
  return (
    <div className="space-y-5">
      <p className="title text-4xl">
        <Rolling>{`${n}%`}</Rolling>
      </p>
      <p className="text-lg">
        About{" "}
        <Rolling
          prose
          className="font-semibold"
        >{`$${(n * 21 + 103).toLocaleString("en")}`}</Rolling>{" "}
        for {n === 1 ? "one animal" : <Rolling prose>{`${n} animals`}</Rolling>}
      </p>
      <div className="flex flex-wrap gap-2" data-roll>
        {[1, 7, 40, -1, -7, -60].map((by) => (
          <Button key={by} size="sm" onClick={add(by)}>
            {by > 0 ? `Add ${by}` : `Take ${-by}`}
          </Button>
        ))}
      </div>
      <Stepper what="cardinal tetras" value={n} onChange={setN} />
      <Stepper what="corydoras" size="sm" value={n} onChange={setN} />
    </div>
  );
}

function ControlsDemo() {
  const [text, setText] = useState("");
  const [length, setLength] = useState(90);
  const [temp, setTemp] = useState(25);
  const [ppm, setPpm] = useState<number | null>(0.25);
  const [activity, setActivity] = useState(3);
  const [count, setCount] = useState(6);
  const [filter, setFilter] = useState("canister");
  const [plants, setPlants] = useState("light");
  const [lid, setLid] = useState(true);
  const [air, setAir] = useState(false);
  const [found, setFound] = useState("");
  const [query, setQuery] = useState("neon");
  return (
    <div className="grid gap-y-7">
      <Field label="Tank name" hint="Shown at the top of every page.">
        {(control) => (
          <TextInput {...control} value={text} onChange={(event) => setText(event.target.value)} />
        )}
      </Field>
      <Field label="Note" hint="Grows with what is written.">
        {(control) => <TextArea {...control} placeholder="What you saw or did" />}
      </Field>
      <NumberField
        label="Length"
        kind="length"
        value={length}
        onChange={setLength}
        min={20}
        max={300}
        hint={`${length.toFixed(1)} cm stored`}
      />
      <NumberField
        label="Water temperature"
        kind="temp"
        value={temp}
        onChange={setTemp}
        min={4}
        max={34}
        step={0.5}
      />
      <NumberField
        label="Ammonia"
        unit="ppm"
        value={ppm}
        onChange={setPpm}
        onClear={() => setPpm(null)}
        min={0}
        max={8}
        step={0.25}
        optional
      />
      <Field label="Filter">
        {(control) => (
          <Select
            {...control}
            value={filter}
            onChange={setFilter}
            options={[
              { value: "sponge", label: "Sponge filter" },
              { value: "canister", label: "Canister filter" },
            ]}
          />
        )}
      </Field>
      <Combobox
        label="Add an animal"
        placeholder="Name, for example neon tetra"
        search={(q) => sample.sampleKb.search(q, ["species"], 12).map((hit) => hit.item)}
        getKey={(s) => s.id}
        getLabel={(s) => s.name}
        renderItem={(s) => (
          <span className="flex items-center gap-3">
            <SpeciesFigure species={s} decorative className="h-6 w-12" />
            <span className="min-w-0">
              <span className="block truncate">{s.name}</span>
              <span className="block truncate text-xs text-silt">{s.scientific}</span>
            </span>
          </span>
        )}
        onSelect={(s) => setFound(s.name)}
      />
      <Slider
        label="Activity"
        min={1}
        max={5}
        value={activity}
        onChange={setActivity}
        ends={["Calm", "Lively"]}
      />
      <Segmented
        label="Plants"
        showLabel
        fill
        value={plants}
        onChange={setPlants}
        options={[
          { value: "none", label: "None" },
          { value: "light", label: "A few" },
          { value: "heavy", label: "Many" },
        ]}
      />
      <Segmented
        label="Level"
        size="sm"
        value={plants}
        onChange={setPlants}
        options={[
          { value: "none", label: "Top" },
          { value: "light", label: "Middle of the tank" },
          { value: "heavy", label: "Bottom" },
        ]}
      />
      <Stepper what="cardinal tetras" value={count} onChange={setCount} min={1} max={9} />
      <Slider label="Unavailable" min={0} max={10} value={4} onChange={() => undefined} disabled />
      <SearchField
        label="Search the library"
        placeholder="Search the library"
        size="lg"
        value={query}
        onChange={setQuery}
      />
      <Field label="Unavailable">
        {(control) => <TextInput {...control} value="Sponge filter" disabled readOnly />}
      </Field>
      <Checkbox label="Unavailable" checked disabled onChange={() => undefined} />
      <Checkbox label="Dark sand" checked={air} onChange={setAir} />
      <Checkbox
        label="Tank has a lid"
        hint="Needed for hatchetfish and other jumpers."
        checked={lid}
        onChange={setLid}
      />
      <Switch label="Air stone" hint="Helps in warm weather." checked={air} onChange={setAir} />
      <Field label="Your question" error="Write a question first." optional>
        {(control) => <TextInput {...control} placeholder="Can I add shrimp?" />}
      </Field>
      <AskBox />
      <p className="text-silt">Last found: {found || "nothing yet"}</p>
    </div>
  );
}

function PanelsDemo() {
  const [dialog, setDialog] = useState(false);
  const [sheet, setSheet] = useState<"modal" | "beside" | null>(null);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button onClick={() => setDialog(true)}>Open dialog</Button>
      <Button onClick={() => setSheet("modal")}>Open sheet</Button>
      <Button onClick={() => setSheet("beside")}>Open sheet beside the page</Button>
      <Popover
        label="Example"
        className="w-64 p-4"
        trigger={(props) => <Button {...props}>Open popover</Button>}
      >
        {(close) => (
          <>
            <p>Closes with Escape or a click outside.</p>
            <Button size="sm" className="mt-3" onClick={close}>
              Close it
            </Button>
          </>
        )}
      </Popover>
      <Popover
        label="Tank"
        className="w-64 p-1.5"
        placement="bottom-start"
        trigger={(props) => <Button {...props}>Open menu</Button>}
      >
        {(close) => (
          <ul>
            <MenuItem icon={Check} chosen onClick={close}>
              Living room
            </MenuItem>
            <MenuItem icon={Check} chosen={false} onClick={close}>
              Office cube
            </MenuItem>
            <MenuItem icon={Copy} onClick={close}>
              Duplicate
            </MenuItem>
          </ul>
        )}
      </Popover>
      <Tooltip text="Measured with the lamp on">
        <Button variant="quiet" icon={Thermometer}>
          Hover me
        </Button>
      </Tooltip>
      <Button
        onClick={() =>
          toast({
            text: "Added 6 cardinal tetras",
            tone: "fern",
            undo: () => undefined,
          })
        }
      >
        Show message
      </Button>
      <Dialog
        open={dialog}
        onClose={() => setDialog(false)}
        title="Remove all plants?"
        actions={
          <>
            <Button variant="danger" onClick={() => setDialog(false)}>
              Remove plants
            </Button>
            <Button onClick={() => setDialog(false)}>Keep them</Button>
          </>
        }
      >
        <p className="text-silt">This takes 23 plants out of the tank.</p>
      </Dialog>
      <Sheet
        open={sheet !== null}
        modal={sheet === "modal"}
        onClose={() => setSheet(null)}
        title="Decorate"
        footer={<Button variant="primary">Place in tank</Button>}
      >
        <div className="space-y-3">
          {Array.from({ length: 14 }, (_, i) => (
            <p key={i} className="pb-3">
              Piece {i + 1}
            </p>
          ))}
        </div>
      </Sheet>
    </div>
  );
}

function AnswersDemo() {
  const verdicts: [VerdictKind, string][] = [
    ["yes", "Yes, six more cardinals fit."],
    ["maybe", "Maybe, if you raise the temperature to 25 °C."],
    ["no", "No, an oscar needs a tank twice as long."],
    ["info", "Nitrate comes from fish waste and leftover food."],
  ];
  const sources = [
    {
      title: "Paracheirodon axelrodi, Cardinal tetra",
      url: "https://www.seriouslyfish.com/species/paracheirodon-axelrodi/",
    },
    { title: "Aquarium nitrogen cycle", url: "https://example.org/nitrogen" },
  ];
  return (
    <div className="space-y-10">
      {verdicts.map(([verdict, headline]) => (
        <Verdict
          key={verdict}
          verdict={verdict}
          headline={headline}
          size={verdict === "yes" || verdict === "no" ? "lg" : "md"}
        >
          {verdict === "yes" && <p>Your stocking level would go from 65% to 71%.</p>}
        </Verdict>
      ))}
      <SourceList sources={sources} confidence="medium" />
      <Disclosure summary="How to measure this" look="heading">
        <p>Fill the tube to the line, add eight drops and wait five minutes.</p>
      </Disclosure>
      <Disclosure summary="60 by 30 by 36 cm, strong filter, dense plants" look="field">
        <Stepper what="hours of light" value={8} onChange={() => undefined} />
      </Disclosure>
      <QuestionList
        questions={["Can I add shrimp?", "Why is my water cloudy after I changed the filter?"]}
        onAsk={(text) => toast({ text })}
      />
      <IssueList issues={sample.issues} />
      <IssueList issues={[]} />
      <EmptyState
        title="No water tests yet"
        body="Add your first test to see how the water changes over time."
        action={<Button variant="primary">Add a water test</Button>}
      />
    </div>
  );
}

function ReadingsDemo() {
  const prefs = usePrefs();
  const [load, setLoad] = useState(62);
  const species = ["neon-tetra", "cardinal-tetra", "bronze-corydoras", "discus"].flatMap(
    (id) => sample.sampleKb.speciesById.get(id) ?? [],
  );
  const rows = (list: Species[]) => list.map((s) => ({ id: s.id, name: s.name, range: s.tempC }));
  const temps = {
    format: (v: number) => fmt("temp", v, prefs),
    formatRange: (r: readonly [number, number]) => fmtRange("temp", r, prefs),
  };
  return (
    <div className="space-y-12">
      <div className="space-y-8">
        <Meter
          label="Stocking"
          value={load}
          preview={load + 24}
          max={200}
          format={(v) => `${v}%`}
          scale
          bands={[
            { to: 70, tone: "fern", label: "comfortable" },
            { to: 100, tone: "amber", label: "full" },
            { to: 200, tone: "cardinal", label: "overstocked" },
          ]}
        />
        <Stepper what="percent" value={load} onChange={setLoad} max={200} />
        <Meter
          label="Ammonia"
          value={0.6}
          max={2}
          format={(v) => `${v} ppm`}
          scale
          bands={[
            { to: 0.1, tone: "fern", label: "safe" },
            { to: 0.5, tone: "amber", label: "act soon" },
            { to: 2, tone: "cardinal", label: "dangerous" },
          ]}
        />
        <RangeBar label="Temperature" rows={rows(species.slice(0, 3))} value={25} {...temps} />
        <RangeBar label="Temperature with discus" rows={rows(species)} value={25} {...temps} />
      </div>
      <LineChart
        title="Cycling a new tank"
        x={sample.cycleDays}
        xLabel="Day"
        formatX={(d) => `Day ${d}`}
        formatY={(v) => `${v.toFixed(2)} ppm`}
        series={[
          { id: "nh3", name: "Ammonia", values: sample.cycle.ammonia },
          { id: "no2", name: "Nitrite", values: sample.cycle.nitrite },
          { id: "no3", name: "Nitrate", values: sample.cycle.nitrate },
        ]}
        limits={[{ value: 0.5, label: "Harmful above 0.5 ppm" }]}
      />
    </div>
  );
}

function FiguresDemo() {
  const kb = useKb();
  const plants = kb?.plants.length ? kb.plants.slice(0, 24) : sample.sampleKb.plants;
  return (
    <div className="space-y-8">
      <div className="grid grid-cols-2 items-end gap-6 md:grid-cols-4 lg:grid-cols-6">
        {[
          ...sample.drawnOnly,
          ...sample.sampleKb.species.filter((s) => !sample.drawnOnly.includes(s)),
        ].map((s) => (
          <div key={s.id}>
            <SpeciesFigure species={s} caption className="w-full" />
            <p className="mt-1 text-sm">{s.name}</p>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-3 items-end gap-6 md:grid-cols-6 lg:grid-cols-8">
        {plants.map((p) => (
          <div key={p.id}>
            <PlantFigure plant={p} className="h-32 w-full" />
            <p className="mt-1 text-sm">{p.name}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Development only: every shared component on one page, in every stratum. */
export default function UiKit() {
  return (
    <Page
      title="UI kit"
      intro="Every shared component with sample data. This page is not part of the published app."
      after={
        <>
          <Everywhere name="Buttons">
            <ButtonsDemo />
          </Everywhere>
          <Everywhere name="Figures">
            <FiguresInPlace />
          </Everywhere>
          <Everywhere name="Controls">
            <ControlsDemo />
          </Everywhere>
          <Everywhere name="Sentences">
            <SentencesDemo />
          </Everywhere>
          <Everywhere name="Filters">
            <FiltersDemo />
          </Everywhere>
          <Everywhere name="Levels">
            <LevelsDemo />
          </Everywhere>
          <Everywhere name="Rows">
            <RowsDemo />
          </Everywhere>
          <Everywhere name="Panels">
            <PanelsDemo />
          </Everywhere>
          <Everywhere name="Answers">
            <AnswersDemo />
          </Everywhere>
          <Everywhere name="Readings">
            <ReadingsDemo />
          </Everywhere>
        </>
      }
    >
      <Part name="Cutaway">
        <CutawayDemo />
      </Part>
      <Part name="Drawings">
        <FiguresDemo />
      </Part>
    </Page>
  );
}
