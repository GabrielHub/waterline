import { z } from "zod";

/**
 * What the app and the optional backend say to each other. The app imports only the types, which keeps the
 * checks out of its bundle. The backend checks everything it receives.
 */

const reading = z.number().min(0).max(10_000).optional();

const waterTest = z.object({
  id: z.string().max(40),
  at: z.string().max(40),
  tempC: reading,
  ph: reading,
  ammonia: reading,
  nitrite: reading,
  nitrate: reading,
  gh: reading,
  kh: reading,
});

/** A tank as it travels: the code from src/domain/share.ts, and the parts that code leaves out. */
export const deskRequest = z.object({
  tank: z.string().min(1).max(20_000),
  tests: z.array(waterTest).max(5),
  costs: z
    .object({
      owned: z.array(z.string().max(80)).max(100),
      roomTempC: z.number().min(-20).max(50),
      pricePerKwh: z.number().min(0).max(10),
      kit: z.string().max(80).optional(),
    })
    .optional(),
  prefs: z.object({
    volume: z.enum(["L", "gal"]),
    length: z.enum(["cm", "in"]),
    temp: z.enum(["C", "F"]),
    currency: z.literal("USD"),
  }),
});

export const askRequest = deskRequest.extend({
  question: z.string().trim().min(1).max(600),
  /** Earlier questions with their answers as plain text, oldest first. */
  history: z
    .array(z.object({ question: z.string().max(600), answer: z.string().max(4000) }))
    .max(4),
});

export type DeskRequest = z.infer<typeof deskRequest>;
export type AskRequest = z.infer<typeof askRequest>;

/** The answer to POST /ask is one of these per line. */
export type AskEvent =
  | { type: "text"; text: string }
  /** Claude went on to look something up, so what it wrote so far was not the answer. */
  | { type: "clear" }
  /** `read` lists the records Claude was shown, as "species/betta". */
  | { type: "done"; read: string[] }
  | { type: "failed" };

/** The answer to GET /status. */
export interface BackendStatus {
  /** True when a key for the Claude API is set. */
  ask: boolean;
}
