import { backendUrl } from "../../advisor/backend";
import { common } from "../../copy/common";
import { method } from "../../copy/method";
import { KB_PARTS } from "../../data";
import { KbGate, Page } from "../../ui";
import { CompanyChapter } from "./parts/CompanyChapter";
import { Contents } from "./parts/Contents";
import { ForecastChapter } from "./parts/ForecastChapter";
import { ResearchChapter } from "./parts/ResearchChapter";
import { StockingChapter } from "./parts/StockingChapter";

export default function MethodPage() {
  return (
    <Page title={common.pages.method.title} intro={method.summary}>
      <p className="title max-w-[38ch] text-2xl text-balance lg:text-3xl">{method.caution}</p>
      {backendUrl() && (
        <div className="mt-8 grid gap-x-16 gap-y-4 lg:grid-cols-2">
          {method.sent.map((text) => (
            <p key={text} className="max-w-[64ch]">
              {text}
            </p>
          ))}
        </div>
      )}
      <div className="mt-14 gap-x-16 lg:mt-24 lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]">
        <Contents />
        <div className="min-w-0 space-y-28 max-lg:mt-12 max-md:space-y-20">
          <KbGate>
            {(kb) => (
              <>
                <StockingChapter kb={kb} />
                <CompanyChapter kb={kb} />
                <ForecastChapter kb={kb} />
              </>
            )}
          </KbGate>
          {/* Counts the sources of every record, and is the last thing on the page. */}
          <KbGate needs={KB_PARTS}>{(kb) => <ResearchChapter kb={kb} />}</KbGate>
        </div>
      </div>
    </Page>
  );
}
