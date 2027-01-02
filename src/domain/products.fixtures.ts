import type { Product } from "../data/schema";
import { runningTank } from "./planning.fixtures";
import type { TankDesign } from "./types";

/** A running tank without plants, with six of each. */
export const stocked = (...speciesIds: string[]): TankDesign => ({
  ...runningTank({ livestock: speciesIds.map((speciesId) => ({ speciesId, count: 6 })) }),
  plants: [],
});

/** Only what a test is about is set, so that no figure of a real product is repeated here. */
export const medicine = (risks: Product["risks"], more: Partial<Product> = {}): Product => ({
  id: "test",
  brand: "Test",
  model: "Cure",
  name: "Test Cure",
  aliases: [],
  kind: "medicine",
  summary: "",
  goodFor: "",
  watchOut: "",
  priceUsd: [1, 2],
  sources: [],
  checked: "2027-01",
  confidence: "high",
  risks,
  ...more,
});
