import { create } from "zustand";
import { common } from "../../copy/common";
import { useApp } from "../../domain/store";
import { downloadTank } from "../../domain/tankFile";
import { toast } from "../toast";

const copy = common.tanks;

/** What was asked for and is still to come. */
export const useTankTools = create(() => ({ sharing: false, printing: false }));

/** Opens the dialog with the link to the open tank. It works on every page. */
export const shareTank = () => useTankTools.setState({ sharing: true });

/** The sheet for paper is part of the plan, which prints it as soon as it is there. Go to /plan as well. */
export const printPlan = () => useTankTools.setState({ printing: true });

/** Saves the open tank as a file on the device. */
export function saveTankFile(): void {
  toast({ text: copy.fileSaved(downloadTank(useApp.getState().active())), tone: "fern" });
}

async function read(file: File): Promise<void> {
  try {
    // The validator behind the file format is large and rarely needed, so it is fetched on first use.
    const { fromFile } = await import("../../domain/readTankFile");
    const design = fromFile(await file.text());
    if (design) toast({ text: copy.fileOpened(useApp.getState().add(design)), tone: "fern" });
    else toast({ text: copy.fileBad, tone: "cardinal" });
  } catch {
    toast({ text: copy.fileUnreadable, tone: "cardinal" });
  }
}

/** Lets the reader choose a tank file and opens it as a new tank. */
export function openTankFile(): void {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = ".json,application/json";
  input.onchange = () => {
    const file = input.files?.[0];
    if (file) void read(file);
  };
  input.click();
}
