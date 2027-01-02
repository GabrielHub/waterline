import { z } from "zod";

/**
 * What Claude can look up. toolkit.ts does the work. The descriptions are part of the prompt, and the order of
 * the tools is fixed so that the prompt cache keeps working.
 */

const id = z.string().min(1).max(80);
const count = z.number().int().min(1).max(500);

const animals = z
  .array(z.object({ id: id.describe("Record id such as cardinal-tetra, or a common name"), count }))
  .max(8);
const plants = z
  .array(z.object({ id: id.describe("Record id such as java-fern, or a common name"), count }))
  .max(8);

export const TOOLS = {
  check_addition: {
    description:
      "Tries out animals or plants in the reader's tank. Returns the stocking level before and after, whether the tank is big enough for each animal, and every problem the addition would cause, with its fix. Use it before you say that something can or cannot be added, also for questions about which animals can live together. Counts are extra animals, on top of those already in the tank.",
    input: z.object({ animals: animals.default([]), plants: plants.default([]) }),
  },
  stocking_level: {
    description:
      "How full the tank is now, what share each species uses, how many more of each would fit, and the problems the tank has as it is.",
    input: z.object({}),
  },
  search_knowledge: {
    description:
      "Searches the library: animals, plants, materials, equipment, products that shops sell, health problems, algae, articles and the glossary. Returns the best matches with the passages that fit the query and a record name for each. Use two to six telling words.",
    input: z.object({ query: z.string().min(2).max(200) }),
  },
  get_species: {
    description:
      "The full care sheet of one animal: size, smallest tank, water, group size, temperament, food, breeding, price.",
    input: z.object({ id: id.describe("Record id such as betta, or a common name") }),
  },
  get_plant: {
    description:
      "The full care sheet of one plant: light, CO2, size, water, substrate, feeding, propagation, price.",
    input: z.object({ id: id.describe("Record id such as java-fern, or a common name") }),
  },
  get_record: {
    description:
      "One whole record of another kind, by the record name that search_knowledge gave. Read health problems and medicines this way before you advise on treatment.",
    input: z.object({
      record: z
        .string()
        .max(120)
        .regex(/^(materials|equipment|products|problems|articles|glossary)\/[a-z0-9-]+$/)
        .describe("For example problems/ich"),
    }),
  },
  forecast_water: {
    description:
      "Runs the water chemistry of this tank forward day by day and returns peaks of ammonia and nitrite, nitrate, pH, the weekly rise in nitrate, the planned water change and dated events. Can include animals to be added and another water change routine.",
    input: z.object({
      days: z.number().int().min(7).max(180).default(60),
      animals: animals.default([]),
      waterChange: z
        .object({
          percent: z.number().min(0).max(90),
          everyDays: z.number().int().min(1).max(60),
        })
        .optional(),
    }),
  },
  budget: {
    description:
      "What the tank costs to set up and to run each month, the largest items, and swaps that would save money.",
    input: z.object({}),
  },
} as const;

export type ToolName = keyof typeof TOOLS;
export type ToolInput<K extends ToolName> = z.infer<(typeof TOOLS)[K]["input"]>;

export const isTool = (name: string): name is ToolName => Object.hasOwn(TOOLS, name);
