import { CalendarDays, Check, CircleCheck } from "lucide-react";
import { useState } from "react";
import { planCopy } from "../../../copy/plan";
import type { Task } from "../../../domain/schedule";
import { useApp } from "../../../domain/store";
import { Button, Field, IconButton, MenuItem, Popover, TextInput } from "../../../ui";
import { applyWithUndo } from "../../stock/shared/undo";
import { dayBefore, dayOf, FIRST_DAY, fmtDay, fromDay } from "./dates";

const copy = planCopy.jobs;

/** The day a job was done, as the date field gives it. What is due next counts from there. */
function DayField({ onDay }: { onDay: (at: string) => void }) {
  const [day, setDay] = useState("");
  const [tried, setTried] = useState(false);
  const at = fromDay(day);
  return (
    <form
      className="px-3.5 pt-2 pb-3.5"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (at) onDay(at);
      }}
    >
      <Field label={copy.pickDay} error={tried && !at ? planCopy.water.form.future : undefined}>
        {(control) => (
          <TextInput
            {...control}
            type="date"
            min={FIRST_DAY}
            max={dayOf(new Date().toISOString())}
            value={day}
            onChange={(event) => {
              setDay(event.target.value);
              setTried(false);
            }}
          />
        )}
      </Field>
      <Button type="submit" size="sm" icon={Check} className="mt-3">
        {copy.markDone}
      </Button>
    </form>
  );
}

interface DoneButtonsProps {
  task: Task;
  /** The row may be gone after that, and the keyboard goes on from somewhere else. */
  onDone?: () => void;
}

/** Records a job as done today, yesterday or on another day. */
export function DoneButtons({ task, onDone }: DoneButtonsProps) {
  const mark = (at: string, text: string): void => {
    const { tasksDone } = useApp.getState().active();
    applyWithUndo({ tasksDone: { ...tasksDone, [task.id]: at } }, text);
    onDone?.();
  };
  return (
    <div className="flex shrink-0 items-center gap-x-1">
      <Button
        size="sm"
        aria-label={copy.markDoneLabel(task.title)}
        onClick={() => mark(new Date().toISOString(), copy.done)}
      >
        <Check className="-ml-0.5 size-4.5 max-sm:hidden" strokeWidth={2.25} aria-hidden />
        {copy.markDone}
      </Button>
      {/* What a test asks for today cannot have been done before it. */}
      {!task.basedOn && (
        <Popover
          label={copy.otherDay}
          className="w-64 p-1.5"
          trigger={(props) => (
            <IconButton
              icon={CalendarDays}
              size="sm"
              label={copy.otherDayLabel(task.title)}
              tooltip={false}
              title={copy.otherDay}
              {...props}
            />
          )}
        >
          {(close) => {
            const on = (at: string) => {
              close();
              mark(at, copy.doneOn(fmtDay(at)));
            };
            return (
              <>
                <ul>
                  <MenuItem icon={CircleCheck} onClick={() => on(dayBefore())}>
                    {copy.yesterday}
                  </MenuItem>
                </ul>
                <DayField onDay={on} />
              </>
            );
          }}
        </Popover>
      )}
    </div>
  );
}
