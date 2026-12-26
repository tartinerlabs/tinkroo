/**
 * What every format reader returns: points in mm (x, y, z triples) and
 * triangles as indexes into those points (a, b, c triples). OBJ and 3MF files
 * can list a place more than once, so `joinOpenPoints` runs before the checks.
 */
export type Mesh = { positions: number[]; triangles: number[] };

/**
 * Builds a mesh from loose triangles (STL stores each corner again), joining
 * corners that sit in the same place to within 0.0001 mm.
 */
export class MeshBuilder {
  readonly positions: number[] = [];
  readonly triangles: number[] = [];
  private readonly index = new Map<string, number>();

  point(x: number, y: number, z: number) {
    const key = `${Math.round(x * 1e4)},${Math.round(y * 1e4)},${Math.round(z * 1e4)}`;
    let i = this.index.get(key);
    if (i === undefined) {
      i = this.positions.length / 3;
      this.index.set(key, i);
      this.positions.push(x, y, z);
    }
    return i;
  }

  mesh(): Mesh {
    return { positions: this.positions, triangles: this.triangles };
  }
}

/** Edges used by only one triangle, as `a * points + b` with a below b. */
export function openEdges({ positions, triangles }: Mesh): number[] {
  const points = positions.length / 3;
  const edges = new Map<number, number>();
  for (let t = 0; t < triangles.length; t += 3) {
    for (let e = 0; e < 3; e++) {
      const a = triangles[t + e];
      const b = triangles[t + ((e + 1) % 3)];
      const key = Math.min(a, b) * points + Math.max(a, b);
      edges.set(key, (edges.get(key) ?? 0) + 1);
    }
  }
  const open: number[] = [];
  for (const [key, n] of edges) if (n === 1) open.push(key);
  return open;
}

/**
 * Some OBJ and 3MF files store each corner again for every face, which looks
 * like gaps. Points on open edges that sit in the same place become one point,
 * by the same rule as STL. Closed surfaces have no open edges, so they stay as
 * they are, even where two of them touch. Returns whether anything was joined.
 */
export function joinOpenPoints(mesh: Mesh, open: number[]): boolean {
  const { positions, triangles } = mesh;
  const points = positions.length / 3;
  const builder = new MeshBuilder();
  /** The first point at each place, by its index in the builder. */
  const first: number[] = [];
  const joined = new Map<number, number>();
  const visit = (i: number) => {
    const place = builder.point(
      positions[i * 3],
      positions[i * 3 + 1],
      positions[i * 3 + 2],
    );
    first[place] ??= i;
    if (first[place] !== i) joined.set(i, first[place]);
  };
  for (const key of open) {
    visit(Math.floor(key / points));
    visit(key % points);
  }
  if (joined.size === 0) return false;
  for (let t = 0; t < triangles.length; t++) {
    triangles[t] = joined.get(triangles[t]) ?? triangles[t];
  }
  return true;
}
