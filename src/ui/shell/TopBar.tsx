import clsx from "clsx";
import { useRef } from "react";
import { Link, NavLink, useLocation } from "react-router";
import { common } from "../../copy/common";
import { useApp } from "../../domain/store";
import { ButtonLink } from "../Button";
import { Marker } from "../Marker";
import { useUi } from "../settings";
import { PLACES } from "./places";
import { SettingsPopover } from "./SettingsPopover";
import { useGround, useStrataWatch, useTone } from "./strata";
import { TankSwitcher } from "./TankSwitcher";

interface TopBarProps {
  /** On the tank page the bar becomes two drops that float over the 3D view. */
  floating: boolean;
  hidden: boolean;
  /** A page is on its way. */
  busy: boolean;
}

function Places({ floating }: { floating: boolean }) {
  return (
    <nav aria-label={common.nav.label} className="max-md:hidden">
      <ul className="relative flex">
        <Marker active="[aria-current=page] > span" />
        {PLACES.map(({ to, label }) => (
          <li key={to}>
            <NavLink
              to={to}
              end={to === "/"}
              className={({ isActive }) =>
                clsx(
                  "relative flex items-center px-2.5 font-medium transition-colors duration-200 lg:px-4",
                  floating ? "h-12 low:h-11" : "h-(--bar)",
                  isActive ? "text-ink" : "text-silt hover:text-ink",
                )
              }
            >
              <span className={floating ? "py-1.5" : "py-2.5"}>{label}</span>
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/**
 * One bar for all pages. It has no ground of its own: it shows the layer it lies on and takes the colours of it. That
 * ground is a thing apart, under the bar of the page, which it reaches down to.
 */
export function TopBar({ floating, hidden, busy }: TopBarProps) {
  const hasOwnTank = useApp((s) => s.hasOwnTank);
  const { pathname } = useLocation();
  const inviting = useUi((s) => s.inviting);
  const invites = !hasOwnTank && !inviting && !pathname.startsWith("/setup");
  const bar = useRef<HTMLElement>(null);
  useStrataWatch(bar, floating);
  const tone = useTone();
  const ground = useGround();
  const drop = floating && "pane pointer-events-auto rounded-full shadow-float";
  // Large text on a phone. The settings stay in reach whatever else has to go.
  const roomForInvitation = floating ? "@max-[19rem]:hidden" : "@max-[17rem]:hidden";
  return (
    <>
      {!floating && (
        <div
          data-header-ground
          aria-hidden
          className="wl-bar-ground print:hidden"
          style={{ backgroundColor: ground }}
        />
      )}
      <header
        ref={bar}
        inert={hidden}
        className={clsx(
          "@container inset-x-0 top-0 z-40 transition-transform duration-500 ease-settle",
          floating
            ? "pointer-events-none fixed px-[calc(var(--gutter)-1.25rem)] py-4 max-[17rem]:p-1! max-md:p-2 low:py-2"
            : [tone, "fixed bg-transparent bg-none low:max-md:absolute"],
          hidden && "-translate-y-24",
        )}
      >
        <div
          className={clsx(
            "relative flex items-center justify-between gap-2",
            !floating && "gutter h-(--bar)",
          )}
        >
          <div
            className={clsx(
              "flex items-center",
              drop,
              // The name stands where it does on the other pages.
              floating && "h-12 px-5 @max-[17rem]:px-2.5 max-md:px-3 md:pr-2 low:h-11",
              // Then the menu of the tank says where you are, and the places lead to the tank.
              hasOwnTank && "@max-[17rem]:sr-only",
            )}
          >
            <Link
              to="/"
              className={clsx(
                "title rounded-full text-[1.4375rem] leading-none font-bold tracking-[-0.02em] @max-[17rem]:text-lg",
                floating ? "md:mr-3" : "md:mr-5",
              )}
            >
              {common.brand}
            </Link>
            <Places floating={floating} />
          </div>
          <div
            className={clsx(
              "flex min-w-0 items-center gap-1",
              drop,
              // On small screens the last picture stands on the margin, which leaves the name more room.
              floating ? "h-12 px-1.5 low:h-11" : "max-lg:-mr-3",
            )}
          >
            {invites && (
              <ButtonLink
                to="/setup"
                variant="primary"
                size="sm"
                aria-label={common.shell.setUp}
                className={clsx("lg:mr-1", roomForInvitation)}
              >
                <span className="@max-[26rem]:hidden">{common.shell.setUp}</span>
                <span className="@min-[26rem]:hidden">{common.shell.setUpShort}</span>
              </ButtonLink>
            )}
            {/* With only the sample there is nothing to switch to, so on narrow screens the invitation takes its place. */}
            <div className={clsx("min-w-0", (invites || inviting) && "max-lg:hidden")}>
              <TankSwitcher />
            </div>
            <SettingsPopover />
          </div>
        </div>
        {busy && (
          <div className="absolute inset-x-0 top-0 h-0.75 overflow-hidden" aria-hidden>
            <div className="wl-pending h-full w-2/5 rounded-full bg-float" />
          </div>
        )}
      </header>
      <div id="page-bars" className="contents" />
    </>
  );
}
