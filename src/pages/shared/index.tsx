import { useNavigate, useParams } from "react-router";
import { common } from "../../copy/common";
import { shared } from "../../copy/shared";
import type { Kb } from "../../data";
import { useApp } from "../../domain/store";
import type { TankDesign } from "../../domain/types";
import { Button, ButtonLink, KbGate, Page, toast } from "../../ui";
import { useSharedTank } from "../../ui/useSharedTank";
import { TankReport } from "./TankReport";

export default function SharedPage() {
  const { code = "" } = useParams();
  const design = useSharedTank(code);
  if (design === undefined)
    return (
      <Page title={common.shell.loading}>
        <p role="status">{common.shell.loading}</p>
      </Page>
    );
  if (!design) return <Broken />;
  return (
    <KbGate page={{ title: nameOf(design) }}>
      {(kb) => <SharedTank design={design} kb={kb} />}
    </KbGate>
  );
}

const nameOf = (design: TankDesign): string => design.name || common.pages.shared.title;

/** A code that was cut short, mistyped or made by something else. */
function Broken() {
  return (
    <Page title={shared.brokenTitle}>
      <p className="max-w-[44ch] text-lg text-pretty lg:text-xl">{shared.brokenBody}</p>
      <div className="mt-8 flex flex-wrap gap-3">
        <ButtonLink to="/stock" variant="primary">
          {shared.toStock}
        </ButtonLink>
        <ButtonLink to="/setup">{shared.ownTank}</ButtonLink>
      </div>
    </Page>
  );
}

function SharedTank({ design, kb }: { design: TankDesign; kb: Kb }) {
  const add = useApp((s) => s.add);
  const navigate = useNavigate();
  const name = nameOf(design);
  const save = () => {
    toast({ text: shared.saved(add({ ...design, name })), tone: "fern", saved: true });
    void navigate("/");
  };
  return (
    <Page
      title={name}
      flush
      beside={
        <div className="space-y-5">
          <p className="max-w-[40ch] text-lg">{shared.intro}</p>
          <Button variant="primary" size="lg" onClick={save}>
            {shared.save}
          </Button>
        </div>
      }
    >
      <TankReport design={design} kb={kb} />
    </Page>
  );
}
