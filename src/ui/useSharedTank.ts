import { useEffect, useMemo, useState } from "react";
import { decodeDesign } from "../domain/share";
import type { TankDesign } from "../domain/types";

export const canShorten = import.meta.env.MODE === "sites";
const SHORT = /^[a-z2-9]{8,32}$/;

export async function shorten(tank: string): Promise<string> {
  const response = await fetch("/api/share", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tank }),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error("Share unavailable");
  const { code } = (await response.json()) as { code: string };
  if (typeof code !== "string" || !SHORT.test(code)) throw new Error("Invalid share code");
  return code;
}

/** Long codes are self-contained. Only a short code needs a lookup. */
export function useSharedTank(code: string) {
  const short = canShorten && SHORT.test(code);
  const local = useMemo(() => (short ? null : decodeDesign(code)), [short, code]);
  const [result, setResult] = useState<{ code: string; design: TankDesign | null }>();
  useEffect(() => {
    if (!short) return;
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]);
    async function load() {
      let design: TankDesign | null = null;
      try {
        const response = await fetch("/api/share?code=" + code, { signal });
        if (response.ok) {
          const { tank } = (await response.json()) as { tank: unknown };
          if (typeof tank === "string") design = decodeDesign(tank);
        }
      } catch {
        // Show the same recovery choices as for a damaged long code.
      }
      if (!controller.signal.aborted) setResult({ code, design });
    }
    void load();
    return () => controller.abort();
  }, [short, code]);
  return short ? (result?.code === code ? result.design : undefined) : local;
}
