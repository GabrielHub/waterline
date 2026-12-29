import clsx from "clsx";
import { NavLink } from "react-router";
import { common } from "../../copy/common";
import { Marker } from "../Marker";
import { PLACES } from "./places";

/**
 * The six places on phones, within reach of a thumb. Always deep: the bottom of the window is under water. Its ground
 * begins as softly as that of the header ends. The tank page does that itself, under the panes that float there.
 */
export function BottomBar({ hidden, floating }: { hidden: boolean; floating: boolean }) {
  return (
    <nav
      aria-label={common.nav.label}
      inert={hidden}
      className={clsx(
        "deep @container fixed inset-x-0 bottom-0 z-40 bg-transparent bg-none pb-[env(safe-area-inset-bottom)] transition-transform duration-500 ease-settle md:hidden print:hidden",
        hidden && "translate-y-[calc(100%+1rem)]",
      )}
    >
      <div
        aria-hidden
        className={clsx(
          "absolute inset-0 bg-paper",
          !floating && "-top-6 mask-[linear-gradient(transparent,#000_1.5rem)]",
        )}
      />
      <ul className="relative grid grid-cols-6 px-1">
        <Marker active="[aria-current=page] > span" shape="over" />
        {PLACES.map(({ to, label, icon: Icon }) => (
          <li key={to}>
            <NavLink
              to={to}
              end={to === "/"}
              className={({ isActive }) =>
                clsx(
                  "group relative h-16 max-[20rem]:h-13 low:h-11 text-xs font-medium outline-offset-[-3px] flex justify-center",
                  isActive ? "text-ink" : "text-silt",
                )
              }
            >
              <span className="flex w-11 flex-col items-center justify-center gap-1">
                <Icon
                  className="size-5.5 transition-[scale] duration-400 ease-press group-active:scale-75 group-active:duration-75"
                  strokeWidth={1.75}
                  aria-hidden
                />
                <span className="@max-[20rem]:sr-only low:sr-only">{label}</span>
              </span>
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
