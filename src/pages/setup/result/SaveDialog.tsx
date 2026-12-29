import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { setupCopy } from "../../../copy/setup";
import { TANK_NAME_LIMIT } from "../../../domain/names";
import { useApp } from "../../../domain/store";
import type { TankDesign } from "../../../domain/types";
import { Button, Dialog, Field, TextInput, toast } from "../../../ui";
import { useDraft } from "../draft";

const copy = setupCopy.save;

/** Stores the tank, makes it the current one and returns the name it got. */
function store(design: TankDesign): string {
  const { hasOwnTank, designs, add, remove } = useApp.getState();
  const name = add({ ...design, updatedAt: new Date().toISOString() });
  // The sample has done its job. One the user has changed is theirs, and stays.
  if (!hasOwnTank) for (const id of Object.keys(designs)) remove(id);
  return name;
}

function SaveForm({ design, to }: { design: TankDesign; to: string }) {
  const navigate = useNavigate();
  const reset = useDraft((s) => s.reset);
  const [name, setName] = useState<string>(copy.names[design.goals.room]);
  const [missing, setMissing] = useState(false);
  const [leaving, setLeaving] = useState(false);

  // The answers are cleared on the way out. Clearing them sooner sends this page back to its first question
  // while the next page is still loading.
  useEffect(() => (leaving ? reset : undefined), [leaving, reset]);

  return (
    <form
      className="flex items-end gap-3 max-sm:flex-col max-sm:items-stretch"
      onSubmit={(event) => {
        event.preventDefault();
        const trimmed = name.trim();
        setMissing(!trimmed);
        if (!trimmed || leaving) return;
        setLeaving(true);
        const kept = store({ ...design, name: trimmed });
        void navigate(to);
        toast({ text: copy.saved(kept), tone: "fern", saved: true });
      }}
    >
      <Field
        label={copy.name}
        error={missing ? copy.nameMissing : undefined}
        className="min-w-0 flex-1"
      >
        {(control) => (
          <TextInput
            {...control}
            data-autofocus
            value={name}
            maxLength={TANK_NAME_LIMIT}
            autoComplete="off"
            onChange={(event) => {
              setName(event.target.value);
              setMissing(false);
            }}
          />
        )}
      </Field>
      <Button type="submit" size="lg" variant="primary" busy={leaving}>
        {copy.save}
      </Button>
    </form>
  );
}

interface SaveDialogProps {
  /** The tank to save, or null while nobody has asked for that. */
  design: TankDesign | null;
  /** The page that opens with it. The Tank page without one. */
  to?: string;
  onClose: () => void;
}

/** The last step of both ways through: name the tank and use it. */
export function SaveDialog({ design, to = "/", onClose }: SaveDialogProps) {
  // It stays filled in while the dialog closes.
  const [last, setLast] = useState(design);
  if (design && design !== last) setLast(design);
  return (
    <Dialog open={design !== null} onClose={onClose} title={copy.title} size="md">
      {last && <SaveForm key={last.id} design={last} to={to} />}
    </Dialog>
  );
}
