/** The Sites Worker is same-origin. A normal build keeps every question on the device. */
export function backendUrl(): string | null {
  return import.meta.env.VITE_CLAUDE === "true" ? "/api" : null;
}
