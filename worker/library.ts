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
import products from "../src/data/kb/products.json";
import productsTexts from "../src/data/kb/products-texts.json";
import species from "../src/data/kb/species.json";
import speciesTexts from "../src/data/kb/species-texts.json";
import { withTexts } from "../src/data/parts";
import type { KbData } from "../src/data/search";
type Rows = { id: string }[];
const whole = (rows: unknown, texts: unknown) => withTexts(rows as Rows, texts as Rows);

let kb: Kb | null = null;

/** Kept between calls. The build script has already checked every record. */
export const library = (): Kb =>
  (kb ??= createKb({
    articles: whole(articles, articlesTexts),
    equipment: whole(equipment, equipmentTexts),
    glossary,
    materials: whole(materials, materialsTexts),
    parameters: whole(parameters, parametersTexts),
    plants: whole(plants, plantsTexts),
    problems: whole(problems, problemsTexts),
    products: whole(products, productsTexts),
    species: whole(species, speciesTexts),
  } as KbData));
