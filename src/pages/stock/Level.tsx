import clsx from "clsx";
import { Share2 } from "lucide-react";
import { useMemo } from "react";
import type { ReactNode } from "react";
import { stockCopy } from "../../copy/stock";
import type { Kb } from "../../data";
import { plannedWaterChange } from "../../domain/chemistry";
import { waterLitres } from "../../domain/geometry";
import type { AnimalAnswer } from "../../domain/answer";
import { notReady } from "../../domain/readings";
import { FILTER_BONUS, PLANT_BONUS } from "../../domain/stocking";
import type { StockingBand, StockingResult } from "../../domain/stocking";
import type { Issue, Preferences, TankDesign } from "../../domain/types";
import { fmtWater } from "../../domain/units";
import type { WaterNow } from "../../domain/waterNow";
import {
  ANSWER,
  Button,
  LEVEL,
  PageBar,
  Phrase,
  SEVERITY,
  shareTank,
  Signed,
  TextLink,
  TONE_TEXT,
  useTitleGone,
} from "../../ui";
import { stopAbove } from "./logic/stop";
import { amountText, percentText } from "./logic/text";
import { StopMark } from "./shared/StopMark";
import { MethodPhrase } from "./TankControls";

const copy = stockCopy.level;

const BANDS = Object.keys(LEVEL) as StockingBand[];

/** What the tank would be with the animals that somebody points at. */
export interface LevelPreview {
  /** "8 neon tetras" */
  animals: string;
  result: StockingResult;
  answer: AnimalAnswer;
}

interface LevelProps {
  result: StockingResult;
  preview: LevelPreview | null;
  /** What to fix in the tank as it is. */
  issues: readonly Issue[];
  onProblems: () => void;
}

/** The level says how full the tank is. This leads to everything else that is wrong with it. */
function ProblemsButton({
  issues,
  onProblems,
  place,
}: Pick<LevelProps, "issues" | "onProblems"> & { place?: "phone" | "bar" }) {
  const [worst] = issues;
  if (!worst) return null;
  const mark = SEVERITY[worst.severity];
  const n = issues.length;
  return (
    <Button
      size="sm"
      variant={place === "bar" ? "quiet" : "secondary"}
      className={clsx(place === "bar" && "-mr-3 px-3!")}
      aria-label={copy.problems(n)}
      onClick={onProblems}
    >
      <mark.icon
        className={clsx("size-4.5 shrink-0 @max-[14rem]:hidden", TONE_TEXT[mark.tone])}
        aria-hidden
      />
      {place ? copy.toFix(n) : copy.problems(n)}
    </Button>
  );
}

/** The same answer that the library and the setup give. */
function Answer({ kind, text }: AnimalAnswer) {
  const mark = ANSWER[kind];
  return (
    <span className="text-ink">
      <mark.icon
        className={clsx("inline size-4.5 align-[-0.2em]", TONE_TEXT[mark.tone])}
        aria-hidden
      />{" "}
      {text}
    </span>
  );
}

/** The planned change never goes above half the water twice a week, which may be too little for an overstocked tank. */
const IN_BALANCE: ReadonlySet<StockingBand> = new Set(["comfortable", "moderate", "full"]);

/** The regular water change, or nothing while a bad test asks for another one first. */
function waterChangeText(design: TankDesign, kb: Kb, prefs: Preferences): string {
  if (notReady(design, kb) === "unsafe") return "";
  const { percent, everyDays } = plannedWaterChange(design, kb);
  const volume = fmtWater((waterLitres(design) * percent) / 100, prefs);
  return copy.waterChange(percentText(percent), volume, everyDays);
}

interface ExplanationProps {
  design: TankDesign;
  kb: Kb;
  prefs: Preferences;
  result: StockingResult;
}

/** What the levels mean and how this one was worked out. */
function Explanation({ design, kb, prefs, result }: ExplanationProps) {
  const { method } = result;
  const empty = result.perSpecies.length === 0;
  const band = empty ? null : result.band;
  const bonus = FILTER_BONUS[design.equipment.filterStrength] + PLANT_BONUS[design.plantLevel];
  const water = fmtWater(waterLitres(design), prefs);
  const waterChange = useMemo(() => waterChangeText(design, kb, prefs), [design, kb, prefs]);
  return (
    <div className="space-y-3">
      <dl>
        {BANDS.map((b) => {
          const { icon: Icon, tone } = LEVEL[b];
          return (
            <div
              key={b}
              aria-current={b === band || undefined}
              className={clsx("-mx-3 rounded-md px-3 py-2", b === band && "bg-water")}
            >
              <dt className="flex items-center gap-2 font-semibold">
                <Icon className={clsx("size-4.5 shrink-0", TONE_TEXT[tone])} aria-hidden />
                <span className="first-letter:uppercase">{copy.bands[b]}</span>
                <span className="ml-auto text-sm font-normal text-silt">{copy.bandRanges[b]}</span>
              </dt>
              <dd className="pl-6.5 text-sm">
                {copy.bandText[b]} {b === band && IN_BALANCE.has(b) && waterChange}
              </dd>
            </div>
          );
        })}
      </dl>
      <div className="sentence title text-lg">
        <MethodPhrase />.
      </div>
      <p>{copy.methodText[method]}</p>
      <p>
        {bonus
          ? copy.capacityText(water, copy.percent(String(Math.round(bonus * 100))))
          : copy.capacityPlain(water)}{" "}
        {copy.limit[method](amountText(result.capacityL, method, prefs))}{" "}
        {!empty && copy.load[method](amountText(result.usedL, method, prefs))}
      </p>
      <TextLink to="/method" className="inline-block max-md:py-2.5">
        {copy.methodLink}
      </TextLink>
    </div>
  );
}

interface LevelTextProps extends LevelProps, Omit<ExplanationProps, "result"> {
  water: WaterNow;
  /** Whether the mix fits and whether animals can be bought yet, while the filter is not ready. */
  mix: string | null;
  narrow: boolean;
}

/**
 * The verdict beside the floating figure: how full the tank is, or would be with the animals somebody points at. Water
 * that harms the animals now comes before that, and so does any other serious problem.
 */
export function LevelText({
  result,
  preview,
  issues,
  onProblems,
  water,
  mix,
  narrow,
  ...tank
}: LevelTextProps) {
  const now = percentText(result.percent);
  const empty = !preview && !result.perSpecies.length;
  const waterFirst = !preview && (water.state === "unsafe" || water.state === "toxic");
  const { band } = preview?.result ?? result;
  const stop = preview || waterFirst ? null : stopAbove(issues);
  const sign = waterFirst
    ? SEVERITY[water.state === "unsafe" ? "stop" : "warn"]
    : empty || preview
      ? null
      : stop
        ? SEVERITY.stop
        : LEVEL[band];
  const [before, share] = copy.used[result.method];
  let detail: ReactNode = (
    <>
      {before(now)}{" "}
      <Phrase
        label={copy.explainLabel(share)}
        className="w-120 p-6"
        sheet={copy.explain}
        panel={() => <Explanation {...tank} result={result} />}
      >
        {share}
      </Phrase>
      .
    </>
  );
  if (preview)
    detail = (
      <>
        {copy.previewWith(preview.animals)} {copy.previewFrom(now)} <Answer {...preview.answer} />
      </>
    );
  else if (waterFirst)
    detail = (
      <span className="text-ink">
        {water.detail} {water.link && <TextLink to={water.link.to}>{water.link.label}</TextLink>}.
      </span>
    );
  else if (empty) detail = copy.emptyDetail;
  const problems = (
    <ProblemsButton issues={issues} onProblems={onProblems} place={narrow ? "phone" : undefined} />
  );
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        {/* The h1, which comes after it, says it too. */}
        <p
          className={clsx(
            "title grow basis-40 first-letter:uppercase",
            // A problem is a sentence, where the level is a word.
            stop
              ? "max-w-[24ch] text-2xl max-md:text-xl"
              : "text-3xl max-lg:text-2xl max-md:text-[min(var(--text-2xl),7vw)]",
          )}
        >
          <Signed
            sign={
              sign && (
                <sign.icon
                  className={clsx("inline size-[0.75em] align-[-0.06em]", TONE_TEXT[sign.tone])}
                  aria-hidden
                />
              )
            }
          >
            {waterFirst
              ? water.headline.replace(/\.$/, "")
              : empty
                ? copy.empty
                : (stop?.title ?? copy.bands[band])}
          </Signed>
        </p>
        {narrow && problems}
      </div>
      {/* Beside the list it is tall enough for two lines, so that nothing moves while animals are being compared. */}
      <div role="status" className="mt-1.5 max-w-[60ch] text-silt max-[22rem]:text-sm lg:min-h-13">
        {detail}
      </div>
      {/* Before the first animals only the water counts. */}
      {waterFirst && water.state === "unsafe" && (
        <StopMark
          size="line"
          percent={result.percent}
          band={band}
          issues={issues}
          className="mt-1.5"
        />
      )}
      {mix && !preview && (
        <p className="mt-1.5 max-w-[60ch]">
          {mix} <TextLink to="/plan#forecast">{copy.ready}</TextLink>.
        </p>
      )}
      {!narrow && !empty && (
        <div className="mt-3 flex items-center gap-1">
          {problems}
          {/* On a phone it is in the menu of the tank. */}
          <Button
            size="sm"
            variant="quiet"
            icon={Share2}
            className="not-first:ml-0 -ml-3"
            onClick={shareTank}
          >
            {stockCopy.share}
          </Button>
        </div>
      )}
    </div>
  );
}

/** The level in one line under the header, for a phone, where the tank is out of view as well. */
export function LevelBar({ result, preview, ...problems }: LevelProps) {
  const { percent, band, perSpecies } = preview?.result ?? result;
  return (
    // With very large text there is only room for the figure and the count.
    <PageBar className="@container justify-between">
      {perSpecies.length ? (
        <StopMark
          size="line"
          percent={percent}
          band={band}
          issues={preview ? [] : problems.issues}
          className="grow basis-0"
        />
      ) : (
        <p className="font-semibold">{copy.empty}</p>
      )}
      {preview ? (
        <p className="min-w-0 truncate text-sm">{copy.previewWith(preview.animals)}</p>
      ) : (
        <ProblemsButton {...problems} place="bar" />
      )}
    </PageBar>
  );
}

/** The level under the tank, which stays in view beside the list. It comes when the large figure has gone. */
export function LevelBelow({ result, preview, ...problems }: LevelProps) {
  const shown = useTitleGone();
  const { percent, band, perSpecies } = preview?.result ?? result;
  return (
    <div
      inert={!shown}
      className={clsx(
        "mt-2 flex items-center gap-6 transition-[translate,opacity] duration-420 ease-settle",
        !shown && "translate-y-4 opacity-0",
      )}
    >
      {perSpecies.length > 0 && (
        <StopMark
          percent={percent}
          band={band}
          issues={preview ? [] : problems.issues}
          className="min-w-0"
        >
          {preview && (
            <p className="max-w-[44ch] text-ink">
              {copy.previewWith(preview.animals)} <Answer {...preview.answer} />
            </p>
          )}
        </StopMark>
      )}
      {!preview && <ProblemsButton {...problems} />}
    </div>
  );
}
