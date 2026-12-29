import { X } from "lucide-react";
import { focusTitle, IconButton } from "../../../ui";

interface RemoveButtonProps {
  label: string;
  onRemove: () => void;
  className?: string;
}

/**
 * Takes a row out of its list. Focus moves to the row beside it, or to the question when the list is empty.
 * Otherwise it is lost with the row, and the keyboard starts again at the top of the page.
 */
export function RemoveButton({ label, onRemove, className }: RemoveButtonProps) {
  return (
    <IconButton
      icon={X}
      size="sm"
      tooltip={false}
      label={label}
      className={className}
      data-remove
      onClick={({ currentTarget }) => {
        const row = currentTarget.closest("li");
        const beside = row?.nextElementSibling ?? row?.previousElementSibling;
        const next = beside?.querySelector<HTMLElement>("[data-remove]");
        if (next) next.focus({ preventScroll: true });
        else focusTitle();
        onRemove();
      }}
    />
  );
}
