/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";
import type * as ask from "../ask.js";
import type * as crons from "../crons.js";
import type * as http from "../http.js";
import type * as lib_desk from "../lib/desk.js";
import type * as lib_prompt from "../lib/prompt.js";
import type * as lib_toolkit from "../lib/toolkit.js";
import type * as lib_tools from "../lib/tools.js";
import type * as lib_web from "../lib/web.js";
import type * as library from "../library.js";
import type * as limits from "../limits.js";
import type * as shares from "../shares.js";

/**
 * A utility for referencing Convex functions in your app's API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
declare const fullApi: ApiFromModules<{
  ask: typeof ask;
  crons: typeof crons;
  http: typeof http;
  "lib/desk": typeof lib_desk;
  "lib/prompt": typeof lib_prompt;
  "lib/toolkit": typeof lib_toolkit;
  "lib/tools": typeof lib_tools;
  "lib/web": typeof lib_web;
  library: typeof library;
  limits: typeof limits;
  shares: typeof shares;
}>;
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;
