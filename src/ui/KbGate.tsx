import { useRef } from "react";
import type { ComponentProps, ReactNode } from "react";
import { common } from "../copy/common";
import { loadKb, useKbState } from "../data";
import type { Kb, KbPart } from "../data";
import { Button } from "./Button";
import type { ButtonProps } from "./Button";
import { EmptyState } from "./EmptyState";
import { Page } from "./Layout";

interface KbRetryProps extends Pick<ButtonProps, "variant" | "size"> {
  needs?: readonly KbPart[];
  onLoaded?: () => void;
}

/** "Try again" for parts of the library that did not arrive. Give it the needs of the content that misses them. */
export function KbRetry({ needs, onLoaded, ...look }: KbRetryProps) {
  const { status } = useKbState(needs);
  const button = useRef<HTMLButtonElement>(null);
  // A busy button loses the keyboard focus. It is needed here again when the second try fails as well.
  const failed = () => requestAnimationFrame(() => button.current?.focus({ preventScroll: true }));
  return (
    <Button
      ref={button}
      busy={status === "loading"}
      onClick={() => void loadKb(needs).then(onLoaded, failed)}
      {...look}
    >
      {common.library.retry}
    </Button>
  );
}

interface KbGateProps {
  /** The parts of the library that the content reads. Without it, those that the rules about a tank read. */
  needs?: readonly KbPart[];
  /** The page to show while waiting. Leave it out inside a page. */
  page?: Omit<ComponentProps<typeof Page>, "children">;
  loading?: string;
  failed?: { title: string; body: string };
  children: (kb: Kb) => ReactNode;
}

/** The button that had the focus is gone. A page that opens starts at its top. */
const focusPage = () =>
  requestAnimationFrame(() => document.getElementById("main")?.focus({ preventScroll: true }));

/** Waits for the parts of the library that its content reads, and offers another try when one does not arrive. */
export function KbGate({
  needs,
  page,
  loading = common.library.loading,
  failed = common.library.failed,
  children,
}: KbGateProps) {
  const { error, kb } = useKbState(needs);
  if (kb) return children(kb);
  if (!page)
    return error ? (
      <div role="alert" className="max-w-[60ch] space-y-3">
        <p>
          {failed.title}. {failed.body}
        </p>
        <KbRetry needs={needs} size="sm" />
      </div>
    ) : (
      <p role="status" className="wl-late">
        {loading}
      </p>
    );
  return (
    <Page {...page}>
      {error ? (
        <div role="alert">
          <EmptyState
            {...failed}
            action={<KbRetry needs={needs} variant="primary" onLoaded={focusPage} />}
          />
        </div>
      ) : (
        <p role="status" className="wl-late min-h-[50dvh]">
          {loading}
        </p>
      )}
    </Page>
  );
}
