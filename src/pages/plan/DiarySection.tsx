import {
  Check,
  Fish,
  HeartOff,
  Leaf,
  NotebookPen,
  Pencil,
  Pill,
  Plus,
  TestTubeDiagonal,
  Trash2,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { diaryCopy as copy } from "../../copy/diary";
import { dayNumber, dayStart } from "../../domain/days";
import { byMonth, timeline, withoutNote } from "../../domain/diary";
import type { DiaryEntry, DiaryMonth } from "../../domain/diary";
import { sentence } from "../../domain/names";
import type { DiaryKind, DiaryNote, Preferences, TankDesign } from "../../domain/types";
import { Button, Disclosure, IconButton } from "../../ui";
import { applyWithUndo } from "../stock/shared/undo";
import { DiaryDialog } from "./DiaryDialog";
import { jobDone, splitMonths } from "./logic/diary";
import { testText } from "./logic/water";
import { fmtDay, fmtMonth } from "./shared/dates";
import { Section } from "./shared/Section";

const ICONS: Record<DiaryKind, LucideIcon> = {
  note: NotebookPen,
  death: HeartOff,
  arrival: Fish,
  treatment: Pill,
  algae: Leaf,
};

/** What an entry is called, and what there is to read about it. */
function wordsOf(
  entry: DiaryEntry,
  prefs: Preferences,
): { icon: LucideIcon; title: string; lines: string[] } {
  switch (entry.type) {
    case "note":
      return {
        icon: ICONS[entry.note.kind],
        title: copy.kinds[entry.note.kind],
        lines: [entry.note.text],
      };
    case "test":
      return {
        icon: TestTubeDiagonal,
        title: copy.test,
        lines: [sentence(testText(entry.test, prefs)), entry.test.note ?? ""].filter(Boolean),
      };
    case "job":
      return { icon: Check, title: jobDone(entry.job), lines: [] };
  }
}

interface EntryActions {
  onEdit: (note: DiaryNote) => void;
  onRemove: (note: DiaryNote, row: HTMLElement | null) => void;
}

function EntryRow({
  entry,
  prefs,
  onEdit,
  onRemove,
}: EntryActions & { entry: DiaryEntry; prefs: Preferences }) {
  const row = useRef<HTMLLIElement>(null);
  const { icon: Icon, title, lines } = wordsOf(entry, prefs);
  const at = dayStart(dayNumber(entry.at));
  const day = fmtDay(at.toISOString());
  return (
    <li
      ref={row}
      tabIndex={-1}
      data-entry
      className="grid grid-cols-[1.25rem_minmax(0,1fr)_auto] items-start gap-x-4 outline-offset-8"
    >
      <Icon className="mt-1 size-5 text-silt" strokeWidth={2} aria-hidden />
      <div className="min-w-0">
        <h4 className="text-lg">{title}</h4>
        {/* The year stands over the month. */}
        <p className="text-silt">{fmtDay(at.toISOString(), at)}</p>
      </div>
      {lines.length > 0 && (
        // On phones the words go on under the buttons.
        <div className="col-[2/3] row-start-2 mt-1 space-y-1 max-sm:col-[2/4]">
          {lines.map((line) => (
            <p key={line} className="max-w-[62ch] wrap-anywhere whitespace-pre-line">
              {line}
            </p>
          ))}
        </div>
      )}
      {entry.type === "note" && (
        <div className="col-start-3 row-start-1 flex shrink-0">
          <IconButton
            icon={Pencil}
            size="sm"
            label={copy.edit(title, day)}
            onClick={() => onEdit(entry.note)}
          />
          <IconButton
            icon={Trash2}
            size="sm"
            label={copy.remove(title, day)}
            onClick={() => onRemove(entry.note, row.current)}
          />
        </div>
      )}
    </li>
  );
}

function Months({
  months,
  prefs,
  ...actions
}: EntryActions & { months: readonly DiaryMonth[]; prefs: Preferences }) {
  return (
    <div className="space-y-12">
      {months.map(({ month, entries }) => (
        <section
          key={month}
          className="grid gap-x-16 gap-y-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,4fr)]"
        >
          <h3 className="text-xl">{fmtMonth(month)}</h3>
          <ul className="max-w-3xl space-y-6 lg:pt-0.5">
            {entries.map((entry) => (
              <EntryRow key={entry.id} entry={entry} prefs={prefs} {...actions} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** What happened to the tank: the owner's notes between the water tests and the jobs that were done. */
export function DiarySection({ design, prefs }: { design: TankDesign; prefs: Preferences }) {
  const { tests, tasksDone, diary } = design;
  const { recent, older } = useMemo(
    () => splitMonths(byMonth(timeline({ tests, tasksDone, diary }))),
    [tests, tasksDone, diary],
  );
  const [open, setOpen] = useState(false);
  // It stays filled in while the dialog closes.
  const [edited, setEdited] = useState<DiaryNote>();
  const list = useRef<HTMLDivElement>(null);
  const add = useRef<HTMLButtonElement>(null);
  const empty = recent.length === 0;

  const show = (note?: DiaryNote): void => {
    setEdited(note);
    setOpen(true);
  };
  /** The row that was pressed is gone, and the keyboard goes on from the one that takes its place. */
  const remove = (note: DiaryNote, row: HTMLElement | null): void => {
    const rows = () => [...(list.current?.querySelectorAll<HTMLElement>("[data-entry]") ?? [])];
    const at = row ? rows().indexOf(row) : 0;
    applyWithUndo(withoutNote(design, note.id), copy.removed);
    requestAnimationFrame(() => {
      const left = rows();
      (left[Math.min(at, left.length - 1)] ?? add.current)?.focus({ preventScroll: true });
    });
  };
  const actions: EntryActions = { onEdit: show, onRemove: remove };

  return (
    <Section
      id="diary"
      headline={empty ? copy.empty : copy.headline}
      detail={
        <>
          <p>{empty ? copy.emptyDetail : copy.detail}</p>
          <p className="text-silt">{copy.private}</p>
        </>
      }
      aside={
        <Button ref={add} icon={Plus} onClick={() => show()}>
          {copy.add}
        </Button>
      }
    >
      {!empty && (
        <div ref={list} className="mt-12 space-y-12">
          <Months months={recent} prefs={prefs} {...actions} />
          {older.length > 0 && (
            <Disclosure
              look="heading"
              lazy
              summary={copy.older(older.reduce((n, { entries }) => n + entries.length, 0))}
            >
              <div className="pt-6">
                <Months months={older} prefs={prefs} {...actions} />
              </div>
            </Disclosure>
          )}
        </div>
      )}
      <DiaryDialog open={open} note={edited} onClose={() => setOpen(false)} />
    </Section>
  );
}
