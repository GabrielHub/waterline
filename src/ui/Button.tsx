import clsx from "clsx";
import { LoaderCircle } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { Link } from "react-router";
import { Tooltip } from "./Tooltip";
import type { Placement } from "./floating";

export type ButtonVariant = "primary" | "secondary" | "quiet" | "danger";
export type ControlSize = "sm" | "md" | "lg";

const VARIANT: Record<ButtonVariant, string> = {
  primary: "bg-ink text-paper hover:bg-ink/86",
  secondary: "drop text-ink",
  quiet: "text-ink hover:bg-water",
  danger: "bg-cardinal text-paper hover:bg-cardinal/86",
};

/* Phones always get a 44 px target, whatever the size. */
const SIZE: Record<ControlSize, string> = {
  sm: "min-h-9 px-4 py-1.5 gap-1.5 text-sm max-md:min-h-11 pointer-coarse:min-h-11",
  md: "min-h-11 px-5 py-1.5 gap-2 text-base",
  lg: "min-h-13 px-7 py-2 gap-2.5 text-base",
};

const BASE =
  "inline-flex shrink-0 items-center justify-center rounded-full font-semibold disabled:pointer-events-none disabled:opacity-45 forced-colors:border";
/* It keeps its words on one line until it is wider than what holds it, as with large text on a phone. */
const WORDS = "max-w-full text-center text-balance [&>svg]:shrink-0";

interface Look {
  variant?: ButtonVariant;
  size?: ControlSize;
  icon?: LucideIcon;
}

export interface ButtonProps extends Look, ComponentProps<"button"> {
  /** Shows a spinner and blocks clicks while something is under way. */
  busy?: boolean;
}

export function Button({
  variant = "secondary",
  size = "md",
  icon: Icon,
  busy = false,
  className,
  children,
  disabled,
  type = "button",
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={clsx("give", BASE, WORDS, VARIANT[variant], SIZE[size], className)}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      {...rest}
    >
      {busy ? (
        <LoaderCircle className="size-4.5 animate-spin" aria-hidden />
      ) : (
        Icon && <Icon className="-ml-0.5 size-4.5" strokeWidth={2.25} aria-hidden />
      )}
      {children}
    </button>
  );
}

export interface ButtonLinkProps extends Look, ComponentProps<typeof Link> {}

/** A link that carries the weight of a button, for moving to another page. */
export function ButtonLink({
  variant = "secondary",
  size = "md",
  icon: Icon,
  className,
  children,
  ...rest
}: ButtonLinkProps) {
  return (
    <Link className={clsx("give", BASE, WORDS, VARIANT[variant], SIZE[size], className)} {...rest}>
      {Icon && <Icon className="-ml-0.5 size-4.5" strokeWidth={2.25} aria-hidden />}
      {children}
    </Link>
  );
}

export interface IconButtonProps extends Omit<ComponentProps<"button">, "aria-label" | "children"> {
  icon: LucideIcon;
  /** Read by screen readers and shown as a tooltip. */
  label: string;
  variant?: ButtonVariant;
  size?: ControlSize;
  /** Set for on/off buttons. */
  pressed?: boolean;
  tooltip?: Placement | false;
}

const ICON_SIZE: Record<ControlSize, string> = {
  sm: "size-9 max-md:size-11 pointer-coarse:size-11",
  md: "size-11",
  lg: "size-13",
};

export function IconButton({
  icon: Icon,
  label,
  variant = "quiet",
  size = "md",
  pressed,
  tooltip = "bottom",
  className,
  type = "button",
  ...rest
}: IconButtonProps) {
  const button = (
    <button
      type={type}
      aria-label={label}
      aria-pressed={pressed}
      className={clsx(
        "pinch",
        BASE,
        VARIANT[variant],
        ICON_SIZE[size],
        // Not by colour alone: the sign fills up as well.
        pressed && "bg-water [&>svg]:fill-current/30",
        className,
      )}
      {...rest}
    >
      <Icon className={size === "sm" ? "size-4.5" : "size-5"} strokeWidth={2} aria-hidden />
    </button>
  );
  return tooltip ? (
    <Tooltip text={label} placement={tooltip} naming>
      {button}
    </Tooltip>
  ) : (
    button
  );
}

export function TextLink({
  className,
  children,
  ...rest
}: ComponentProps<typeof Link> & { children: ReactNode }) {
  return (
    <Link
      className={clsx(
        "underline decoration-rim underline-offset-4 transition-colors hover:decoration-ink",
        className,
      )}
      {...rest}
    >
      {children}
    </Link>
  );
}
