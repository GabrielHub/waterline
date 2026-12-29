import { describe, expect, it } from "vite-plus/test";
import {
  CLEAR_PPM,
  FREE_AMMONIA_LIMITS,
  isTrapped,
  toxinResponse,
  unionisedFraction,
} from "./toxins";

describe("toxinResponse", () => {
  const at = (ammonia: number, nitrite = 0, ph = 7.4, tempC = 25) =>
    toxinResponse({ ammonia, nitrite, ph, tempC });

  it("asks for a quarter at any trace, and for half from 0.5 ppm", () => {
    expect(at(0)).toBeNull();
    expect(at(0.1)).toEqual({ percent: 25, trapped: false, shows: ["ammonia"] });
    expect(at(0, 0.05)).toEqual({ percent: 25, trapped: false, shows: ["nitrite"] });
    expect(at(0.25)).toEqual({ percent: 25, trapped: false, shows: ["ammonia"] });
    expect(at(0, 0.5)).toEqual({ percent: 50, trapped: false, shows: ["nitrite"] });
    expect(at(1, 0.3)?.shows).toEqual(["ammonia", "nitrite"]);
  });

  it("asks for half where even a trace of ammonia damages gills", () => {
    // 0.24 ppm at pH 8.7 and 27 °C holds more than 0.05 mg/L of the toxic form.
    expect(0.24 * unionisedFraction(8.7, 27)).toBeGreaterThanOrEqual(FREE_AMMONIA_LIMITS.harm);
    expect(at(0.24, 0, 8.7, 27)).toEqual({ percent: 50, trapped: false, shows: ["ammonia"] });
    // Between the long-term limit and the level that does damage, a quarter is enough.
    expect(0.24 * unionisedFraction(8.4, 25)).toBeGreaterThan(FREE_AMMONIA_LIMITS.watch);
    expect(at(0.24, 0, 8.4)).toMatchObject({ percent: 25, shows: ["ammonia"] });
    expect(0.24).toBeLessThan(CLEAR_PPM);
  });

  it("knows when acidic water holds a lot of ammonia", () => {
    expect(isTrapped({ ammonia: 5, ph: 6.9 })).toBe(true);
    expect(isTrapped({ ammonia: 5, ph: 7 })).toBe(false);
    expect(isTrapped({ ammonia: 4.9, ph: 6 })).toBe(false);
    expect(at(6, 0, 6.4)).toMatchObject({ percent: 50, trapped: true });
  });
});
