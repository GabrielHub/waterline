import { printPlate } from "./plate";
import type { Order } from "./press";

/** Prints one plate after the other and hands each back as a picture file. */
addEventListener("message", ({ data }: MessageEvent<Order>) => {
  void printPlate(data.sitter, data.width).then(
    (print) => postMessage(print),
    () => postMessage(null),
  );
});
