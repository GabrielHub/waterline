import clsx from "clsx";
import type { ReactNode } from "react";
import { Panel } from "./Panel";

interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  /** Buttons, main action first. They stay in view, right aligned on wide screens. */
  actions?: ReactNode;
  size?: "sm" | "md" | "lg";
}

const WIDTH = { sm: "md:max-w-105", md: "md:max-w-140", lg: "md:max-w-200" };

/** It opens out of the button that was pressed, if there is one to see. */
function growFrom(el: HTMLElement, pressed: DOMRect | undefined) {
  const seen = pressed && pressed.width > 0 && pressed.width < window.innerWidth / 2;
  const x = seen ? pressed.left + pressed.width / 2 - el.offsetLeft : el.offsetWidth / 2;
  const y = seen ? pressed.top + pressed.height / 2 - el.offsetTop : el.offsetHeight / 2;
  el.style.transformOrigin = `${x}px ${y}px`;
}

/** A question or short task that has to be finished or dismissed first. On phones it is a sheet from the bottom. */
export function Dialog({ open, onClose, title, children, actions, size = "sm" }: DialogProps) {
  return (
    <Panel
      open={open}
      onClose={onClose}
      title={title}
      place="middle"
      onOpened={growFrom}
      footer={
        actions && (
          <div className="flex flex-wrap gap-2.5 max-md:*:first:grow md:flex-row-reverse">
            {actions}
          </div>
        )
      }
      className={clsx(
        "wl-dialog max-md:max-h-[calc(100dvh-2.5rem)]",
        "md:inset-0 md:m-auto md:h-fit md:max-h-[calc(100dvh-2rem)] md:w-[calc(100vw-2rem)]",
        WIDTH[size],
      )}
    >
      {children}
    </Panel>
  );
}
