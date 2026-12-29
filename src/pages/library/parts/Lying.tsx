import { hideLost } from "../../../ui";
import type { Piece } from "../lib/materialPictures";
import type { Box } from "./packRows";

/** A material as it lies in the tank: a stone, a branch, or a heap of something loose. */
export const Lying = ({ piece, size }: { piece: Piece; size: Box }) => (
  <img
    src={piece.url}
    alt=""
    width={Math.round(size.width)}
    height={Math.round(size.height)}
    loading="lazy"
    decoding="async"
    onError={hideLost}
    className="block max-w-none"
    style={size}
  />
);
