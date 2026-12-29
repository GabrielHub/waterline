import clsx from "clsx";
import { devicePicture } from "./devices";
import { hideLost } from "./hideLost";

interface DeviceFigureProps {
  /** The id of an equipment record, or of a picture in public/assets/devices, such as `canister`. */
  id: string;
  /** Leave it out when the name of the device is next to the picture. */
  alt?: string;
  /** Size it with width, height or a largest size; the shape of the device is kept. */
  className?: string;
}

/** A device as it looks: whole, and lit from behind so that black plastic stands out on dark water. */
export function DeviceFigure({ id, alt = "", className }: DeviceFigureProps) {
  const picture = devicePicture(id);
  if (!picture) return null;
  return (
    <img
      src={picture.url}
      alt={alt}
      width={Math.round(720 * Math.min(1, picture.aspect))}
      height={Math.round(720 / Math.max(1, picture.aspect))}
      loading="lazy"
      decoding="async"
      onError={hideLost}
      className={clsx("h-auto object-contain", className)}
    />
  );
}
