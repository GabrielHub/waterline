import { useEffect } from "react";
import type { ComponentType } from "react";
import { createBrowserRouter } from "react-router";
import type { RouteObject } from "react-router";
import { RouterProvider } from "react-router/dom";
import { FACTS, fetchKbAhead, loadKb } from "./data";
import type { KbPart } from "./data";
import { arriving, pause, settled } from "./data/settled";
import { loadAdvisor } from "./pages/ask/useAdvisor";
import { fetchThingsAhead } from "./ui/cutaway/pictures";
import { fetchAssetIndexesAhead } from "./ui/figures/assetIndex";
import { NotFound, RouteError } from "./ui/shell/RouteError";
import { Shell } from "./ui/shell/Shell";
import { PageLoading } from "./ui/shell/PageLoading";

type Load = () => Promise<{ default: ComponentType }>;
const pages: Load[] = [];
/** What pages fetch once they are shown: the answers of Ask, and what draws engravings when no press can start. */
const LATER: (() => Promise<unknown>)[] = [
  loadAdvisor,
  () => import("./ui/figures/engraving/plate"),
];
/** The page before stays no longer than this for what the next one reads. */
const PATIENCE_MS = 1200;
/** Ask is short until it has its suggestions. */
const suggestions = () => Promise.all([loadKb(FACTS), loadAdvisor()]);
/** The first page of the visit has begun to load. */
let begun = false;

/**
 * Pages are default exports. The router keeps the old page up until the new one is ready, which is when it has what
 * gives it its height: a page that is shown before that is short, with the tank bottom in the middle of the window.
 * The first page of a visit has none before it, so it comes as soon as its code does. What a page reads in any case
 * comes along with that. Three ask for themselves: the tank shows its water before it reads anything, Ask its question
 * box, and the library names its parts by the address.
 */
const page = (load: Load, needs: readonly KbPart[] = FACTS, along?: () => Promise<unknown>) => {
  pages.push(load);
  return async () => {
    const follows = begun;
    begun = true;
    // The page itself asks again, and says so when they do not come.
    const read = Promise.allSettled([loadKb(needs, "low"), follows && along?.()]);
    const { default: Component } = await arriving(load());
    if (follows) await Promise.race([read, pause(PATIENCE_MS)]);
    return { Component };
  };
};

const devRoutes: RouteObject[] = import.meta.env.DEV
  ? [{ path: "ui-kit", lazy: page(() => import("./ui/kit/UiKit")) }]
  : [];

const router = createBrowserRouter([
  {
    element: <Shell />,
    errorElement: <RouteError standalone />,
    children: [
      {
        errorElement: <RouteError />,
        HydrateFallback: PageLoading,
        children: [
          { index: true, lazy: page(() => import("./pages/tank"), []) },
          { path: "setup", lazy: page(() => import("./pages/setup")) },
          { path: "stock", lazy: page(() => import("./pages/stock")) },
          { path: "plan", lazy: page(() => import("./pages/plan")) },
          { path: "ask", lazy: page(() => import("./pages/ask"), [], suggestions) },
          { path: "library/:kind?/:id?", lazy: page(() => import("./pages/library"), []) },
          { path: "tools/:tool?", lazy: page(() => import("./pages/tools")) },
          { path: "method", lazy: page(() => import("./pages/method")) },
          { path: "s/:code", lazy: page(() => import("./pages/shared")) },
          ...devRoutes,
          { path: "*", element: <NotFound /> },
        ],
      },
    ],
  },
]);

/**
 * Fetches the code, the lists and the data of the other pages, one after the other, whenever the open page waits for
 * nothing. They then open at once, and still open when the connection is lost on the way. Together they are smaller than
 * one 3D model.
 */
async function fetchAhead(): Promise<void> {
  const { connection } = navigator as { connection?: { saveData?: boolean } };
  if (connection?.saveData) return;
  for (const load of pages) {
    await settled();
    // One that fails is asked for again when somebody opens it.
    await load().catch(() => undefined);
  }
  await fetchAssetIndexesAhead();
  await fetchThingsAhead();
  await fetchKbAhead();
  for (const load of LATER) {
    await settled();
    await load().catch(() => undefined);
  }
}
let ahead: Promise<void> | null = null;

export default function App() {
  useEffect(() => {
    ahead ??= fetchAhead();
  }, []);
  return <RouterProvider router={router} />;
}
