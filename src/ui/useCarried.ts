import { useLayoutEffect, useRef } from "react";
import type { RefObject } from "react";
import { springEasing } from "./ease";
import { everyFrame, isCalm } from "./motion";

/** A page that takes longer than this to show the other picture gets it without a journey. */
const PATIENCE_MS = 1000;
const JOURNEY_MS = 560;
const EXCHANGE_MS = 120;

interface Left {
  node: HTMLElement;
  box: DOMRect;
  picture: DOMRect;
}

/** Pictures of the page before, by key. */
const left = new Map<string, Left>();

/** Where the picture itself is: an image with `object-contain` leaves room at two sides of its box. */
function pictureIn(node: HTMLElement): DOMRect {
  const image = node instanceof HTMLImageElement ? node : node.querySelector("img");
  if (!image?.naturalWidth) return node.getBoundingClientRect();
  const box = image.getBoundingClientRect();
  const scale = Math.min(box.width / image.naturalWidth, box.height / image.naturalHeight);
  const width = image.naturalWidth * scale;
  const height = image.naturalHeight * scale;
  const [x, y] = getComputedStyle(image).objectPosition.split(" ").map(Number.parseFloat);
  return new DOMRect(
    box.left + ((box.width - width) * x) / 100,
    box.top + ((box.height - height) * y) / 100,
    width,
    height,
  );
}

const inWindow = ({ top, bottom, width }: DOMRect): boolean =>
  width > 0 && bottom > 0 && top < window.innerHeight;

/** Takes the old picture to the place of the new one, which is shown once it has arrived there. */
function carry({ node, box, picture }: Left, target: HTMLElement): void {
  const to = pictureIn(target);
  // The water may be on its way, and the place with it. What counts is where both come to rest.
  const band = target.closest("[data-band]");
  const adrift = band ? new DOMMatrixReadOnly(getComputedStyle(band).transform).m42 : 0;
  if (!inWindow(new DOMRect(to.left, to.top - adrift, to.width, to.height))) return;

  const holder = document.createElement("div");
  holder.className = "wl-carried";
  holder.inert = true;
  holder.style.width = `${box.width}px`;
  holder.style.height = `${box.height}px`;
  // The page before is still seen fading. Something as large stays in it, or its words close up around the gap.
  const room = node.cloneNode() as HTMLElement;
  room.style.width = holder.style.width;
  room.style.height = holder.style.height;
  room.style.visibility = "hidden";
  node.replaceWith(room);
  holder.append(node);
  document.body.append(holder);
  target.style.visibility = "hidden";

  const scale = to.width / picture.width;
  const x = to.left - (picture.left - box.left) * scale;
  const y = to.top - adrift - (picture.top - box.top) * scale;
  const journey = holder.animate(
    {
      transform: [
        `translate(${box.left}px, ${box.top}px)`,
        `translate(${x}px, ${y}px) scale(${scale})`,
      ],
    },
    { duration: JOURNEY_MS, easing: springEasing("settle"), fill: "forwards" },
  );
  // A page that is scrolled takes the place away from under it. Where the router put the page is told before the first
  // frame, and does not count.
  const hurry = () => journey.finish();
  requestAnimationFrame(() =>
    window.addEventListener("scroll", hurry, { passive: true, once: true }),
  );
  const images = [...target.querySelectorAll("img")].map((image) => image.decode());
  // Until the water rests, the new picture is still riding on it. It does not run yet at this moment.
  const water = () => Promise.allSettled(band?.getAnimations().map((run) => run.finished) ?? []);
  void Promise.allSettled([journey.finished, ...images])
    .then(water)
    .then(() => {
      window.removeEventListener("scroll", hurry);
      target.style.visibility = "";
      // What draws itself on a canvas has done so after two frames.
      let frames = 0;
      everyFrame(() => {
        frames += 1;
        if (frames < 3) return true;
        const going = holder.animate(
          { opacity: [1, 0] },
          { duration: EXCHANGE_MS, fill: "forwards" },
        );
        going.onfinish = () => holder.remove();
        return false;
      });
    });
}

/**
 * Carries a picture from one page to the next. The small one in a list and the large one on the page it leads to get
 * the same key: `ref={useCarried<HTMLSpanElement>("animal betta")}`. When one leaves the page and the other comes, it
 * travels there and is exchanged on arrival, and the same on the way back. A key belongs to one element of a page at
 * a time, which is as large as its picture or holds one image.
 */
export function useCarried<T extends HTMLElement>(key: string): RefObject<T | null> {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const before = left.get(key);
    if (before && before.node !== element && !isCalm()) {
      left.delete(key);
      // The router sets the scroll position, and the water begins to run, right after this.
      queueMicrotask(() => {
        if (element.isConnected) carry(before, element);
      });
    }
    return () => {
      // React cleans up before it takes the element out, so it can still be measured.
      const box = element.getBoundingClientRect();
      if (!inWindow(box)) return;
      const mine = { node: element, box, picture: pictureIn(element) };
      left.set(key, mine);
      window.setTimeout(() => {
        if (left.get(key) === mine) left.delete(key);
      }, PATIENCE_MS);
    };
  }, [key]);
  return ref;
}
