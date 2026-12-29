import {
  Check,
  ChevronDown,
  Copy,
  Download,
  FolderOpen,
  Pencil,
  Plus,
  Printer,
  Share2,
  Trash2,
} from "lucide-react";
import { lazy, Suspense, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { common } from "../../copy/common";
import { newId } from "../../domain/defaults";
import { TANK_NAME_LIMIT } from "../../domain/names";
import { useApp, useDesign, usePrefs } from "../../domain/store";
import type { TankDesign } from "../../domain/types";
import { tankSizeName } from "../../domain/tankSize";
import { Button } from "../Button";
import { Dialog } from "../Dialog";
import { Field, TextInput } from "../Field";
import { MenuItem } from "../MenuItem";
import { Popover } from "../Popover";
import { toast } from "../toast";
import { openTankFile, printPlan, saveTankFile, shareTank, useTankTools } from "./tankTools";

const ShareDialog = lazy(() => import("./ShareDialog"));

const copy = common.tanks;

/** Loaded when it is first asked for, from here or from a page. */
function Sharing() {
  const open = useTankTools((s) => s.sharing);
  const [needed, setNeeded] = useState(false);
  if (open && !needed) setNeeded(true);
  if (!needed) return null;
  return (
    <Suspense>
      <ShareDialog open={open} onClose={() => useTankTools.setState({ sharing: false })} />
    </Suspense>
  );
}

function RenameForm({ current, onClose }: { current: string; onClose: () => void }) {
  const update = useApp((s) => s.update);
  const [name, setName] = useState(current);
  const [tried, setTried] = useState(false);
  const clean = name.trim();
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (!clean) return;
        update({ name: clean });
        toast({ text: copy.renamed(clean) });
        onClose();
      }}
    >
      <Field label={copy.nameLabel} error={tried && !clean ? copy.nameMissing : undefined}>
        {(control) => (
          <TextInput
            {...control}
            value={name}
            maxLength={TANK_NAME_LIMIT}
            autoComplete="off"
            data-autofocus
            onFocus={(event) => event.target.select()}
            onChange={(event) => setName(event.target.value)}
          />
        )}
      </Field>
      <div className="mt-6 flex flex-wrap gap-2.5 max-md:*:first:grow md:flex-row-reverse">
        <Button type="submit" variant="primary">
          {copy.save}
        </Button>
        <Button onClick={onClose}>{copy.cancel}</Button>
      </div>
    </form>
  );
}

/** Names the open tank and holds everything that can be done with a whole tank. */
export function TankSwitcher() {
  const design = useDesign();
  const designs = useApp((s) => s.designs);
  const { add, remove, setActive } = useApp.getState();
  const prefs = usePrefs();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [renaming, setRenaming] = useState(false);
  const [removing, setRemoving] = useState<TankDesign | null>(null);
  const list = Object.values(designs);

  return (
    <>
      <Popover
        label={copy.heading}
        className="w-72 p-1.5"
        sheet={copy.heading}
        trigger={(props) => (
          <button
            type="button"
            {...props}
            className="flex h-10 max-w-full items-center gap-1.5 rounded-full px-4 font-medium give hover:bg-water max-lg:px-2 max-md:h-11 pointer-coarse:h-11"
          >
            <span className="sr-only">{copy.switcher(design.name)}</span>
            <span className="max-w-80 truncate" aria-hidden>
              {design.name}
            </span>
            <ChevronDown className="size-4 shrink-0 text-silt" aria-hidden />
          </button>
        )}
      >
        {(close) => {
          const then = (run: () => void) => () => {
            close();
            run();
          };
          return (
            <>
              <h2 className="px-3.5 pt-2 pb-1 text-lg max-md:hidden">{copy.heading}</h2>
              <ul className="max-md:-mx-3.5">
                {list.map((d) => (
                  <MenuItem
                    key={d.id}
                    icon={Check}
                    chosen={d.id === design.id}
                    onClick={then(() => setActive(d.id))}
                  >
                    <span className="min-w-0 flex-1 truncate">{d.name}</span>
                    <span className="font-normal text-silt">{tankSizeName(d.tank, prefs)}</span>
                  </MenuItem>
                ))}
              </ul>
              <ul className="max-md:-mx-3.5">
                <MenuItem icon={Plus} onClick={then(() => void navigate("/setup?new=1"))}>
                  {copy.create}
                </MenuItem>
                <MenuItem icon={FolderOpen} onClick={then(openTankFile)}>
                  {copy.openFile}
                </MenuItem>
              </ul>
              <h2 className="px-3.5 pt-4 pb-1 text-lg max-md:px-0">{copy.open}</h2>
              <ul className="max-md:-mx-3.5">
                <MenuItem icon={Pencil} onClick={then(() => setRenaming(true))}>
                  {copy.rename}
                </MenuItem>
                <MenuItem
                  icon={Copy}
                  onClick={then(() => {
                    const name = add({
                      ...structuredClone(design),
                      id: newId(),
                      name: copy.copyOf(design.name).slice(0, TANK_NAME_LIMIT),
                      updatedAt: new Date().toISOString(),
                    });
                    toast({ text: copy.duplicated(name) });
                  })}
                >
                  {copy.duplicate}
                </MenuItem>
                <MenuItem icon={Share2} onClick={then(shareTank)}>
                  {copy.share}
                </MenuItem>
                <MenuItem
                  icon={Printer}
                  onClick={then(() => {
                    printPlan();
                    if (pathname !== "/plan") void navigate("/plan");
                  })}
                >
                  {copy.print}
                </MenuItem>
                <MenuItem icon={Download} onClick={then(saveTankFile)}>
                  {copy.saveFile}
                </MenuItem>
                <MenuItem icon={Trash2} onClick={then(() => setRemoving(design))}>
                  {copy.remove}
                </MenuItem>
              </ul>
            </>
          );
        }}
      </Popover>
      <Dialog open={renaming} onClose={() => setRenaming(false)} title={copy.renameTitle}>
        <RenameForm key={design.id} current={design.name} onClose={() => setRenaming(false)} />
      </Dialog>
      <Dialog
        open={removing !== null}
        onClose={() => setRemoving(null)}
        title={copy.removeTitle(removing?.name ?? "")}
        actions={
          <>
            <Button
              variant="danger"
              onClick={() => {
                if (removing) {
                  remove(removing.id);
                  toast({ text: copy.removed(removing.name) });
                }
                setRemoving(null);
              }}
            >
              {copy.removeConfirm}
            </Button>
            <Button onClick={() => setRemoving(null)}>{copy.removeCancel}</Button>
          </>
        }
      >
        <p className="text-silt">{copy.removeBody}</p>
      </Dialog>
      <Sharing />
    </>
  );
}
