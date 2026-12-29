import { useMemo } from "react";
import { setupCopy } from "../../../copy/setup";
import type { Stone, Wood } from "../../../domain/layout";
import type { Goals, TankDesign } from "../../../domain/types";
import { Field, Select, TankSketch } from "../../../ui";
import { designFrom, ROOM_LOOKS } from "../design";
import { MARKS } from "../form";
import type { RoomLook, SetupForm } from "../form";
import { Pictures } from "../parts/Options";
import { Swatch } from "../parts/Swatch";
import type { StepProps } from "../parts/step";
import { useRooms } from "../rooms";

const copy = setupCopy.look;
const STYLES: readonly Goals["style"][] = [
  "nature",
  "jungle",
  "iwagumi",
  "dutch",
  "biotope",
  "classical",
  "bare",
];
const ROOMS: readonly RoomLook[] = ["any", "mahogany", "walnut", "oak", "marble", "noir", "pine"];
const STONES: readonly (Stone | "none")[] = [
  "none",
  "river",
  "seiryu",
  "dragon",
  "lava",
  "slate",
  "sandstone",
  "limestone",
];
const WOODS: readonly Wood[] = ["none", "spider-wood", "malaysian-driftwood"];

/** Every layout has the same filter and heater, so they only get in the way of comparing. */
const withoutEquipment = (design: TankDesign): TankDesign => ({
  ...design,
  scene: { ...design.scene, items: design.scene.items.filter((i) => i.kind !== "equipment") },
});

export function Look({ form, patch, kb }: StepProps) {
  const existing = form.start === "existing";
  const { style } = MARKS.look(form);
  const rooms = useRooms();
  const { style: _style, roomLook: _roomLook, roomId: _roomId, ...others } = form;
  const key = JSON.stringify(others);
  const sketches = useMemo(() => {
    // The sketches show plants and hardscape. Leaving the animals out saves choosing them seven times.
    const bare: SetupForm = {
      ...form,
      looks: [],
      activity: null,
      favourites: [],
      invertebrates: [],
      // Without stones, wood and plants all layouts of a tank that exists would look the same.
      stone: form.stone ?? "river",
      wood: form.wood ?? "spider-wood",
      plants: existing && (form.plants ?? "none") === "none" ? "light" : form.plants,
    };
    return STYLES.map((value) => ({
      value,
      design: withoutEquipment(designFrom({ ...bare, style: value }, kb, true)),
    }));
    // `key` holds every answer the sketches depend on.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [kb, key]);
  return (
    <>
      {existing && (
        <div className="grid max-w-xl gap-4 sm:grid-cols-2">
          <Field label={copy.stone}>
            {(control) => (
              <Select
                {...control}
                value={form.stone ?? "none"}
                onChange={(stone) => patch({ stone })}
                options={STONES.map((value) => ({ value, label: copy.stones[value] }))}
              />
            )}
          </Field>
          <Field label={copy.wood}>
            {(control) => (
              <Select
                {...control}
                value={form.wood ?? "none"}
                onChange={(wood) => patch({ wood })}
                options={WOODS.map((value) => ({ value, label: copy.woods[value] }))}
              />
            )}
          </Field>
        </div>
      )}
      <Pictures
        legend={copy.style}
        named
        about={copy.styleHint[style]}
        grid="grid-cols-[repeat(auto-fill,minmax(min(7.5rem,100%),1fr))] sm:grid-cols-3 xl:grid-cols-4"
        value={style}
        onChange={(value) => patch({ style: value })}
        options={sketches.map(({ value, design }) => ({
          value,
          title: copy.styles[value],
          figure: <TankSketch design={design} className="block w-full" />,
        }))}
      />
      <Pictures
        legend={copy.room}
        named
        grid="grid-cols-[repeat(auto-fill,minmax(min(7.5rem,100%),1fr))] sm:grid-cols-3 xl:grid-cols-4"
        value={form.roomLook}
        onChange={(roomLook) => patch({ roomLook })}
        options={ROOMS.map((value) => ({
          value,
          title: copy.rooms[value],
          figure: <Stand look={value} />,
        }))}
      />
      {rooms.length > 1 && (
        <Pictures
          legend={copy.place}
          named
          grid="grid-cols-1 sm:grid-cols-2"
          value={form.roomId ?? "study"}
          onChange={(roomId) => patch({ roomId })}
          options={rooms.map((room) => ({
            value: room.id,
            title: room.name,
            figure: (
              <img
                src={`${import.meta.env.BASE_URL}assets/rooms/${room.id}/thumb.webp`}
                alt=""
                width={640}
                height={400}
                loading="lazy"
                className="aspect-8/5 w-full object-cover"
              />
            ),
          }))}
        />
      )}
    </>
  );
}

/** The body of the stand with a strip of its fittings, as photographed materials. */
function Stand({ look }: { look: RoomLook }) {
  if (look === "any")
    return (
      <span className="flex h-24">
        {(["mahogany", "oak", "marble", "noir"] as const).map((other) => (
          <Swatch
            key={other}
            material={ROOM_LOOKS[other].stand.material}
            className="h-full w-1/4"
          />
        ))}
      </span>
    );
  const { stand } = ROOM_LOOKS[look];
  return (
    <span className="block h-24">
      <Swatch material={stand.accent} className="block h-2 w-full" />
      <Swatch material={stand.material} className="block h-22 w-full" />
    </span>
  );
}
