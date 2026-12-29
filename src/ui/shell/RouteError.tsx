import { isRouteErrorResponse, useRouteError } from "react-router";
import { common } from "../../copy/common";
import { Button, ButtonLink } from "../Button";
import { usePageTitle } from "../hooks";
import { Page } from "../Layout";

function describe(error: unknown): string {
  if (isRouteErrorResponse(error)) return `${error.status} ${error.statusText}`;
  return error instanceof Error ? (error.stack ?? error.message) : String(error);
}

/** A page file that could not be fetched: offline, or a new version was published meanwhile. */
const isLoadError = (error: unknown) =>
  error instanceof Error &&
  /dynamically imported module|importing a module|failed to fetch|preload/i.test(error.message);

/** Replaces only the page when used inside the shell, or the whole screen when the shell itself failed. */
export function RouteError({ standalone = false }: { standalone?: boolean }) {
  const error = useRouteError();
  const copy = common.errors;
  const title = isLoadError(error) ? copy.loadTitle : copy.pageTitle;
  usePageTitle(title);
  return (
    <div
      role="alert"
      className={
        standalone
          ? "air gutter flex min-h-dvh flex-col justify-center py-20"
          : "gutter flex grow flex-col justify-center py-20"
      }
    >
      <h1 className="text-4xl max-md:text-3xl">{title}</h1>
      <p className="mt-4 max-w-[60ch] text-lg text-silt">
        {isLoadError(error) ? copy.loadBody : copy.pageBody}
      </p>
      <div className="mt-6 flex flex-wrap gap-2">
        <Button variant="primary" onClick={() => window.location.reload()}>
          {copy.reload}
        </Button>
        <ButtonLink to="/" reloadDocument>
          {copy.home}
        </ButtonLink>
      </div>
      <details className="mt-8 text-sm text-silt">
        <summary>{copy.details}</summary>
        <pre className="mt-2 max-h-60 max-w-full overflow-auto font-sans text-xs whitespace-pre-wrap">
          {describe(error)}
        </pre>
      </details>
    </div>
  );
}

export function NotFound() {
  const copy = common.errors;
  return (
    // Gone under, the only title that is.
    <Page title={copy.notFoundTitle} sink={1.18}>
      <p className="max-w-[60ch] pt-[clamp(1rem,9vw,8.5rem)] text-lg">{copy.notFoundBody}</p>
      <ButtonLink to="/" variant="primary" className="mt-6">
        {copy.home}
      </ButtonLink>
    </Page>
  );
}
