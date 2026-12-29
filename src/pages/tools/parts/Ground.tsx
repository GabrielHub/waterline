import { useEffect, useState } from "react";
import { flatUrl, loadImage } from "../../../ui";

interface GroundProps {
  id: string;
  /** Name of the texture: "natural-sand". */
  asset: string;
}

/** Px across which the texture repeats: about the size of the grains in the large drawings of a tank. */
const TILE = 190;

/** The material of the bed as a fill for a drawing, `url(#id)`. Goes into its `defs`. The last one stays until the new one is there. */
export function Ground({ id, asset }: GroundProps) {
  const [shown, setShown] = useState(asset);
  useEffect(() => {
    let gone = false;
    const show = () => gone || setShown(asset);
    void loadImage(flatUrl(asset)).then(show, show);
    return () => {
      gone = true;
    };
  }, [asset]);
  return (
    <pattern id={id} width={TILE} height={TILE} patternUnits="userSpaceOnUse">
      <image
        href={flatUrl(shown)}
        width={TILE}
        height={TILE}
        preserveAspectRatio="xMidYMid slice"
      />
    </pattern>
  );
}
