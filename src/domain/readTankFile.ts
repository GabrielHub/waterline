import { z } from "zod";
import { dayNumber } from "./days";
import { newId } from "./defaults";
import { waterLitres } from "./geometry";
import type { TankDesign } from "./types";

const num = z.number();
const size = num.positive().max(1000);
const count = z.number().int().min(0).max(5000);
const text = z.string().max(2000);
/** Pages that count days or write a date out cannot do either with anything else. */
const date = text.refine((at) => Number.isFinite(dayNumber(at)));

/** Mirrors TankDesign. The annotation makes the compiler complain when the two drift apart. */
const Design: z.ZodType<TankDesign> = z
  .object({
    version: z.literal(1),
    id: text,
    name: z.string().min(1).max(200),
    status: z.enum(["planning", "cycling", "running"]),
    startedAt: date.nullable(),
    updatedAt: date,
    tank: z.object({
      shape: z.enum(["rectangle", "cube"]),
      lengthCm: size,
      widthCm: size,
      heightCm: size,
      waterGapCm: num.min(0).max(100),
      glass: z.enum(["standard", "low-iron", "acrylic"]),
      frame: z.enum(["rimless", "black", "brass", "oak"]),
      lid: z.boolean(),
    }),
    water: z.object({
      tempC: num,
      ph: num,
      gh: num,
      kh: num,
      tapNitrate: num,
      tapTreatment: z.enum(["chlorine", "chloramine", "none", "unknown"]),
      source: z.enum(["measured", "estimated"]),
      measured: z.array(z.enum(["ph", "gh", "kh"])).optional(),
      beforeTests: z
        .partialRecord(z.enum(["ph", "gh", "kh"]), z.object({ value: num, measured: z.boolean() }))
        .optional(),
    }),
    substrateId: text,
    equipment: z.object({
      filterId: text.nullable(),
      filterType: z.enum(["sponge", "hob", "internal", "canister", "matten", "sump", "none"]),
      turnover: num,
      filterStrength: z.enum(["standard", "heavy", "very-heavy"]),
      heater: z.boolean(),
      heaterWatts: num.optional(),
      airStone: z.boolean(),
      co2: z.enum(["none", "liquid", "injected"]),
      lightLevel: z.enum(["low", "medium", "high"]),
      lightHours: num,
    }),
    plantLevel: z.enum(["none", "light", "moderate", "heavy"]),
    livestock: z
      .array(
        z.object({ speciesId: text, count, variety: text.optional(), addedAt: date.optional() }),
      )
      .max(500),
    plants: z.array(z.object({ plantId: text, count })).max(500),
    goals: z.object({
      experience: z.enum(["new", "some", "seasoned"]),
      activity: num,
      minutesPerWeek: num,
      budgetUsd: num,
      monthlyUsd: num,
      style: z.enum(["nature", "iwagumi", "dutch", "jungle", "biotope", "classical", "bare"]),
      interests: z.array(text).max(100),
      room: z.enum(["living", "bedroom", "office", "kids", "other"]),
    }),
    scene: z.object({
      roomId: text,
      time: z.enum(["day", "evening", "night"]),
      stand: z.object({
        style: z.enum(["cabinet", "antique", "frame", "plinth"]),
        material: text,
        accent: text,
      }),
      background: z.object({
        type: z.enum(["clear", "black", "white", "frosted", "blue-gradient", "material"]),
        material: text.optional(),
      }),
      substrate: z.object({
        asset: text,
        frontCm: num,
        backCm: num,
        sculpt: z.array(num).max(512),
      }),
      lamp: z.object({
        style: z.enum(["slim", "wood", "pendant-brass", "pendant-black"]),
        intensity: num,
        kelvin: num,
      }),
      tannins: num,
      items: z
        .array(
          z.object({
            id: text,
            kind: z.enum(["plant", "hardscape", "decor", "equipment"]),
            asset: text,
            x: num,
            y: num,
            z: num,
            rotY: num,
            tiltX: num,
            tiltZ: num,
            scale: num,
            seed: num,
            plantId: text.optional(),
          }),
        )
        .max(1000),
    }),
    tests: z
      .array(
        z.object({
          id: text,
          at: date,
          tempC: num.optional(),
          ph: num.optional(),
          ammonia: num.optional(),
          nitrite: num.optional(),
          nitrate: num.optional(),
          gh: num.optional(),
          kh: num.optional(),
          note: text.optional(),
        }),
      )
      .max(5000),
    tasksDone: z.record(text, date),
    stockingMethod: z.enum(["bioload", "inch-per-gallon", "cm-per-litre"]),
    costs: z
      .object({
        owned: z.array(text).max(100),
        roomTempC: num,
        pricePerKwh: num,
        kit: text.optional(),
      })
      .optional(),
    watching: z
      .array(z.object({ id: text, severity: z.enum(["stop", "warn", "note"]) }))
      .max(100)
      .optional(),
    diary: z
      .array(
        z.object({
          id: text,
          at: date,
          kind: z.enum(["note", "death", "arrival", "treatment", "algae"]),
          text,
        }),
      )
      .max(5000)
      .optional(),
  })
  // The measures can be fine one by one and still leave no room for water.
  .refine((design) => waterLitres(design) > 0);

const TankFile = z.object({ app: z.literal("waterline"), design: Design });

/** The tank in a file, under a new id so that it never replaces one that is already here. Null when it is not one. */
export function fromFile(json: string): TankDesign | null {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return null;
  }
  const parsed = TankFile.safeParse(raw);
  return parsed.success ? { ...parsed.data.design, id: newId() } : null;
}
