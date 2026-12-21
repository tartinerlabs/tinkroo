import { read3mf } from "./3mf";
import type { Mesh } from "./mesh";
import { readObj } from "./obj";
import { readStl } from "./stl";

export type { Mesh };

/** Something the Maker should look at. None of these stop an order. */
export type ModelIssue = "gaps" | "tiny" | "huge";

export type ModelCheck =
  | {
      ok: true;
      /**
       * Width × depth × height of the biggest part, in mm. Makers can lay
       * parts out or print them one at a time, so this decides the fit.
       */
      sizeMm: [number, number, number];
      /** Separate pieces (not touching each other). */
      parts: number;
      issues: ModelIssue[];
      /** The shape itself, for the 3D preview. */
      mesh: Mesh;
    }
  | {
      ok: false;
      /** unsupported: a format we can't read here, e.g. STEP. */
      reason: "unsupported" | "unreadable" | "too-large";
    };

/** Larger files are left for the Maker: reading them would freeze the page. */
export const MAX_CHECK_BYTES = 150_000_000;

/** One reader per format, picked by file extension. */
const READERS: Record<string, (bytes: Uint8Array) => Mesh> = {
  stl: readStl,
  "3mf": read3mf,
  obj: readObj,
};

/** Plain words for customers; the maker makes the final call. */
export const ISSUE_MESSAGES: Record<ModelIssue, string> = {
  gaps: "The file may have small gaps. Your Maker will check it.",
  tiny: "It looks very small. It may be saved in another unit. Your Maker will check it.",
  huge: "It looks very large. It may be saved in another unit. Your Maker will check it.",
};

/** "118 × 64 × 40 mm" */
export const formatSize = ([w, d, h]: [number, number, number]) =>
  `${[w, d, h].map((n) => (n < 10 ? Math.round(n * 10) / 10 : Math.round(n))).join(" × ")} mm`;

/**
 * Reads a model file on the customer's own device and checks it before it
 * is saved. Nothing is uploaded.
 */
export function checkModel(fileName: string, bytes: Uint8Array): ModelCheck {
  const extension = fileName.split(".").pop()?.toLowerCase() ?? "";
  const read = READERS[extension];
  if (!read) return { ok: false, reason: "unsupported" };
  if (bytes.byteLength > MAX_CHECK_BYTES)
    return { ok: false, reason: "too-large" };

  let mesh: Mesh;
  try {
    mesh = read(bytes);
  } catch {
    return { ok: false, reason: "unreadable" };
  }
  const { positions, triangles } = mesh;
  const points = positions.length / 3;
  if (triangles.length < 3 || triangles.some((i) => !(i >= 0 && i < points))) {
    return { ok: false, reason: "unreadable" };
  }

  // Gaps: in a closed surface every edge is shared by two triangles.
  const edges = new Map<number, number>();
  for (let t = 0; t < triangles.length; t += 3) {
    for (let e = 0; e < 3; e++) {
      const a = triangles[t + e];
      const b = triangles[t + ((e + 1) % 3)];
      const key = Math.min(a, b) * points + Math.max(a, b);
      edges.set(key, (edges.get(key) ?? 0) + 1);
    }
  }
  let open = 0;
  for (const n of edges.values()) if (n === 1) open++;

  // Parts: groups of triangles joined by shared corners.
  const parent = Array.from({ length: points }, (_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  };
  for (let t = 0; t < triangles.length; t += 3) {
    const a = find(triangles[t]);
    parent[find(triangles[t + 1])] = a;
    parent[find(triangles[t + 2])] = a;
  }
  // Size: the box around each part; the part with the longest side wins.
  const boxes = new Map<number, { min: number[]; max: number[] }>();
  for (const i of triangles) {
    const root = find(i);
    let box = boxes.get(root);
    if (!box) {
      box = {
        min: [Infinity, Infinity, Infinity],
        max: [-Infinity, -Infinity, -Infinity],
      };
      boxes.set(root, box);
    }
    for (let a = 0; a < 3; a++) {
      const v = positions[i * 3 + a];
      if (!Number.isFinite(v)) return { ok: false, reason: "unreadable" };
      if (v < box.min[a]) box.min[a] = v;
      if (v > box.max[a]) box.max[a] = v;
    }
  }
  let sizeMm: [number, number, number] = [0, 0, 0];
  for (const { min, max } of boxes.values()) {
    const size = [0, 1, 2].map((a) => max[a] - min[a]) as [
      number,
      number,
      number,
    ];
    if (Math.max(...size) > Math.max(...sizeMm)) sizeMm = size;
  }

  const longest = Math.max(...sizeMm);
  const issues: ModelIssue[] = [];
  if (open > 0) issues.push("gaps");
  // A part under 3 mm or over 1 m was most likely saved in metres or inches.
  if (longest < 3) issues.push("tiny");
  if (longest > 1000) issues.push("huge");

  return { ok: true, sizeMm, parts: boxes.size, issues, mesh };
}
