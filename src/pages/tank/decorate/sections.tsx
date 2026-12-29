import { useId, useMemo } from "react";
import { tank as copy } from "../../../copy/tank";
import { useKb } from "../../../data";
import { useDesign, usePrefs } from "../../../domain/store";
import type { SceneSpec } from "../../../domain/types";
import { fmtLength } from "../../../domain/units";
import { lowerName } from "../../../domain/names";
import { Button, Segmented, Slider, Switch, TextLink } from "../../../ui";
import { useAssetIndex } from "../../../ui/figures/assetIndex";
import { askAboutPlan, changeScene, changeTank, setLamp, startSculpting, useTank } from "../store";
import type { Brush } from "../store";
import { ListNote } from "./ListNote";
import {
  BACKDROPS,
  FITTINGS,
  FURNITURE,
  materialPicture,
  SUBSTRATES,
  useMaterials,
} from "./materials";
import { OfferCard } from "./OfferCard";
import { offerForGround } from "./planOffer";
import { roomPicture, useRooms } from "./rooms";
import {
  FramedTank,
  GlassOfWater,
  Heap,
  MaterialShelf,
  Offcut,
  Slab,
  StandPicture,
  TINTS,
} from "./Samples";
import { Bench, Choice, Shelf, ShelfGroup } from "./Shelf";
import { shelfHeight } from "./shelfHeight";
import { Thumb } from "./Thumb";

const words = copy.decorate;
const optionsOf = <T extends string>(labels: Readonly<Record<T, string>>) =>
  (Object.keys(labels) as T[]).map((value) => ({ value, label: labels[value] }));

/** Changes one part of the scene as one undo step per drag. */
const patchSubstrate = (patch: Partial<SceneSpec["substrate"]>, key?: string): void =>
  changeScene(({ substrate }) => ({ substrate: { ...substrate, ...patch } }), key);
const patchLamp = (patch: Partial<SceneSpec["lamp"]>, key?: string): void =>
  changeScene(({ lamp }) => ({ lamp: { ...lamp, ...patch } }), key);
const patchStand = (patch: Partial<SceneSpec["stand"]>): void =>
  changeScene(({ stand }) => ({ stand: { ...stand, ...patch } }));

const BRUSHES = [
  { value: "off", label: words.ground.off },
  { value: "raise", label: words.ground.raise },
  { value: "lower", label: words.ground.lower },
  { value: "smooth", label: words.ground.smooth },
] as const satisfies readonly { value: Brush | "off"; label: string }[];

export function Ground() {
  const design = useDesign();
  const kb = useKb();
  const prefs = usePrefs();
  const materials = useMaterials(SUBSTRATES);
  const sculpting = useTank((s) => s.sculpting);
  const brushCm = useTank((s) => s.brushCm);
  const { substrate } = design.scene;
  const offer = kb && offerForGround(design, kb);
  const deepest = Math.max(4, Math.round(design.tank.heightCm * 0.4));
  const shaped = substrate.sculpt.some((height) => height !== 0);
  const depth = (cm: number) => fmtLength(cm, prefs);
  return (
    <>
      <Shelf className="flex-1">
        <MaterialShelf
          label={words.ground.material}
          materials={materials}
          names={words.ground.names}
          value={substrate.asset}
          onChange={(asset) => {
            patchSubstrate({ asset });
            askAboutPlan(design.id, () => ({ ground: asset }));
          }}
          picture={(entry) => <Heap entry={entry} />}
        />
      </Shelf>
      <Bench wide>
        {offer && <OfferCard offer={offer} />}
        <Slider
          label={words.ground.front}
          value={substrate.frontCm}
          min={1}
          max={deepest}
          step={0.5}
          format={depth}
          onChange={(frontCm) => patchSubstrate({ frontCm }, "front")}
        />
        <Slider
          label={words.ground.back}
          value={substrate.backCm}
          min={1}
          max={deepest}
          step={0.5}
          format={depth}
          onChange={(backCm) => patchSubstrate({ backCm }, "back")}
        />
        <Segmented
          label={words.ground.shape}
          showLabel
          fill
          size="sm"
          options={BRUSHES}
          value={sculpting ?? "off"}
          onChange={(brush) => startSculpting(brush === "off" ? null : brush)}
        />
        {sculpting && (
          <Slider
            label={words.ground.brush}
            value={brushCm}
            min={3}
            max={24}
            format={depth}
            onChange={(next) => useTank.setState({ brushCm: next })}
          />
        )}
        {shaped && (
          <Button size="sm" onClick={() => patchSubstrate({ sculpt: [] })}>
            {words.ground.level}
          </Button>
        )}
      </Bench>
    </>
  );
}

export function Water() {
  const { tannins } = useDesign().scene;
  const group = useId();
  // The slider has more steps than there are glasses, so the nearest one is marked.
  const nearest = Math.round(tannins * (TINTS.length - 1));
  return (
    <>
      <Shelf className="flex-1">
        <ShelfGroup label={words.water.tint} hideLabel choice>
          {TINTS.map(([value, colour, opacity], n) => (
            <Choice
              key={value}
              group={group}
              chosen={n === nearest}
              onChoose={() => changeScene({ tannins: value })}
              name={words.water.tints[n]}
              picture={<GlassOfWater colour={colour} opacity={opacity} />}
            />
          ))}
        </ShelfGroup>
      </Shelf>
      <Bench>
        <Slider
          label={words.water.tint}
          value={tannins}
          min={0}
          max={1}
          step={0.02}
          format={(v) => `${Math.round(v * 100)}%`}
          ends={[words.water.clear, words.water.tea]}
          onChange={(next) => changeScene({ tannins: next }, "tint")}
        />
        <p>{words.water.tintNote}</p>
      </Bench>
    </>
  );
}

const BACKS = [
  ["clear", "linear-gradient(160deg, #e8f3f0, #b7d3ce)"],
  ["black", "#0b0d0e"],
  ["white", "#f1f3f1"],
  ["frosted", "linear-gradient(#dfe9e8, #b9cbc9)"],
  ["blue-gradient", "linear-gradient(#8cc0d6, #174f78)"],
] as const satisfies readonly (readonly [SceneSpec["background"]["type"], string])[];
const BACK_ASPECT = 1.2;

export function TankLook() {
  const { tank, scene } = useDesign();
  const backdrops = useMaterials(BACKDROPS);
  const { background } = scene;
  const id = useId();
  return (
    <>
      <Shelf className="flex-1">
        <ShelfGroup label={words.tank.frame} choice>
          {optionsOf(words.tank.frames).map(({ value, label }) => (
            <Choice
              key={value}
              group={`${id}-frame`}
              chosen={tank.frame === value}
              onChoose={() => changeTank({ frame: value })}
              name={label}
              picture={<FramedTank frame={value} />}
            />
          ))}
        </ShelfGroup>
        <ShelfGroup label={words.tank.glass} choice>
          {optionsOf(words.tank.glasses).map(({ value, label }) => (
            <Choice
              key={value}
              group={`${id}-glass`}
              chosen={tank.glass === value}
              onChoose={() => changeTank({ glass: value })}
              name={label}
              picture={<Offcut glass={value} />}
            />
          ))}
        </ShelfGroup>
        <ShelfGroup label={words.tank.back} choice>
          {BACKS.map(([value, look]) => (
            <Choice
              key={value}
              group={`${id}-back`}
              chosen={background.type === value}
              onChoose={() => changeScene({ background: { type: value } })}
              name={words.tank.backs[value]}
              picture={<Slab background={look} aspect={BACK_ASPECT} />}
            />
          ))}
        </ShelfGroup>
        <MaterialShelf
          label={words.tank.backMaterial}
          materials={backdrops}
          value={background.type === "material" ? (background.material ?? "") : ""}
          onChange={(material) => changeScene({ background: { type: "material", material } })}
          picture={(entry) => (
            <Slab
              background={entry.swatch ?? "var(--water)"}
              picture={materialPicture(entry.id)}
              aspect={BACK_ASPECT}
            />
          )}
        />
      </Shelf>
      <Bench>
        <Switch
          label={words.tank.lid}
          hint={words.tank.lidNote}
          checked={tank.lid}
          onChange={(lid) => changeTank({ lid })}
        />
        <p>{words.tank.glassNote[tank.glass]}</p>
        <p>
          <TextLink to="/plan">{words.tank.size}</TextLink>
        </p>
      </Bench>
    </>
  );
}

/** Colour of white light at a given temperature, close enough for the track of a slider. */
const KELVIN_SCALE = "linear-gradient(90deg, #ffb46b, #ffe1bd 32%, #ffffff 58%, #cfe0ff)";

/** The models of the lamps among the equipment, and the shape of their pictures. */
const LAMPS: Record<SceneSpec["lamp"]["style"], { asset: string; height: number; aspect: number }> =
  {
    slim: { asset: "led-bar-slim", height: 0.6, aspect: 2.29 },
    wood: { asset: "led-bar-wood-trim", height: 0.62, aspect: 2.24 },
    "pendant-brass": { asset: "pendant-brass", height: 0.94, aspect: 1 },
    "pendant-black": { asset: "pendant-black", height: 0.94, aspect: 0.59 },
  };

export function Light() {
  const { lamp } = useDesign().scene;
  const on = useTank((s) => s.lampOn);
  const equipment = useAssetIndex("equipment");
  const group = useId();
  return (
    <>
      <Shelf className="flex-1">
        <ShelfGroup label={words.light.style} choice>
          {optionsOf(words.light.styles).map(({ value, label }) => {
            const { asset, height, aspect } = LAMPS[value];
            const entry = equipment.get(asset);
            const box = shelfHeight(height, aspect);
            return (
              <Choice
                key={value}
                group={group}
                chosen={lamp.style === value}
                onChoose={() => patchLamp({ style: value })}
                name={label}
                hangs={value.startsWith("pendant")}
                picture={
                  entry ? (
                    <Thumb folder="equipment" entry={entry} style={box} />
                  ) : (
                    <span className="block" style={box} />
                  )
                }
              />
            );
          })}
        </ShelfGroup>
      </Shelf>
      <Bench>
        <Switch label={words.light.on} checked={on} onChange={setLamp} />
        <Slider
          label={words.light.brightness}
          value={lamp.intensity}
          min={0.2}
          max={1.5}
          step={0.05}
          format={(v) => `${Math.round(v * 100)}%`}
          onChange={(intensity) => patchLamp({ intensity }, "brightness")}
        />
        <div>
          <Slider
            label={words.light.colour}
            value={lamp.kelvin}
            min={2700}
            max={10000}
            step={100}
            format={words.light.kelvin}
            onChange={(kelvin) => patchLamp({ kelvin }, "kelvin")}
          />
          <div
            className="h-2 rounded-full shadow-[inset_0_0_0_1px_var(--edge)]"
            style={{ background: KELVIN_SCALE }}
            aria-hidden
          />
          <div className="mt-1 flex justify-between text-sm text-silt" aria-hidden>
            <span>{words.light.warm}</span>
            <span>{words.light.cool}</span>
          </div>
        </div>
      </Bench>
    </>
  );
}

export function RoomSection() {
  const { roomId, time, stand } = useDesign().scene;
  const { status, rooms, retry } = useRooms();
  const materials = useAssetIndex("materials");
  const group = useId();
  const here = rooms.find((room) => room.id === roomId);
  const suited = here?.standSuggestion ? materials.get(here.standSuggestion) : undefined;
  return (
    <>
      {rooms.length === 0 ? (
        <ListNote onRetry={status === "failed" && retry}>
          {status === "ready" ? words.room.none : words.room[status]}
        </ListNote>
      ) : (
        <Shelf className="flex-1">
          <ShelfGroup label={words.room.place} hideLabel choice>
            {rooms.map((room) => (
              <Choice
                key={room.id}
                group={group}
                chosen={room.id === roomId}
                onChoose={() => changeScene({ roomId: room.id })}
                name={room.name}
                picture={
                  <img
                    src={roomPicture(room.id)}
                    alt=""
                    loading="lazy"
                    draggable={false}
                    onError={(event) => {
                      event.currentTarget.style.visibility = "hidden";
                    }}
                    className="block max-w-none object-cover"
                    style={shelfHeight(0.96, 1.6)}
                  />
                }
              />
            ))}
          </ShelfGroup>
        </Shelf>
      )}
      <Bench>
        <Segmented<SceneSpec["time"]>
          label={words.room.time}
          showLabel
          fill
          size="sm"
          options={optionsOf(words.room.times)}
          value={time}
          onChange={(next) => changeScene({ time: next })}
        />
        {here?.description && <p>{here.description}</p>}
        {suited && suited.id !== stand.material && (
          <Button
            className="h-auto! min-h-11 py-2 text-left whitespace-normal!"
            onClick={() => patchStand({ material: suited.id })}
          >
            {words.room.matchStand(lowerName(suited.name ?? suited.id))}
          </Button>
        )}
      </Bench>
    </>
  );
}

const GROUP_OF: Record<string, "wood" | "stone" | "metal"> = {
  wood: "wood",
  stone: "stone",
  floor: "stone",
  wall: "stone",
  metal: "metal",
};

export function Stand() {
  const { stand } = useDesign().scene;
  const furniture = useMaterials(FURNITURE);
  const fittings = useMaterials(FITTINGS);
  const group = useId();
  const groups = useMemo(
    () =>
      (["wood", "stone", "metal"] as const).map((key) => ({
        key,
        list: furniture.filter((entry) => GROUP_OF[entry.category ?? ""] === key),
      })),
    [furniture],
  );
  const open = stand.style === "frame";
  return (
    <Shelf className="flex-1">
      <ShelfGroup label={words.stand.style} choice>
        {optionsOf(words.stand.styles).map(({ value, label }) => (
          <Choice
            key={value}
            group={group}
            chosen={stand.style === value}
            onChoose={() => patchStand({ style: value })}
            name={label}
            picture={<StandPicture style={value} material={stand.material} accent={stand.accent} />}
          />
        ))}
      </ShelfGroup>
      {groups.map(({ key, list }) => (
        <MaterialShelf
          key={key}
          label={words.stand.of(open ? words.stand.top : words.stand.body, words.stand.groups[key])}
          materials={list}
          value={stand.material}
          onChange={(material) => patchStand({ material })}
        />
      ))}
      {/* A plinth is one solid block without fittings. */}
      {stand.style !== "plinth" && (
        <MaterialShelf
          label={open ? words.stand.frame : words.stand.accent}
          materials={fittings}
          value={stand.accent}
          onChange={(accent) => patchStand({ accent })}
        />
      )}
    </Shelf>
  );
}
