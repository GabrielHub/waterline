import type { ComponentType } from "react";
import { Navigate, useParams } from "react-router";
import { common } from "../../copy/common";
import { tools as copy } from "../../copy/tools";
import { useKbState } from "../../data";
import { Page } from "../../ui";
import { useToolContext } from "./context";
import type { ToolContext } from "./context";
import { isTool } from "./registry";
import type { ToolId } from "./registry";
import { ToolIndex } from "./ToolIndex";
import { Electricity, Filter, Heater } from "./views/gear";
import { Feeding, Temperature, Units } from "./views/other";
import { Co2, Fertiliser, Light } from "./views/plants";
import { Glass, Substrate, Volume, Weight } from "./views/size";
import { Ammonia, Cycling, Dosing, Salt } from "./views/treat";
import { Hardness, TopUp, WaterChange } from "./views/water";

const VIEWS: Record<ToolId, ComponentType<{ ctx: ToolContext }>> = {
  volume: Volume,
  substrate: Substrate,
  weight: Weight,
  glass: Glass,
  "water-change": WaterChange,
  "top-up": TopUp,
  hardness: Hardness,
  ammonia: Ammonia,
  salt: Salt,
  cycling: Cycling,
  dosing: Dosing,
  light: Light,
  co2: Co2,
  fertiliser: Fertiliser,
  feeding: Feeding,
  heater: Heater,
  filter: Filter,
  electricity: Electricity,
  units: Units,
  temperature: Temperature,
};

export default function ToolsPage() {
  const { tool } = useParams();
  const { status, error } = useKbState();
  const ctx = useToolContext();
  // The library fills in many of the inputs, so wait for it. Without it the arithmetic still works, also while the
  // library is asked for again.
  if (status === "loading" && !error)
    return (
      <Page title={isTool(tool) ? copy.items[tool].name : common.pages.tools.title}>
        <p role="status" className="wl-late text-lg">
          {copy.shared.loading}
        </p>
      </Page>
    );
  if (tool === undefined) return <ToolIndex ctx={ctx} />;
  if (!isTool(tool)) return <Navigate to="/tools" replace />;
  const View = VIEWS[tool];
  return <View key={tool} ctx={ctx} />;
}
