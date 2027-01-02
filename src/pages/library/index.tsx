import { useParams } from "react-router";
import type { ReactNode } from "react";
import { library } from "../../copy/library";
import { FACTS, KB_COUNTS, titleOf, useKb } from "../../data";
import type { Kb, KbPart } from "../../data";
import { ButtonLink, EmptyState, KbGate, Page } from "../../ui";
import { AnimalIndex } from "./animals/AnimalIndex";
import { AnimalPage } from "./animals/AnimalPage";
import { EquipmentIndex } from "./equipment/EquipmentIndex";
import { EquipmentPage } from "./equipment/EquipmentPage";
import { GlossaryIndex } from "./glossary/GlossaryIndex";
import { GlossaryPage } from "./glossary/GlossaryPage";
import { GuideIndex } from "./guides/GuideIndex";
import { GuidePage } from "./guides/GuidePage";
import { Home } from "./home/Home";
import { countTitle } from "./lib/count";
import { kindFrom, libraryPath } from "./lib/paths";
import type { LibraryKind } from "./lib/paths";
import { displayName } from "./lib/text";
import { MaterialIndex } from "./materials/MaterialIndex";
import { MaterialPage } from "./materials/MaterialPage";
import { KindNav, KindNavRoom } from "./parts/KindNav";
import { PlantIndex } from "./plants/PlantIndex";
import { PlantPage } from "./plants/PlantPage";
import { ProblemIndex } from "./problems/ProblemIndex";
import { ProblemPage } from "./problems/ProblemPage";
import { ProductIndex } from "./products/ProductIndex";
import { ProductPage } from "./products/ProductPage";

const INDEXES: Record<LibraryKind, (props: { kb: Kb }) => ReactNode> = {
  species: AnimalIndex,
  plants: PlantIndex,
  materials: MaterialIndex,
  equipment: EquipmentIndex,
  products: ProductIndex,
  problems: ProblemIndex,
  articles: GuideIndex,
  glossary: GlossaryIndex,
};

/** What the list of a kind reads. The others check every record against the tank. */
const LISTED: Partial<Record<LibraryKind, readonly KbPart[]>> = {
  // Whom a product may harm stands partly in its notes, and a list must not call it fitting before those are read.
  products: [...FACTS, "problems", "products", "products-texts"],
  problems: ["problems"],
  articles: ["articles"],
  glossary: ["glossary"],
};
/** What the page of one record reads. The guides at its foot come on their own: see useGuides. */
const OPENED: Record<LibraryKind, readonly KbPart[]> = {
  species: [...FACTS, "species-texts"],
  plants: [...FACTS, "plants-texts"],
  materials: [...FACTS, "materials-texts"],
  equipment: [...FACTS, "equipment-texts"],
  products: [...FACTS, "problems", "products", "products-texts"],
  problems: ["problems-texts"],
  articles: ["articles-texts", "glossary"],
  glossary: ["glossary"],
};
const NOTHING: readonly KbPart[] = [];
/** A brand is spelled as its maker spells it. */
const nameOf = (kind: LibraryKind, title: string): string =>
  kind === "products" ? title : displayName(title);

/** The page of one record. Keyed by id, so counts and open lists start afresh on the next one. */
function pageOf(kb: Kb, kind: LibraryKind, id: string): ReactNode {
  switch (kind) {
    case "species": {
      const species = kb.speciesById.get(id);
      return species && <AnimalPage key={id} kb={kb} species={species} />;
    }
    case "plants": {
      const plant = kb.plantsById.get(id);
      return plant && <PlantPage key={id} kb={kb} plant={plant} />;
    }
    case "materials": {
      const material = kb.materialsById.get(id);
      return material && <MaterialPage key={id} kb={kb} material={material} />;
    }
    case "equipment": {
      const item = kb.equipmentById.get(id);
      return item && <EquipmentPage key={id} kb={kb} item={item} />;
    }
    case "products": {
      const item = kb.productsById.get(id);
      return item && <ProductPage key={id} kb={kb} item={item} />;
    }
    case "problems": {
      const problem = kb.problemsById.get(id);
      return problem && <ProblemPage key={id} kb={kb} problem={problem} />;
    }
    case "articles": {
      const guide = kb.articlesById.get(id);
      return guide && <GuidePage key={id} kb={kb} guide={guide} />;
    }
    case "glossary": {
      const term = kb.glossaryById.get(id);
      return term && <GlossaryPage key={id} kb={kb} term={term} />;
    }
  }
}

function Missing({ kind }: { kind: LibraryKind | null }) {
  return (
    <Page title={library.title}>
      <EmptyState
        // Light plays right under the surface, so the text there is as bright as it gets.
        title={library.missing.title}
        body={library.missing.body}
        action={
          <>
            <ButtonLink variant="primary" to="/library">
              {library.missing.search}
            </ButtonLink>
            {kind && (
              <ButtonLink to={libraryPath(kind)}>
                {library.missing.action(library.kinds[kind])}
              </ButtonLink>
            )}
          </>
        }
      />
    </Page>
  );
}

/** Search, lists and pages of everything the knowledge base holds. */
export default function LibraryPage() {
  const { kind: segment, id } = useParams();
  const kind = kindFrom(segment);
  // The list holds the name of a record, so its page can say it before the texts have come.
  const record = useKb(kind && id ? [kind] : NOTHING)?.get(kind ?? "species", id ?? "");
  if (segment && !kind) return <Missing kind={null} />;
  if (kind && id)
    return (
      <KbGate
        needs={OPENED[kind]}
        page={{ title: record ? nameOf(kind, titleOf(kind, record)) : library.title }}
      >
        {(kb) => pageOf(kb, kind, id) ?? <Missing kind={kind} />}
      </KbGate>
    );
  const Index = kind ? INDEXES[kind] : Home;
  return (
    // The row of kinds lies over the pages it leads to, and stays when one gives way to the next.
    <div className="relative flex grow flex-col">
      <div className="wl-arrive gutter absolute inset-x-0 top-5 z-[5] max-md:top-2">
        <KindNav current={kind} />
      </div>
      <KbGate
        needs={kind ? LISTED[kind] : undefined}
        page={{
          title: kind ? countTitle(kind, KB_COUNTS[kind]) : library.title,
          above: <KindNavRoom />,
        }}
      >
        {(kb) => <Index kb={kb} />}
      </KbGate>
    </div>
  );
}
