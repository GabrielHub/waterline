import { everyFrame } from "../../ui/motion";
import { surfacePath } from "../../ui/surface/surface";

/** The water of the next page is at its level after about this time. */
const MELT_MS = 560;

/**
 * The last picture of the tank dissolves in the water of the next page while that runs to its level: it lies behind
 * the words, ends at the moving surface and stays where it was. Call it when the next page is in the document.
 */
export function melt(canvas: HTMLCanvasElement): void {
  const sea = document.querySelector("main .wl-sea");
  const band = sea?.parentElement;
  const cut = document.createElement("div");
  cut.className = "pointer-events-none absolute inset-x-0 top-0";
  cut.setAttribute("aria-hidden", "true");
  const glass = document.createElement("div");
  glass.append(canvas);
  cut.append(glass);
  const { innerWidth: width, innerHeight: height } = window;
  glass.style.cssText = `position:absolute;width:${width}px;height:${height}px`;
  if (sea && band) {
    // Stays in its place in the window while the band moves.
    glass.dataset.glass = "";
    glass.style.top = `${-band.getBoundingClientRect().top}px`;
    sea.after(cut);
    everyFrame(() => {
      cut.style.clipPath = `path("${surfacePath()}L${width} ${height * 2}L0 ${height * 2}Z")`;
      return cut.isConnected;
    });
  } else {
    cut.classList.replace("absolute", "fixed");
    document.body.append(cut);
  }
  cut.animate({ opacity: [1, 0] }, { duration: MELT_MS, easing: "ease-in-out" }).onfinish = () =>
    cut.remove();
}
