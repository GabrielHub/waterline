import clsx from "clsx";
import { useEffect, useMemo, useRef } from "react";
import type { CSSProperties, ReactNode } from "react";
import { planCopy } from "../../copy/plan";
import type { Kb } from "../../data";
import { checkFlow } from "../../domain/flow";
import { grossLitres, waterLitres } from "../../domain/geometry";
import { useApp } from "../../domain/store";
import type { EquipmentSpec, LightLevel, Preferences, TankDesign } from "../../domain/types";
import { fmtTemp, fmtVolume, fmtWater } from "../../domain/units";
import { ChoicePhrase, DeviceFigure, Slider, Switch, TextLink } from "../../ui";
import { FILTER_DEVICE, LAMP_DEVICE } from "./logic/devices";
import { costsOf } from "./logic/sizing";
import type { Part, SizingCheck } from "./logic/sizing";
import { NumberPhrase } from "./shared/NumberPhrase";
import { Section, Status } from "./shared/Section";
import { letBubbles } from "./shared/stir";

const copy = planCopy.equipment;
const options = <T extends string>(labels: Record<T, string>) =>
  (Object.keys(labels) as T[]).map((value) => ({ value, label: labels[value] }));
const FILTERS = options<EquipmentSpec["filterType"]>(copy.filterTypes);
const LIGHTS = options<LightLevel>(copy.lightLevels);
const CO2 = options<EquipmentSpec["co2"]>(copy.co2Kinds);

/** Hours a day between which `checkLight` in logic/sizing.ts has nothing to say. */
const LIGHT_HOURS = [6, 10] as const;

/** A device. Let down into the water when the tank has it, and held above it, hardly seen, when not. */
function Picture({ id, inTank }: { id: string; inTank: boolean }) {
  const root = useRef<HTMLDivElement>(null);
  const before = useRef(inTank);
  useEffect(() => {
    if (inTank && !before.current && root.current) letBubbles(root.current);
    before.current = inTank;
  }, [inTank]);
  return (
    <div ref={root} className="relative flex h-full w-fit max-w-full items-center">
      <DeviceFigure
        id={id}
        className={clsx("plan-gear max-h-full w-auto max-w-full", !inTank && "plan-gear-out")}
      />
    </div>
  );
}

/** One piece of equipment: what it is, its settings, and whether they suit the tank. */
function PartItem({
  check,
  device,
  inTank = true,
  children,
}: {
  check: SizingCheck;
  device: string | null;
  inTank?: boolean;
  children: ReactNode;
}) {
  return (
    <li className="max-md:grid max-md:grid-cols-[min(6.5rem,27vw)_minmax(0,1fr)] max-md:gap-x-5">
      <div className="h-72 max-md:h-44" aria-hidden>
        {device && <Picture key={device} id={device} inTank={inTank} />}
      </div>
      <div className="min-w-0 md:mt-6">
        <h3 className="text-xl">{copy[check.part]}</h3>
        <div className="mt-1.5 max-w-96 space-y-3">{children}</div>
        <Status health={check.health} className="mt-3.5 max-w-[42ch]">
          {check.text}
          {check.detail && <span className="mt-1 block text-silt">{check.detail}</span>}
        </Status>
      </div>
    </li>
  );
}

/** A slider with what the tank needs marked on its scale. The thumb is what it has. */
function NeedSlider({
  need: [low, high],
  ...slider
}: { need: readonly [number, number] } & Parameters<typeof Slider>[0]) {
  const { min, max } = slider;
  const at = (value: number) => ((Math.min(max, Math.max(min, value)) - min) / (max - min)) * 100;
  return (
    <div
      className="plan-need relative"
      style={{ "--low": at(low), "--high": at(high) } as CSSProperties}
    >
      <span className="plan-need-layer" aria-hidden />
      <Slider {...slider} className="relative" />
    </div>
  );
}

const LINE = "title text-lg leading-8";

interface EquipmentSectionProps {
  design: TankDesign;
  kb: Kb;
  prefs: Preferences;
  checks: Readonly<Record<Part, SizingCheck>>;
}

export function EquipmentSection({ design, kb, prefs, checks }: EquipmentSectionProps) {
  const update = useApp((s) => s.update);
  const { equipment, tank } = design;
  const costs = costsOf(design);
  const flow = useMemo(() => checkFlow(design, kb), [design, kb]);
  const set = (patch: Partial<EquipmentSpec>) =>
    update((d) => ({ equipment: { ...d.equipment, ...patch } }));
  const wrong = Object.values(checks).filter((c) => c.health === "warn").length;
  const tankLitres = grossLitres(tank);
  const { sentence } = copy;
  const watts = equipment.heaterWatts;

  return (
    <Section
      id="equipment"
      headline={wrong ? copy.some(wrong) : copy.allGood}
      health={wrong ? "warn" : "good"}
      detail={
        <p>
          {copy.detail(fmtWater(waterLitres(design), prefs))}{" "}
          <TextLink to="/library/equipment">{copy.products}</TextLink>
        </p>
      }
    >
      <ul className="mt-8 grid gap-x-16 gap-y-16 md:grid-cols-2 xl:grid-cols-3">
        <PartItem check={checks.filter} device={FILTER_DEVICE[equipment.filterType]}>
          <div className={LINE}>
            <ChoicePhrase
              label={copy.change(copy.filterType, copy.filterTypes[equipment.filterType])}
              options={FILTERS}
              value={equipment.filterType}
              onChange={(filterType) => set({ filterType, filterId: null })}
            >
              {copy.filterTypes[equipment.filterType]}
            </ChoicePhrase>
          </div>
          {equipment.filterType !== "none" && (
            <NeedSlider
              need={[flow.low, flow.high]}
              label={copy.turnover}
              value={equipment.turnover}
              min={1}
              max={15}
              step={0.5}
              format={(n) => copy.turnoverValue(String(n), fmtVolume(n * tankLitres, prefs))}
              onChange={(turnover) => set({ turnover })}
            />
          )}
        </PartItem>
        <PartItem check={checks.heater} device="heater-guarded" inTank={equipment.heater}>
          <Switch
            label={copy.heaterOn}
            checked={equipment.heater}
            onChange={(heater) => set({ heater })}
          />
          <div className={LINE}>
            {sentence.room}{" "}
            <NumberPhrase
              label={copy.room}
              kind="temp"
              value={costs.roomTempC}
              min={0}
              max={40}
              onChange={(roomTempC) => update((d) => ({ costs: { ...costsOf(d), roomTempC } }))}
            >
              {fmtTemp(costs.roomTempC, prefs)}
            </NumberPhrase>
            .{" "}
            {equipment.heater && (
              <>
                {watts !== undefined && `${sentence.watts} `}
                <NumberPhrase
                  label={copy.heaterWatts}
                  unit="W"
                  optional
                  unset={watts === undefined}
                  value={watts ?? null}
                  min={5}
                  max={2000}
                  step={25}
                  onChange={(heaterWatts) => set({ heaterWatts })}
                  onClear={() => set({ heaterWatts: undefined })}
                >
                  {watts === undefined ? sentence.noWatts : copy.heat.watts(watts)}
                </NumberPhrase>
                .
              </>
            )}
          </div>
        </PartItem>
        <PartItem check={checks.light} device={LAMP_DEVICE[design.scene.lamp.style]}>
          <div className={LINE}>
            <ChoicePhrase
              label={copy.change(copy.lightLevel, copy.lightLevelsNow[equipment.lightLevel])}
              options={LIGHTS}
              value={equipment.lightLevel}
              onChange={(lightLevel) => set({ lightLevel })}
            >
              {copy.lightLevelsNow[equipment.lightLevel]}
            </ChoicePhrase>
          </div>
          <NeedSlider
            need={LIGHT_HOURS}
            label={copy.lightHours}
            value={equipment.lightHours}
            min={0}
            max={16}
            step={0.5}
            format={copy.hours}
            onChange={(lightHours) => set({ lightHours })}
          />
        </PartItem>
        <PartItem check={checks.co2} device="co2-diffuser" inTank={equipment.co2 === "injected"}>
          <div className={LINE}>
            <ChoicePhrase
              label={copy.change(copy.co2, copy.co2KindsNow[equipment.co2])}
              options={CO2}
              value={equipment.co2}
              onChange={(co2) => set({ co2 })}
            >
              {copy.co2KindsNow[equipment.co2]}
            </ChoicePhrase>
          </div>
        </PartItem>
        <PartItem check={checks.air} device="air-stone" inTank={equipment.airStone}>
          <Switch
            label={copy.airOn}
            checked={equipment.airStone}
            onChange={(airStone) => set({ airStone })}
          />
        </PartItem>
        <PartItem check={checks.lid} device="lid-glass" inTank={tank.lid}>
          <Switch
            label={copy.lidOn}
            checked={tank.lid}
            onChange={(lid) => update((d) => ({ tank: { ...d.tank, lid } }))}
          />
        </PartItem>
      </ul>
    </Section>
  );
}
