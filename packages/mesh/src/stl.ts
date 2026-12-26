import { strFromU8 } from "fflate";
import { type Mesh, MeshBuilder } from "./mesh";

/** Binary or text STL. STL has no units; mm is the convention. */
export function readStl(bytes: Uint8Array): Mesh {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = bytes.byteLength >= 84 ? view.getUint32(80, true) : -1;
  const builder = new MeshBuilder();

  // Binary files can also start with "solid", so the length decides.
  if (count >= 0 && 84 + count * 50 === bytes.byteLength) {
    for (let t = 0; t < count; t++) {
      const at = 84 + t * 50 + 12; // skip the normal
      for (let c = 0; c < 3; c++) {
        const o = at + c * 12;
        builder.triangles.push(
          builder.point(
            view.getFloat32(o, true),
            view.getFloat32(o + 4, true),
            view.getFloat32(o + 8, true),
          ),
        );
      }
    }
    return builder.mesh();
  }

  const text = strFromU8(bytes);
  const vertex = /vertex\s+(\S+)\s+(\S+)\s+(\S+)/g;
  const { triangles } = builder;
  for (const m of text.matchAll(vertex)) {
    triangles.push(builder.point(Number(m[1]), Number(m[2]), Number(m[3])));
  }
  // Only whole triangles count.
  triangles.length -= triangles.length % 3;
  return builder.mesh();
}
