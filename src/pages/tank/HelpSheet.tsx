import { Fragment } from "react";
import type { ReactNode } from "react";
import { tank as copy } from "../../copy/tank";
import { Dialog } from "../../ui";
import { useTank } from "./store";

const { groups, keys, names, or, title, note } = copy.help;

/** Each row lists alternatives, and each alternative the keys pressed together. */
type Row = readonly [label: string, ...alternatives: (readonly string[])[]];

const GROUPS: readonly { title: string; rows: readonly Row[] }[] = [
  {
    title: groups.tools,
    rows: [
      [keys.feed, ["F"]],
      [keys.touch, ["T"]],
      [keys.ink, ["I"]],
      [keys.use, [names.enter]],
      [keys.decorate, ["D"]],
      [keys.ask, ["/"]],
      [keys.photo, ["P"]],
      [keys.lamp, ["L"]],
      [keys.sound, ["M"]],
      [keys.leave, [names.esc]],
      [keys.help, ["?"]],
    ],
  },
  {
    title: groups.view,
    rows: [
      [keys.look, [names.arrows]],
      [keys.zoom, ["-", "+"]],
      [keys.orbit, ["1"]],
      [keys.dive, ["2"]],
      [keys.follow, ["3"]],
      [keys.drift, ["4"]],
      [keys.hide, ["H"]],
    ],
  },
  {
    title: groups.dive,
    rows: [
      [keys.swim, ["W", "A", "S", "D"], [names.arrows]],
      [keys.swimUpDown, ["E", "Q"]],
      [keys.fast, [names.shift]],
    ],
  },
  {
    title: groups.decorate,
    rows: [
      [keys.place, [names.enter]],
      [keys.move, [names.arrows]],
      [keys.turn, ["[", "]"]],
      [keys.size, ["-", "+"]],
      [keys.height, [names.pageDown, names.pageUp]],
      [keys.tilt, [names.comma, names.period]],
      [keys.tiltForward, ["<", ">"]],
      [keys.copy, [names.ctrl, "D"]],
      [keys.remove, [names.del]],
      [keys.undo, [names.ctrl, "Z"]],
      [keys.redo, [names.ctrl, names.shift, "Z"], [names.ctrl, "Y"]],
    ],
  },
];

const Key = ({ children }: { children: ReactNode }) => (
  <kbd className="inline-flex h-7 min-w-7 items-center justify-center rounded-full bg-water px-2.5 font-sans text-sm font-semibold">
    {children}
  </kbd>
);

export function HelpSheet() {
  const open = useTank((s) => s.panel === "help");
  return (
    <Dialog open={open} onClose={() => useTank.setState({ panel: "none" })} title={title} size="lg">
      <div className="gap-x-10 md:columns-2">
        {GROUPS.map((group) => (
          <section key={group.title} className="mb-7 break-inside-avoid">
            <h3 className="text-lg">{group.title}</h3>
            <dl className="mt-2">
              {group.rows.map(([label, ...alternatives]) => (
                <div key={label} className="flex items-center justify-between gap-4 py-1">
                  <dt>{label}</dt>
                  <dd className="flex shrink-0 items-center gap-1">
                    {alternatives.map((combination, n) => (
                      <Fragment key={combination.join()}>
                        {n > 0 && <span className="px-0.5 text-sm text-silt">{or}</span>}
                        {combination.map((key) => (
                          <Key key={key}>{key}</Key>
                        ))}
                      </Fragment>
                    ))}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
      <p className="text-silt">{note}</p>
    </Dialog>
  );
}
