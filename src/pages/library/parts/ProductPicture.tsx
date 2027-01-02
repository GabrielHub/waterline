import { hideLost } from "../../../ui";
import type { CutPicture } from "../../../ui";
import { fitted } from "./useShapes";

interface ProductPictureProps {
  look: CutPicture;
  /** Px. */
  width: number;
  height: number;
}

/** As large as it gets within a width and a height. */
export const ProductPicture = ({ look, width, height }: ProductPictureProps) => {
  const size = fitted(look.aspect, width, height);
  return (
    <img
      src={look.url}
      alt=""
      width={Math.round(size.width)}
      height={Math.round(size.height)}
      loading="lazy"
      decoding="async"
      onError={hideLost}
      className="h-auto max-w-full"
    />
  );
};
