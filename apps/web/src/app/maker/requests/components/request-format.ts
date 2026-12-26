import type { MaterialId, Request } from "@web/lib/data/types";

export const MATERIAL_NAME: Record<MaterialId, string> = {
  pla: "PLA",
  petg: "PETG",
  tpu: "TPU",
  abs: "ABS",
  asa: "ASA",
  "pa-cf": "PA-CF",
};

/** "3 models", "1 piece" */
export const plural = (n: number, word: string) =>
  `${n} ${word}${n === 1 ? "" : "s"}`;

/** "PLA · Grey · ×4" for one model, "3 models · 9 pieces · PLA and PETG" for several. */
export function requestSpec(r: Pick<Request, "lines" | "models" | "pieces">) {
  if (r.models === 1) {
    const [line] = r.lines;
    return `${MATERIAL_NAME[line.material]} · ${line.colour.name} · ×${line.quantity}`;
  }
  const materials = [...new Set(r.lines.map((l) => MATERIAL_NAME[l.material]))];
  const list =
    materials.length > 1
      ? `${materials.slice(0, -1).join(", ")} and ${materials.at(-1)}`
      : materials[0];
  return `${plural(r.models, "model")} · ${plural(r.pieces, "piece")} · ${list}`;
}

/** "Sent to you and 2 others" */
export function sentTo(otherOwners: number) {
  return otherOwners === 0
    ? "Sent to you only"
    : `Sent to you and ${plural(otherOwners, "other")}`;
}

/** "Expires in 21 h"; soon when under 12 h. `now` comes from the server so both renders agree. */
export function expiresIn(expiresAt: string, now: number) {
  const minutes = Math.max(
    0,
    Math.floor((Date.parse(expiresAt) - now) / 60_000),
  );
  const text =
    minutes >= 60
      ? `Expires in ${Math.floor(minutes / 60)} h`
      : `Expires in ${minutes} min`;
  return { text, soon: minutes < 12 * 60 };
}

/** "Wednesday" for a YYYY-MM-DD date in Singapore. */
export function weekday(isoDate: string) {
  return new Intl.DateTimeFormat("en-SG", {
    weekday: "long",
    timeZone: "Asia/Singapore",
  }).format(new Date(`${isoDate}T12:00:00+08:00`));
}
