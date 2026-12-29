import clsx from "clsx";

/** A photograph of a material's surface. Decorative: the words beside it name the material. */
export function Swatch({ material, className }: { material: string; className?: string }) {
  return (
    <img
      src={`${import.meta.env.BASE_URL}assets/materials/${material}/thumb.webp`}
      alt=""
      width={256}
      height={256}
      loading="lazy"
      decoding="async"
      className={clsx("bg-water object-cover", className)}
    />
  );
}
