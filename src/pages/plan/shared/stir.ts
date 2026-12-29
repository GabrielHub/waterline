import { isCalm, springEasing } from "../../../ui";

/** What a thing stirs up on its way into the tank or out of it: grains at the foot of a plant, bubbles round a device. */

function layerIn(at: HTMLElement, css: string): HTMLElement {
  const layer = document.createElement("span");
  layer.ariaHidden = "true";
  layer.style.cssText = `position:absolute;z-index:20;pointer-events:none;${css}`;
  at.append(layer);
  return layer;
}

function run(layer: HTMLElement, moves: readonly Animation[]): void {
  void Promise.allSettled(moves.map((move) => move.finished)).then(() => layer.remove());
}

const GRAINS = 18;

/**
 * Grains jump up where a plant is pressed into the bed, and fall from its roots when it is pulled out. `x` is a share of
 * the width in %. In water they rise fast, hang and sink slowly.
 */
export function stirGrains(at: HTMLElement, x: number, colour: string, pulled: boolean): void {
  if (isCalm()) return;
  const layer = layerIn(at, `left:${x}%;bottom:12px`);
  run(
    layer,
    Array.from({ length: GRAINS }, (_, i) => {
      const grain = document.createElement("span");
      const size = 3 + Math.random() * 4;
      const tone = 70 + Math.random() * 28;
      grain.style.cssText = `position:absolute;width:${size}px;height:${size}px;border-radius:42%;background:color-mix(in oklab, ${colour} ${tone}%, white)`;
      layer.append(grain);
      const side = (i / (GRAINS - 1) - 0.5) * 2;
      const out = side * (30 + Math.random() * 44);
      const up = -(26 + Math.random() * 46) * (1.1 - Math.abs(side) * 0.6);
      if (pulled)
        return grain.animate(
          [
            { transform: "translate(0, 4px)", opacity: 1, easing: springEasing("settle") },
            {
              transform: `translate(${out * 0.2}px, ${up * 1.2}px)`,
              opacity: 1,
              offset: 0.35,
              easing: "ease-in",
            },
            { transform: `translate(${out * 0.6}px, 8px)`, opacity: 0.4 },
          ],
          { duration: 700 + Math.random() * 600, fill: "forwards" },
        );
      return grain.animate(
        [
          { transform: "translate(0, 4px)", opacity: 1, easing: springEasing("settle") },
          {
            transform: `translate(${out * 0.7}px, ${up}px)`,
            opacity: 1,
            offset: 0.3,
            easing: "ease-in",
          },
          { transform: `translate(${out}px, 8px)`, opacity: 0.4 },
        ],
        // The plant has to come down first.
        { duration: 800 + Math.random() * 500, delay: 140, fill: "both" },
      );
    }),
  );
}

const BUBBLES = 11;

/** Air that a thing took down with it leaves it again. */
export function letBubbles(at: HTMLElement): void {
  if (isCalm()) return;
  const layer = layerIn(at, "left:50%;top:50%");
  run(
    layer,
    Array.from({ length: BUBBLES }, () => {
      const bubble = document.createElement("span");
      const size = 3 + Math.random() * 8;
      bubble.style.cssText = `position:absolute;width:${size}px;height:${size}px;border-radius:50%;border:1px solid rgb(224 250 242 / 0.85);background:radial-gradient(circle at 34% 30%, rgb(255 255 255 / 0.8), rgb(200 240 230 / 0.16) 46%)`;
      layer.append(bubble);
      const x = (Math.random() - 0.5) * 54;
      const y = (Math.random() - 0.4) * 50;
      const sway = (Math.random() - 0.5) * 22;
      return bubble.animate(
        [
          { transform: `translate(${x}px, ${y}px) scale(0.4)`, opacity: 0 },
          {
            transform: `translate(${x + sway}px, ${y - 40}px) scale(0.8)`,
            opacity: 1,
            offset: 0.3,
          },
          { transform: `translate(${x - sway}px, ${y - 104}px)`, opacity: 0.9, offset: 0.7 },
          { transform: `translate(${x}px, ${y - 150}px)`, opacity: 0 },
        ],
        {
          // Large ones rise faster.
          duration: 1500 - size * 60 + Math.random() * 260,
          delay: 160 + Math.random() * 380,
          easing: "ease-in-out",
          fill: "both",
        },
      );
    }),
  );
}
