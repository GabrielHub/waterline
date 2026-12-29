import { Copy } from "lucide-react";
import { useMemo, useState } from "react";
import { shareCopy as copy } from "../../copy/share";
import { codeFrom, decodeDesign, encodeDesign } from "../../domain/share";
import { useApp, useDesign, usePrefs } from "../../domain/store";
import { tankSizeName } from "../../domain/tankSize";
import { Button } from "../Button";
import { Dialog } from "../Dialog";
import { Field, TextInput } from "../Field";
import { toast } from "../toast";

async function copyText(text: string, done: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    toast({ text: done, tone: "fern" });
  } catch {
    toast({ text: copy.copyFailed, tone: "amber" });
  }
}

function CopyField({
  label,
  hint,
  text,
  button,
  done,
}: {
  label: string;
  hint?: string;
  text: string;
  button: string;
  done: string;
}) {
  return (
    <Field label={label} hint={hint}>
      {(control) => (
        <span className="flex gap-2">
          <TextInput
            {...control}
            readOnly
            value={text}
            onFocus={(event) => event.target.select()}
            className="flex-1 text-silt"
          />
          <Button icon={Copy} onClick={() => void copyText(text, done)}>
            {button}
          </Button>
        </span>
      )}
    </Field>
  );
}

function OpenShared({ onOpened }: { onOpened: () => void }) {
  const prefs = usePrefs();
  const add = useApp((s) => s.add);
  const [text, setText] = useState("");
  const [tried, setTried] = useState(false);
  const design = useMemo(() => (text.trim() ? decodeDesign(codeFrom(text)) : null), [text]);
  const error = !text.trim() ? copy.importEmpty : design ? undefined : copy.importBad;
  const animals = design?.livestock.reduce((sum, l) => sum + l.count, 0) ?? 0;
  return (
    <form
      className="mt-6 border-t border-edge pt-6"
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (!design) return;
        toast({ text: copy.imported(add(design)), tone: "fern" });
        onOpened();
      }}
    >
      <h3 className="mb-3 text-base">{copy.importTitle}</h3>
      <Field
        label={copy.importLabel}
        hint={
          design
            ? copy.found(design.name, tankSizeName(design.tank, prefs), animals)
            : copy.importHint
        }
        error={tried ? error : undefined}
      >
        {(control) => (
          <span className="flex gap-2">
            <TextInput
              {...control}
              value={text}
              autoComplete="off"
              spellCheck={false}
              placeholder={copy.importPlaceholder}
              onChange={(event) => {
                setText(event.target.value);
                setTried(false);
              }}
              className="flex-1"
            />
            <Button type="submit">{copy.importButton}</Button>
          </span>
        )}
      </Field>
    </form>
  );
}

/** Hands out a link and a code for this tank, and opens one that somebody else made. */
export default function ShareDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const design = useDesign();
  const code = useMemo(() => (open ? encodeDesign(design) : ""), [open, design]);
  return (
    <Dialog open={open} onClose={onClose} title={copy.title} size="md">
      <p className="max-w-[60ch] text-sm text-silt">{copy.intro}</p>
      <div className="mt-5 space-y-5">
        <CopyField
          label={copy.link}
          text={`${window.location.origin}/s/${code}`}
          button={copy.copyLink}
          done={copy.linkCopied}
        />
        <CopyField
          label={copy.code}
          hint={copy.codeHint}
          text={code}
          button={copy.copyCode}
          done={copy.codeCopied}
        />
      </div>
      <OpenShared onOpened={onClose} />
    </Dialog>
  );
}
