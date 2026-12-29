import { useId } from "react";
import type { ReactNode } from "react";
import type { SceneSpec, TankSpec } from "../../../domain/types";
import type { AssetEntry } from "../../../ui/figures/assetIndex";
import { materialPicture } from "./materials";
import { Choice, ShelfGroup } from "./Shelf";
import { shelfHeight } from "./shelfHeight";

interface SlabProps {
  /** Fills the slab, or stands in for the picture until it is there. */
  background: string;
  picture?: string;
  aspect?: number;
}

/** A cut piece of a material, as a showroom has them. */
export function Slab({ background, picture, aspect = 0.8 }: SlabProps) {
  return (
    <span
      className="relative block overflow-hidden"
      style={{ ...shelfHeight(0.84, aspect), background }}
    >
      {picture && (
        <img
          src={picture}
          alt=""
          loading="lazy"
          draggable={false}
          // The average colour behind the picture stands in for it.
          onError={(event) => {
            event.currentTarget.hidden = true;
          }}
          className="size-full object-cover"
        />
      )}
      {/* Its edge at the side, and the light from above. */}
      <span className="absolute inset-0 bg-linear-to-b from-[#fff]/18 to-[#000]/22 shadow-[inset_0_2px_0_rgb(255_255_255/0.35),inset_-6px_0_0_rgb(0_0_0/0.3)]" />
    </span>
  );
}

interface MaterialShelfProps {
  label: string;
  materials: readonly AssetEntry[];
  value: string;
  onChange: (id: string) => void;
  /** Overrides the names in the asset index. */
  names?: Readonly<Record<string, string>>;
  picture?: (entry: AssetEntry) => ReactNode;
}

/** Real samples of a material, cut from the texture that goes on the furniture. */
export function MaterialShelf({
  label,
  materials,
  value,
  onChange,
  names = {},
  picture = (entry) => (
    <Slab background={entry.swatch ?? "var(--water)"} picture={materialPicture(entry.id)} />
  ),
}: MaterialShelfProps) {
  const group = useId();
  if (materials.length === 0) return null;
  return (
    <ShelfGroup label={label} choice>
      {materials.map((entry) => (
        <Choice
          key={entry.id}
          group={group}
          chosen={entry.id === value}
          onChoose={() => onChange(entry.id)}
          name={names[entry.id] ?? entry.name ?? entry.id}
          picture={picture(entry)}
        />
      ))}
    </ShelfGroup>
  );
}

const HEAP =
  "M2 78C10 76 15 73 22 67C32 58 40 44 52 32C61 22 70 13 82 12C93 11 99 18 107 27C118 40 128 54 140 65C147 72 153 76 160 78C158 80 150 81 141 81H20C11 81 4 80 2 78Z";

/** Substrate, poured out. */
export function Heap({ entry }: { entry: AssetEntry }) {
  const id = useId();
  return (
    <svg viewBox="0 8 162 74" className="block" style={shelfHeight(0.74, 162 / 74)} aria-hidden>
      <defs>
        <clipPath id={`${id}-shape`}>
          <path d={HEAP} />
        </clipPath>
        <linearGradient id={`${id}-shade`} x1="0" y1="0" x2="1" y2="0.55">
          <stop offset="0.2" stopColor="#fff" stopOpacity="0.2" />
          <stop offset="0.52" stopColor="#000" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity="0.55" />
        </linearGradient>
      </defs>
      <g clipPath={`url(#${id}-shape)`}>
        <rect width="162" height="90" fill={entry.swatch} />
        <image href={materialPicture(entry.id)} width="162" height="162" y="-36" />
        <rect width="162" height="90" fill={`url(#${id}-shade)`} />
      </g>
    </svg>
  );
}

/** Water of the lightest and the darkest tint, and three between, as `tannins` in the scene. */
export const TINTS = [
  [0, "#bfe0df", 0.42],
  [0.25, "#e2cf8b", 0.62],
  [0.5, "#d3983c", 0.76],
  [0.75, "#a85d1f", 0.86],
  [1, "#6b3413", 0.93],
] as const satisfies readonly (readonly [tannins: number, colour: string, opacity: number])[];

/** A glass of tank water against the light. */
export function GlassOfWater({ colour, opacity }: { colour: string; opacity: number }) {
  return (
    <svg viewBox="0 0 72 100" className="block" style={shelfHeight(0.88, 0.72)} aria-hidden>
      <path d="M8 26C20 30 52 30 64 26L60 92C52 97 20 97 12 92Z" fill={colour} opacity={opacity} />
      <ellipse
        cx="36"
        cy="26"
        rx="28"
        ry="4.5"
        fill={colour}
        opacity={Math.min(1, opacity + 0.1)}
      />
      <ellipse cx="36" cy="26" rx="28" ry="4.5" fill="#fff" opacity="0.28" />
      <path
        d="M15 32L19 88"
        stroke="#fff"
        strokeOpacity="0.7"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <path
        d="M6 6L12 92C20 97.5 52 97.5 60 92L66 6"
        fill="none"
        stroke="var(--rim)"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <ellipse cx="36" cy="6" rx="30" ry="4" fill="none" stroke="var(--rim)" strokeWidth="1.6" />
    </svg>
  );
}

const FRAME: Record<Exclude<TankSpec["frame"], "rimless">, string> = {
  black: "#16191a",
  brass: "aged-brass",
  oak: "oak",
};

/** An empty tank with one kind of frame around its edges. */
export function FramedTank({ frame }: { frame: TankSpec["frame"] }) {
  const id = useId();
  const look = frame === "rimless" ? null : FRAME[frame];
  const paint = look?.startsWith("#") ? look : `url(#${id})`;
  return (
    <svg viewBox="0 0 150 88" className="block" style={shelfHeight(0.8, 150 / 88)} aria-hidden>
      {look && !look.startsWith("#") && (
        <pattern id={id} width="60" height="60" patternUnits="userSpaceOnUse">
          <image href={materialPicture(look)} width="60" height="60" />
        </pattern>
      )}
      <path d="M20 4H146V72L130 87H4V16Z" fill="#8fbcb8" opacity="0.22" />
      <path d="M4 26H130L146 14V72L130 87H4Z" fill="#4d9aa0" opacity="0.32" />
      <path
        d="M4 16L20 4H146L130 16ZV87H130V16M146 4V72L130 87M20 4V72H146M20 72L4 87"
        fill="none"
        stroke="var(--rim)"
        strokeWidth="1"
        strokeLinejoin="round"
      />
      {look && (
        <>
          <path d="M4 14L20 3H146V8L130 21H4Z" fill={paint} />
          <path d="M9 14.500L22 6.500H140L128 14.500Z" fill="var(--paper)" />
          <path d="M130 80L146 65V73L130 87.500Z" fill={paint} />
          <path d="M2.500 79H130.500V88H2.500Z" fill={paint} />
          <path
            d="M2.500 15H6.500V88H2.500ZM127 15H131V88H127ZM143 4H146.500V72H143Z"
            fill={paint}
          />
          <path d="M4 16H130M4 80H130" stroke="#fff" strokeOpacity="0.35" strokeWidth="0.8" />
        </>
      )}
    </svg>
  );
}

const PANE: Record<TankSpec["glass"], { face: string; edge: string }> = {
  standard: { face: "#a9cfc0", edge: "#2f8167" },
  "low-iron": { face: "#cfe3e6", edge: "#8dbcc6" },
  acrylic: { face: "#dfe9f3", edge: "#dbe7f5" },
};

/** An offcut of the glass, with the edge that tells one kind from the other. */
export function Offcut({ glass }: { glass: TankSpec["glass"] }) {
  const { face, edge } = PANE[glass];
  const thick = glass === "acrylic" ? 15 : 10;
  return (
    <svg viewBox="0 0 84 100" className="block" style={shelfHeight(0.84, 0.84)} aria-hidden>
      <path d={`M6 18L${74 - thick} 6V88L6 99Z`} fill={face} opacity="0.5" />
      <path d={`M${74 - thick} 6L74 11V93L${74 - thick} 88Z`} fill={edge} />
      <path d={`M6 18L${74 - thick} 6L74 11L${7 + thick} 23Z`} fill={edge} opacity="0.75" />
      <path d="M14 88L46 26M26 88L50 42" stroke="#fff" strokeOpacity="0.75" strokeWidth="3" />
      <path
        d={`M6 18L${74 - thick} 6L74 11V93L${74 - thick} 88L6 99Z`}
        fill="none"
        stroke="var(--rim)"
        strokeWidth="1"
        strokeLinejoin="round"
      />
    </svg>
  );
}

interface StandPictureProps {
  style: SceneSpec["stand"]["style"];
  material: string;
  accent: string;
}

/** The stand from the front, in the wood, stone and metal it is made of now. */
export function StandPicture({ style, material, accent }: StandPictureProps) {
  const id = useId();
  const body = `url(#${id}-body)`;
  const metal = `url(#${id}-metal)`;
  const shade = `url(#${id}-shade)`;
  return (
    <svg viewBox="0 0 160 96" className="block" style={shelfHeight(0.92, 160 / 96)} aria-hidden>
      <defs>
        <pattern id={`${id}-body`} width="96" height="96" patternUnits="userSpaceOnUse">
          <image href={materialPicture(material)} width="96" height="96" />
        </pattern>
        <pattern id={`${id}-metal`} width="48" height="48" patternUnits="userSpaceOnUse">
          <image href={materialPicture(accent)} width="48" height="48" />
        </pattern>
        <linearGradient id={`${id}-shade`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.16" />
          <stop offset="0.3" stopColor="#000" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity="0.38" />
        </linearGradient>
      </defs>
      {style === "cabinet" && (
        <>
          <path d="M12 88H148V96H12Z" fill="#0c1110" />
          <path d="M6 8H154V90H6Z" fill={body} />
          <path d="M6 14H154V90H6Z" fill={shade} />
          <path d="M80 17V88M9 17H151" stroke="#000" strokeOpacity="0.55" strokeWidth="1.4" />
          <path d="M3 2H157V12H3Z" fill={body} />
          <path d="M3 12H157" stroke="#000" strokeOpacity="0.45" strokeWidth="2" />
          <path d="M3 2.700H157" stroke="#fff" strokeOpacity="0.4" strokeWidth="1.400" />
          <path d="M72 32H75.500V58H72ZM84.500 32H88V58H84.500Z" fill={metal} />
        </>
      )}
      {style === "antique" && (
        <>
          <path d="M8 86H22V96H8ZM138 86H152V96H138Z" fill={body} />
          <path d="M10 14H150V88H10Z" fill={body} />
          <path d="M10 14H150V88H10Z" fill={shade} />
          {[18, 84].map((x) => (
            <g key={x}>
              <path d={`M${x} 24H${x + 58}V80H${x}Z`} fill="#000" opacity="0.36" />
              <path d={`M${x + 3} 27H${x + 55}V77H${x + 3}Z`} fill={body} />
              <path d={`M${x + 9} 33H${x + 49}V71H${x + 9}Z`} fill="#000" opacity="0.28" />
              <path d={`M${x + 11} 35H${x + 47}V69H${x + 11}Z`} fill={body} />
              <path d={`M${x + 11} 35.500H${x + 47}`} stroke="#fff" strokeOpacity="0.3" />
            </g>
          ))}
          <path d="M6 82H154V89H6Z" fill={body} />
          <path d="M6 82.500H154" stroke="#fff" strokeOpacity="0.3" />
          <path d="M4 2H156L152 10L148 15H12L8 10Z" fill={body} />
          <path d="M8 10H152M12 15.500H148" stroke="#000" strokeOpacity="0.5" strokeWidth="1.400" />
          <path d="M4 2.600H156" stroke="#fff" strokeOpacity="0.4" strokeWidth="1.200" />
          <circle cx="77.600" cy="52" r="2.400" fill={metal} />
          <circle cx="82.400" cy="52" r="2.400" fill={metal} />
        </>
      )}
      {style === "frame" && (
        <>
          <path d="M22 12H26V84H22ZM134 12H138V84H134Z" fill={metal} opacity="0.6" />
          <path d="M8 76H152V82H8Z" fill={body} />
          <path d="M8 82H152" stroke="#000" strokeOpacity="0.5" strokeWidth="1.500" />
          <path d="M7 10H13V96H7ZM147 10H153V96H147Z" fill={metal} />
          <path d="M7 12H153V16H7Z" fill={metal} />
          <path d="M3 3H157V12H3Z" fill={body} />
          <path d="M3 3.700H157" stroke="#fff" strokeOpacity="0.4" strokeWidth="1.400" />
        </>
      )}
      {style === "plinth" && (
        <>
          <path d="M14 88H146V96H14Z" fill="#0c1110" />
          <path d="M5 3H155V90H5Z" fill={body} />
          <path d="M5 3H155V90H5Z" fill={shade} />
          <path d="M5 3.800H155" stroke="#fff" strokeOpacity="0.45" strokeWidth="1.600" />
        </>
      )}
    </svg>
  );
}
