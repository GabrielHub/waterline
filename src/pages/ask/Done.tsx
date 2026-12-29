import { Check } from "lucide-react";
import type { Ref } from "react";
import { ask as copy } from "../../copy/ask";

interface DoneProps {
  text: string;
  onUndo: () => void;
  undoRef?: Ref<HTMLButtonElement>;
}

/** What was just done and the way back. It takes the place of the button that did it. */
export function Done({ text, onUndo, undoRef }: DoneProps) {
  return (
    <div className="flex min-h-11 items-center gap-2 pr-3">
      <Check className="size-5 shrink-0 text-fern" aria-hidden />
      <span role="status">{text}</span>
      <button
        type="button"
        ref={undoRef}
        className="give rounded-full px-3 py-2 font-semibold underline underline-offset-4 hover:bg-water max-md:min-h-11 pointer-coarse:min-h-11"
        onClick={onUndo}
      >
        {copy.done.undo}
      </button>
    </div>
  );
}
