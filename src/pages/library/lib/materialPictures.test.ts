import { expect, it } from "vite-plus/test";
import decor from "../../../../public/assets/decor/index.json";
import hardscape from "../../../../public/assets/hardscape/index.json";
import materials from "../../../data/kb/materials.json";
import { PICTURED, PIECE_ASSETS, pieceOf } from "./materialPictures";

const pictured = (rows: readonly { id: string; thumb?: string }[]): Set<string> =>
  new Set(rows.filter((row) => row.thumb).map((row) => row.id));

it("points every picture at a material of the library and at a file that exists", () => {
  const known = new Set((materials as { id: string }[]).map((m) => m.id));
  expect(PICTURED.filter((id) => !known.has(id))).toEqual([]);
  const have = { hardscape: pictured(hardscape), decor: pictured(decor) };
  expect(PIECE_ASSETS.filter(([folder, id]) => !have[folder].has(id))).toEqual([]);
});

it("shows no piece until its picture is known to exist", () => {
  const none = { hardscape: new Map(), decor: new Map() };
  expect(pieceOf({ id: "slate" }, none)).toBeNull();
  const slate = { id: "slate-stack", thumb: "slate-stack.webp", aspect: 1.5 };
  const some = { ...none, hardscape: new Map([[slate.id, slate]]) };
  expect(pieceOf({ id: "slate" }, some)).toMatchObject({ aspect: 1.5 });
});
