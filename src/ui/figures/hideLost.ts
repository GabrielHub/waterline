import type { SyntheticEvent } from "react";

/** `onError` of a picture beside its name: when it does not load, the place stays empty and shows no broken frame. */
export const hideLost = ({ currentTarget }: SyntheticEvent<HTMLImageElement>): void => {
  currentTarget.style.visibility = "hidden";
};
