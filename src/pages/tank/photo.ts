/** "Living room tank" on 27 December becomes "living-room-tank-2026-12-27.jpg". */
function photoName(tank: string, at: Date, type: string): string {
  const words = tank
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .match(/[a-z0-9]+/g);
  const day = [at.getFullYear(), at.getMonth() + 1, at.getDate()]
    .map((part) => String(part).padStart(2, "0"))
    .join("-");
  return `${[...(words ?? ["tank"]), day].join("-")}.${type === "image/png" ? "png" : "jpg"}`;
}

/** Saves the picture in the format the simulator chose: converting it again only makes the file larger. */
export function savePhoto(picture: Blob, tank: string): void {
  const url = URL.createObjectURL(picture);
  const link = document.createElement("a");
  link.href = url;
  link.download = photoName(tank, new Date(), picture.type);
  link.click();
  // The browser reads the file after this call returns.
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
