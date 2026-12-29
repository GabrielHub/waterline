const TAU = Math.PI * 2;

export const clamp = (v: number, low: number, high: number): number =>
  v < low ? low : v > high ? high : v;
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
/** Share of the way to a target covered in dt when easing with the given time constant. */
export const ease = (dt: number, seconds: number): number => 1 - Math.exp(-dt / seconds);
/** Angle brought into -PI..PI. */
export const wrap = (a: number): number => a - TAU * Math.round(a / TAU);

// Math.hypot guards against overflow that cannot happen in a fish tank and is many times slower.
export const length2 = (x: number, y: number): number => Math.sqrt(x * x + y * y);
export const length3 = (x: number, y: number, z: number): number =>
  Math.sqrt(x * x + y * y + z * z);
