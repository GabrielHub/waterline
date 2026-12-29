import { createContext } from "react";

/**
 * Whether the content of a page begins at the surface of its water. Not on a small phone, where the text beside the
 * title has moved in between. A drawing that is afloat then shows a water line of its own.
 */
export const AtSurface = createContext(true);
