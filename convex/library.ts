"use node";

import { v } from "convex/values";
import { deskRequest } from "../src/advisor/wire";
import { createKb } from "../src/data/kb";
import type { Kb } from "../src/data/kb";
import articles from "../src/data/kb/articles.json";
import articlesTexts from "../src/data/kb/articles-texts.json";
import equipment from "../src/data/kb/equipment.json";
import equipmentTexts from "../src/data/kb/equipment-texts.json";
import glossary from "../src/data/kb/glossary.json";
import materials from "../src/data/kb/materials.json";
import materialsTexts from "../src/data/kb/materials-texts.json";
import parameters from "../src/data/kb/parameters.json";
import parametersTexts from "../src/data/kb/parameters-texts.json";
import plants from "../src/data/kb/plants.json";
import plantsTexts from "../src/data/kb/plants-texts.json";
import problems from "../src/data/kb/problems.json";
import problemsTexts from "../src/data/kb/problems-texts.json";
import species from "../src/data/kb/species.json";
import speciesTexts from "../src/data/kb/species-texts.json";
import { withTexts } from "../src/data/parts";
import type { KbData } from "../src/data/search";
import { internalAction } from "./_generated/server";
import { deskFrom } from "./lib/desk";
import { runTool } from "./lib/toolkit";
import { isTool } from "./lib/tools";

type Rows = { id: string }[];
const whole = (rows: unknown, texts: unknown) => withTexts(rows as Rows, texts as Rows);

let kb: Kb | null = null;

/** Kept between calls. The build script has already checked every record. */
const library = (): Kb =>
  (kb ??= createKb({
    articles: whole(articles, articlesTexts),
    equipment: whole(equipment, equipmentTexts),
    glossary,
    materials: whole(materials, materialsTexts),
    parameters: whole(parameters, parametersTexts),
    plants: whole(plants, plantsTexts),
    problems: whole(problems, problemsTexts),
    species: whole(species, speciesTexts),
  } as KbData));

/**
 * Runs one tool over a tank. The library and its search index take about 40 MB, which is most of what Convex's
 * own runtime allows and little for Node.
 */
export const use = internalAction({
  args: {
    tool: v.string(),
    /** JSON, checked by the tool's own schema. */
    input: v.string(),
    /** JSON of a DeskRequest. */
    desk: v.string(),
  },
  returns: v.object({ text: v.string(), records: v.array(v.string()) }),
  handler: async (_ctx, { tool, input, desk }) => {
    const bench = deskFrom(deskRequest.parse(JSON.parse(desk)));
    if (!isTool(tool) || !bench) throw new Error(`Cannot run ${tool} on this tank`);
    return runTool(tool, JSON.parse(input), { ...bench, kb: library() });
  },
});
