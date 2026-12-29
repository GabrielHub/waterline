/** Tool inputs as address parameters. Metric values, so a link reads correctly in anyone's units. */

export interface Param<T> {
  /** Null when the text is not a value this input accepts. */
  read(text: string): T | null;
  write(value: T): string;
}

/** One parameter for each input of a tool. */
export type Spec<V extends object> = { [K in keyof V]: Param<V[K]> };

export const number = (min: number, max: number): Param<number> => ({
  read(text) {
    const value = text.trim() === "" ? Number.NaN : Number(text);
    return value >= min && value <= max ? value : null;
  },
  write: (value) => String(Math.round(value * 1e4) / 1e4),
});

export const oneOf = <const T extends string>(options: readonly T[]): Param<T> => ({
  read: (text) => options.find((option) => option === text) ?? null,
  write: (value) => value,
});

export const flag: Param<boolean> = {
  read: (text) => (text === "1" ? true : text === "0" ? false : null),
  write: (value) => (value ? "1" : "0"),
};

/** The id of a knowledge base record. Whether it exists is checked where it is used. */
export const recordId: Param<string> = {
  read: (text) => (/^[a-z0-9]+(-[a-z0-9]+)*$/.test(text) ? text : null),
  write: (value) => value,
};

/** Missing and broken parameters fall back to the defaults one by one. */
export function readParams<V extends object>(
  spec: Spec<V>,
  search: URLSearchParams,
  defaults: NoInfer<V>,
): V {
  const values: V = { ...defaults };
  for (const key in spec) {
    const text = search.get(key);
    const value = text === null ? null : spec[key].read(text);
    if (value !== null) values[key] = value;
  }
  return values;
}

/** Names the inputs that nobody has filled in yet, so an example does not come back from the address as a reading. */
const ASSUMED = "assumed";

export const readAssumed = (search: URLSearchParams): string[] =>
  search.get(ASSUMED)?.split(".") ?? [];

/** Every value, not only the changed ones: the defaults of the person who opens the link are different. */
export function writeParams<V extends object>(
  spec: Spec<V>,
  values: NoInfer<V>,
  assumed: readonly (keyof V)[] = [],
): string {
  const search = new URLSearchParams();
  for (const key in spec) search.set(key, spec[key].write(values[key]));
  if (assumed.length) search.set(ASSUMED, assumed.join("."));
  return search.toString();
}
