import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { ask } from "../copy/ask";
import { AskBox } from "./AskBox";

const show = (): string =>
  renderToStaticMarkup(
    <MemoryRouter>
      <AskBox />
    </MemoryRouter>,
  );

describe("the question box", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("says what is sent where a backend answers, and only there", () => {
    vi.stubEnv("VITE_CONVEX_URL", "");
    expect(show()).not.toContain(ask.box.sent);
    vi.stubEnv("VITE_CONVEX_URL", "https://tank.convex.cloud");
    expect(show()).toContain(ask.box.sent);
  });
});
