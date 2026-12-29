import { setupCopy } from "../../../copy/setup";
import { equipmentFor } from "../../../domain/budget";
import { grossLitres } from "../../../domain/geometry";
import { fmtMoney } from "../../../domain/units";
import { DeviceFigure, disturb, Switch } from "../../../ui";
import { MARKS } from "../form";
import type { FilterChoice, Flow } from "../form";
import { Lines, Words } from "../parts/Options";
import type { StepProps } from "../parts/step";

const copy = setupCopy.filter;
const NEW: readonly FilterChoice[] = ["any", "sponge", "hob", "internal", "canister"];
const EXISTING: readonly FilterChoice[] = [
  "hob",
  "canister",
  "internal",
  "sponge",
  "matten",
  "sump",
  "none",
];
const FLOWS: readonly Flow[] = ["any", "gentle", "medium", "strong"];
/** Records of each filter type in the equipment list. */
const PRICED: Partial<Record<FilterChoice, RegExp>> = {
  sponge: /^sponge/,
  hob: /hang-on/,
  internal: /^internal/,
  canister: /^canister(?!.*heated)/,
};
const PICTURE: Partial<Record<FilterChoice, string>> = {
  sponge: "sponge-filter",
  hob: "hob-filter",
  internal: "internal-filter",
  canister: "canister",
  matten: "matten-filter",
  sump: "sump",
};
/** How hard each current pushes the water of the page, so that it can be seen before it is chosen. */
const PUSH: Record<Flow, number> = { any: 0, gentle: 34, medium: 90, strong: 190 };

function stir(flow: Flow): void {
  const width = document.documentElement.clientWidth;
  for (let i = 0; i < 5; i++)
    window.setTimeout(() => disturb(width * (0.12 + i * 0.2), PUSH[flow], 44), i * 70);
}

export function Filter({ form, patch, design, kb }: StepProps) {
  const existing = form.start === "existing";
  const { filter, flow } = MARKS.filter(form);
  const litres = grossLitres(design.tank);
  const price = (type: FilterChoice): string | undefined => {
    const match = existing ? undefined : PRICED[type];
    const record = match && kb && equipmentFor(kb, "filter", litres, match);
    if (!record) return undefined;
    const [low, high] = record.priceUsd;
    return setupCopy.budget.range(fmtMoney(low), fmtMoney(high));
  };
  return (
    <>
      <Lines
        legend={copy.legend}
        value={filter}
        onChange={(value) => patch({ filter: value })}
        options={(existing ? EXISTING : NEW).map((value) => {
          const picture = PICTURE[value];
          return {
            value,
            title: copy.options[value],
            note: price(value),
            hint: copy.hints[value],
            figure: picture && <DeviceFigure id={picture} className="max-h-20 w-auto max-w-24" />,
          };
        })}
      />
      <Words
        legend={copy.flow}
        value={flow}
        onChange={(value) => {
          stir(value);
          patch({ flow: value });
        }}
        options={(existing ? FLOWS.slice(1) : FLOWS).map((value) => ({
          value,
          title: copy.flows[value],
        }))}
        hint={copy.flowHint[flow]}
      />
      {existing && (
        <Switch
          className="max-w-sm"
          label={copy.air}
          checked={form.airStone}
          onChange={(airStone) => patch({ airStone })}
        />
      )}
    </>
  );
}
