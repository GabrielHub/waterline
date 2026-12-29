import clsx from "clsx";
import { useEffect, useId, useRef, useState } from "react";
import type { KeyboardEvent, SubmitEvent } from "react";
import { useNavigate } from "react-router";
import { backendUrl } from "../advisor/backend";
import { ask as copy } from "../copy/ask";
import { askUrl, registerAskBox } from "./asking";
import { Button } from "./Button";

interface AskBoxProps {
  /** Receives the question. Without it the question opens the ask page, so the box works on any page. */
  onAsk?: (question: string) => void;
  placeholder?: string;
  /** An answer is being worked out: the button stops it, and typing the next question stays possible. */
  busy?: boolean;
  onStop?: () => void;
  /** Large, for the page that is about asking. */
  size?: "md" | "lg";
  /** Lifts the box off the 3D view. */
  floating?: boolean;
  /** Puts the cursor in the box when it appears. */
  focusOnMount?: boolean;
  className?: string;
}

const LIMIT = 600;

/** The question box. The "/" key puts the cursor here from anywhere on the page. */
export function AskBox({
  onAsk,
  placeholder = copy.box.placeholder,
  busy = false,
  onStop,
  size = "md",
  floating = false,
  focusOnMount = false,
  className,
}: AskBoxProps) {
  const navigate = useNavigate();
  const input = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState("");
  const sentId = useId();
  const sent = backendUrl() !== null;
  const question = text.trim();
  const large = size === "lg";
  const button = large ? "md:h-15 md:px-9 md:text-lg" : undefined;

  useEffect(() => (input.current ? registerAskBox(input.current) : undefined), []);

  useEffect(() => {
    if (!focusOnMount) return;
    // A dialog opens after its content mounts, and only then lets anything inside it take focus.
    const frame = requestAnimationFrame(() => input.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [focusOnMount]);

  const send = () => {
    if (busy) return;
    // Pressing Ask with nothing written shows where to write.
    if (!question) return input.current?.focus();
    setText("");
    // The on-screen keyboard would cover the answer.
    if (window.matchMedia("(pointer: coarse)").matches) input.current?.blur();
    if (onAsk) onAsk(question);
    else void navigate(askUrl(question));
  };
  const onSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    send();
  };
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    // Enter also confirms a word in Chinese and Japanese keyboards; that must not send the question.
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      send();
    } else if (event.key === "Escape") {
      event.currentTarget.blur();
    }
  };

  return (
    <div
      className={clsx(
        "group/ask flex min-w-0 gap-2",
        floating ? "flex-col-reverse" : "flex-col",
        className,
      )}
    >
      <form
        onSubmit={onSubmit}
        onClick={(event) => {
          if (event.target === event.currentTarget) input.current?.focus();
        }}
        className={clsx(
          // With large text the button goes under the question.
          "pane flex min-w-0 cursor-text flex-wrap items-end justify-end gap-2 border transition-colors duration-160",
          "has-[textarea:focus-visible]:outline-2 has-[textarea:focus-visible]:outline-offset-[-3px] has-[textarea:focus-visible]:outline-ink",
          large
            ? "rounded-[2.75rem] p-1.75 pl-6 md:p-2.75 md:pl-9"
            : "rounded-[1.75rem] p-1.25 pl-5.5",
          floating ? "border-transparent shadow-float" : "border-rim hover:border-ink",
        )}
      >
        <textarea
          ref={input}
          rows={1}
          value={text}
          maxLength={LIMIT}
          aria-label={copy.box.label}
          aria-describedby={sent ? sentId : undefined}
          aria-keyshortcuts="/"
          placeholder={placeholder}
          enterKeyHint="send"
          onChange={(event) => setText(event.target.value)}
          onKeyDown={onKeyDown}
          className={clsx(
            "field-sizing-content max-h-40 min-w-32 flex-1 resize-none self-center bg-transparent py-2 outline-none",
            large ? "title text-lg md:text-xl lg:text-2xl" : "text-lg max-md:text-base",
          )}
        />
        <kbd
          aria-hidden
          className={clsx(
            large ? "self-center" : "mb-2",
            "flex size-7 items-center justify-center rounded-full bg-water font-sans text-sm text-silt",
            "group-focus-within/ask:hidden max-md:hidden pointer-coarse:hidden",
            text && "hidden",
          )}
        >
          /
        </kbd>
        {busy && onStop ? (
          <Button onClick={onStop} className={button}>
            {copy.box.stop}
          </Button>
        ) : (
          <Button type="submit" variant="primary" busy={busy} className={button}>
            {copy.box.submit}
          </Button>
        )}
      </form>
      {sent && (
        // Over the 3D view it only takes up room while a question is being typed. It goes late, because what stands
        // above it moves then, and a click there would miss.
        <p
          id={sentId}
          className={clsx(
            "text-sm text-silt",
            floating &&
              "pane hidden rounded-md px-5 py-2.5 shadow-float transition-[display] transition-discrete duration-300 group-focus-within/ask:block",
          )}
        >
          {copy.box.sent}
        </p>
      )}
    </div>
  );
}
