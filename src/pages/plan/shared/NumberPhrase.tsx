import type { ComponentProps, ReactNode } from "react";
import { NumberField, Phrase } from "../../../ui";

interface NumberPhraseProps extends ComponentProps<typeof NumberField> {
  /** The words in the sentence. */
  children: string;
  /** The words are not a value yet, but ask for one. */
  unset?: boolean;
  /** Goes over the field, for example a slider for the same value. */
  above?: ReactNode;
}

/** A figure in a sentence that opens a field to change it. */
export function NumberPhrase({ children, unset, above, ...field }: NumberPhraseProps) {
  return (
    <Phrase
      label={unset ? children : `${field.label}, ${children}`}
      quiet={unset}
      className="w-72 p-5"
      panel={() => (
        <div className="space-y-4">
          {above}
          <NumberField {...field} />
        </div>
      )}
    >
      {/* A figure stays with its unit. */}
      {unset ? children : children.replaceAll(" ", "\u00a0")}
    </Phrase>
  );
}
