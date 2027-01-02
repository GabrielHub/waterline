import { useId, useState } from "react";
import { diaryCopy } from "../../copy/diary";
import { planCopy } from "../../copy/plan";
import { newId } from "../../domain/defaults";
import { withNote } from "../../domain/diary";
import { useApp } from "../../domain/store";
import type { DiaryKind, DiaryNote } from "../../domain/types";
import { Button, Dialog, Field, Select, TextArea, TextInput, withUndo } from "../../ui";
import { dayOf, FIRST_DAY, fmtDay, fromDay } from "./shared/dates";
import { useTankGone } from "./shared/useTankGone";

const copy = diaryCopy.form;
const KINDS = (Object.keys(diaryCopy.kinds) as DiaryKind[]).map((value) => ({
  value,
  label: diaryCopy.kinds[value],
}));
/** Room for a long evening, and little enough that years of notes fit in the browser. */
const LIMIT = 1000;

interface NoteFormProps {
  id: string;
  /** The note to correct. Without one, a new note is written. */
  note?: DiaryNote;
  onDone: () => void;
}

function NoteForm({ id, note: old, onDone }: NoteFormProps) {
  const update = useApp((s) => s.update);
  const [today] = useState(() => dayOf(new Date().toISOString()));
  const [kind, setKind] = useState<DiaryKind>(old?.kind ?? "note");
  const [day, setDay] = useState(old ? dayOf(old.at) : today);
  const [text, setText] = useState(old?.text ?? "");
  const [tried, setTried] = useState(false);
  // The hour of a note stays as it was while its day does.
  const at = old && day === dayOf(old.at) ? old.at : fromDay(day);
  const gone = useTankGone(onDone);
  const written = text.trim();

  return (
    <form
      id={id}
      noValidate
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (gone) return;
        if (!at || !written) {
          // The fields say what is wrong with them only after this.
          const form = event.currentTarget;
          requestAnimationFrame(() =>
            form.querySelector<HTMLElement>("[aria-invalid=true]")?.focus(),
          );
          return;
        }
        const note: DiaryNote = { id: old?.id ?? newId(), at, kind, text: written };
        withUndo(() => update((design) => withNote(design, note)), {
          text: old ? diaryCopy.saved : diaryCopy.added(fmtDay(at)),
          tone: "fern",
          saved: true,
        });
        onDone();
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={copy.kind}>
          {(control) => (
            <Select {...control} data-autofocus value={kind} options={KINDS} onChange={setKind} />
          )}
        </Field>
        <Field label={copy.date} error={tried && !at ? planCopy.water.form.future : undefined}>
          {(control) => (
            <TextInput
              {...control}
              type="date"
              min={FIRST_DAY}
              max={today}
              value={day}
              onChange={(event) => setDay(event.target.value)}
            />
          )}
        </Field>
      </div>
      <Field label={copy.text} error={tried && !written ? copy.missing : undefined}>
        {(control) => (
          <TextArea
            {...control}
            value={text}
            maxLength={LIMIT}
            placeholder={copy.placeholder}
            onChange={(event) => setText(event.target.value)}
          />
        )}
      </Field>
    </form>
  );
}

interface DiaryDialogProps {
  open: boolean;
  /** Opens with this note filled in, and saves over it. */
  note?: DiaryNote;
  onClose: () => void;
}

export function DiaryDialog({ open, note, onClose }: DiaryDialogProps) {
  const form = useId();
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={note ? copy.edit : copy.title}
      size="md"
      actions={
        <>
          <Button variant="primary" type="submit" form={form}>
            {copy.save}
          </Button>
          <Button onClick={onClose}>{copy.cancel}</Button>
        </>
      }
    >
      {open && <NoteForm id={form} note={note} onDone={onClose} />}
    </Dialog>
  );
}
