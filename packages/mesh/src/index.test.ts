import { strToU8, zipSync } from "fflate";
import { expect, test } from "vitest";
import { checkModel, formatSize, MAX_CHECK_BYTES } from "./index";

type Point = [number, number, number];
type Triangle = [Point, Point, Point];

// A box's 8 corners as x, y, z with 0 for near and 1 for far, and its 6 sides
const CORNERS: Point[] = [
  [0, 0, 0],
  [1, 0, 0],
  [1, 1, 0],
  [0, 1, 0],
  [0, 0, 1],
  [1, 0, 1],
  [1, 1, 1],
  [0, 1, 1],
];
const SIDES = [
  [0, 3, 2, 1],
  [4, 5, 6, 7],
  [0, 1, 5, 4],
  [1, 2, 6, 5],
  [2, 3, 7, 6],
  [3, 0, 4, 7],
];
const FACES = SIDES.flatMap(([a, b, c, d]) => [
  [a, b, c],
  [a, c, d],
]);

/** A closed box of 12 triangles, `x` mm along from the origin. */
const box = ([w, d, h]: Point, x = 0) =>
  FACES.map(
    (face) =>
      face.map((i) => {
        const [cx, cy, cz] = CORNERS[i];
        return [x + cx * w, cy * d, cz * h];
      }) as Triangle,
  );

function binaryStl(triangles: Triangle[]) {
  const bytes = new Uint8Array(84 + triangles.length * 50);
  // Some programs start binary files with "solid" too
  bytes.set(strToU8("solid box"));
  const view = new DataView(bytes.buffer);
  view.setUint32(80, triangles.length, true);
  triangles.forEach((triangle, t) => {
    triangle.flat().forEach((n, i) => {
      view.setFloat32(84 + t * 50 + 12 + i * 4, n, true);
    });
  });
  return bytes;
}

const textStl = (triangles: Triangle[]) =>
  strToU8(
    `solid box\n${triangles
      .map(
        (triangle) =>
          `facet normal 0 0 0\nouter loop\n${triangle
            .map((p) => `vertex ${p.join(" ")}`)
            .join("\n")}\nendloop\nendfacet`,
      )
      .join("\n")}\nendsolid box`,
  );

/** A 10 mm cube as 3MF object 1. */
const CUBE_OBJECT = `<object id="1"><mesh><vertices>${CORNERS.map(
  ([x, y, z]) => `<vertex x="${x * 10}" y="${y * 10}" z="${z * 10}"/>`,
).join("")}</vertices><triangles>${FACES.map(
  ([a, b, c]) => `<triangle v1="${a}" v2="${b}" v3="${c}"/>`,
).join("")}</triangles></mesh></object>`;

const model = (resources: string, build: string, unit = "millimeter") =>
  strToU8(
    `<?xml version="1.0"?><model unit="${unit}"><resources>${resources}</resources><build>${build}</build></model>`,
  );

test("a binary STL box is measured, closed and in one part", () => {
  const check = checkModel("Box.STL", binaryStl(box([118, 64, 40])));
  expect(check).toMatchObject({
    ok: true,
    sizeMm: [118, 64, 40],
    parts: 1,
    issues: [],
  });
  // Corners in the same place are joined: 8, not 3 for each triangle
  expect(check.ok && check.mesh.positions).toHaveLength(8 * 3);
  expect(check.ok && check.mesh.triangles).toHaveLength(12 * 3);
});

test("a text STL reads the same as a binary one", () => {
  const triangles = box([118, 64, 40]);
  expect(checkModel("box.stl", textStl(triangles))).toEqual(
    checkModel("box.stl", binaryStl(triangles)),
  );
});

test("a missing triangle is a gap", () => {
  expect(
    checkModel("box.stl", binaryStl(box([20, 20, 20]).slice(1))),
  ).toMatchObject({ ok: true, sizeMm: [20, 20, 20], issues: ["gaps"] });
});

test("two closed boxes that meet along an edge have no gap", () => {
  const cube = box([10, 10, 10]);
  const diagonal = cube.map(
    (triangle) => triangle.map(([x, y, z]) => [x + 10, y + 10, z]) as Triangle,
  );
  expect(
    checkModel("two.stl", binaryStl([...cube, ...diagonal])),
  ).toMatchObject({ ok: true, sizeMm: [20, 20, 10], issues: [] });
});

test("a thin wall keeps its thickness", () => {
  expect(checkModel("wall.stl", binaryStl(box([20, 20, 0.25])))).toMatchObject({
    ok: true,
    sizeMm: [20, 20, 0.25],
    parts: 1,
    issues: [],
  });
});

test("a text STL cut off inside a triangle keeps the whole ones", () => {
  const cut = strToU8(
    "vertex 0 0 0\nvertex 40 0 0\nvertex 0 30 0\nvertex 9 9 9",
  );
  const check = checkModel("cut.stl", cut);
  expect(check).toMatchObject({ ok: true, sizeMm: [40, 30, 0], parts: 1 });
  expect(check.ok && check.mesh.triangles).toHaveLength(3);
});

test("a large text STL is read", () => {
  // Just over 40,000 triangles: a row of separate cubes
  const triangles = Array.from({ length: 3334 }, (_, i) =>
    box([10, 10, 10], i * 20),
  ).flat();
  const check = checkModel("large.stl", textStl(triangles));
  if (!check.ok) throw new Error(check.reason);
  expect(check.mesh.triangles.length).toBe(triangles.length * 3);
  expect(check.sizeMm).toEqual([10, 10, 10]);
  expect(check.parts).toBe(3334);
  expect(check.issues).toEqual([]);
});

test("a single triangle is one part", () => {
  const triangle: Triangle = [
    [0, 0, 0],
    [40, 0, 0],
    [0, 30, 0],
  ];
  expect(checkModel("flat.stl", binaryStl([triangle]))).toMatchObject({
    ok: true,
    sizeMm: [40, 30, 0],
    parts: 1,
    issues: ["gaps"],
  });
});

test("separate parts are counted, and the longest one gives the size", () => {
  const file = binaryStl([
    ...box([50, 10, 10], 100),
    ...box([30, 30, 30]),
    ...box([5, 5, 5], 200),
  ]);
  expect(checkModel("parts.stl", file)).toMatchObject({
    ok: true,
    sizeMm: [50, 10, 10],
    parts: 3,
    issues: [],
  });
});

test.each([
  { longest: 2.5, issues: ["tiny"] },
  { longest: 3, issues: [] },
  { longest: 1000, issues: [] },
  { longest: 1001, issues: ["huge"] },
])("a $longest mm model has issues $issues", ({ longest, issues }) => {
  expect(checkModel("box.stl", binaryStl(box([1, longest, 1])))).toMatchObject({
    ok: true,
    issues,
  });
});

test("an OBJ file's four-sided faces become two triangles each", () => {
  const points = CORNERS.map((p) => `v ${p.map((n) => n * 10).join(" ")}`);
  const faces = SIDES.map(
    (side) => `f ${side.map((i) => `${i + 1}/1/1`).join(" ")}`,
  );
  const check = checkModel(
    "cube.obj",
    strToU8(["# cube", ...points, ...faces].join("\r\n")),
  );
  expect(check).toMatchObject({
    ok: true,
    sizeMm: [10, 10, 10],
    parts: 1,
    issues: [],
  });
  expect(check.ok && check.mesh.triangles).toHaveLength(12 * 3);
});

test("an OBJ face can count back from the last point", () => {
  const points = CORNERS.map((p) => `v ${p.map((n) => n * 10).join(" ")}`);
  const faces = SIDES.map((side) => `f ${side.map((i) => i - 8).join(" ")}`);
  expect(
    checkModel("cube.obj", strToU8([...points, ...faces].join("\n"))),
  ).toMatchObject({ ok: true, sizeMm: [10, 10, 10], parts: 1, issues: [] });
});

/** An OBJ file that lists every corner again for each triangle. */
const looseObj = (triangles: Triangle[]) =>
  strToU8(
    [
      ...triangles.flat().map((p) => `v ${p.join(" ")}`),
      ...triangles.map((_, t) => `f ${t * 3 + 1} ${t * 3 + 2} ${t * 3 + 3}`),
    ].join("\n"),
  );

/** The same box in an OBJ file, with 8 shared corners for each one. */
const sharedObj = (boxes: { at: number; triangles?: number }[]) =>
  strToU8(
    [
      ...boxes.flatMap(({ at }) =>
        CORNERS.map(([x, y, z]) => `v ${at + x * 10} ${y * 10} ${z * 10}`),
      ),
      ...boxes.flatMap(({ triangles }, b) =>
        FACES.slice(0, triangles).map(
          (face) => `f ${face.map((i) => b * 8 + i + 1).join(" ")}`,
        ),
      ),
    ].join("\n"),
  );

test("an OBJ file that repeats its corners is one closed part", () => {
  expect(checkModel("cube.obj", looseObj(box([10, 10, 10])))).toMatchObject({
    ok: true,
    sizeMm: [10, 10, 10],
    parts: 1,
    issues: [],
  });
});

test("a missing triangle is still a gap when corners repeat", () => {
  expect(
    checkModel("cube.obj", looseObj(box([10, 10, 10]).slice(1))),
  ).toMatchObject({
    ok: true,
    sizeMm: [10, 10, 10],
    parts: 1,
    issues: ["gaps"],
  });
});

test("closed parts that touch stay separate, also beside one with a gap", () => {
  const touching = [{ at: 0 }, { at: 10 }];
  expect(checkModel("two.obj", sharedObj(touching))).toMatchObject({
    ok: true,
    sizeMm: [10, 10, 10],
    parts: 2,
    issues: [],
  });
  expect(
    checkModel(
      "three.obj",
      sharedObj([...touching, { at: 20, triangles: 11 }]),
    ),
  ).toMatchObject({
    ok: true,
    sizeMm: [10, 10, 10],
    parts: 3,
    issues: ["gaps"],
  });
});

test("a 3MF object that repeats its corners is one closed part", () => {
  const triangles = box([10, 10, 10]);
  const object = `<object id="1"><mesh><vertices>${triangles
    .flat()
    .map(([x, y, z]) => `<vertex x="${x}" y="${y}" z="${z}"/>`)
    .join("")}</vertices><triangles>${triangles
    .map(
      (_, t) => `<triangle v1="${t * 3}" v2="${t * 3 + 1}" v3="${t * 3 + 2}"/>`,
    )
    .join("")}</triangles></mesh></object>`;
  // Turned 30 degrees, so the corners aren't at round numbers
  const turned =
    '<item objectid="1" transform="0.866 0.5 0 -0.5 0.866 0 0 0 1 7 0 0"/>';
  expect(
    checkModel(
      "cube.3mf",
      zipSync({ "3D/3dmodel.model": model(object, turned) }),
    ),
  ).toMatchObject({ ok: true, parts: 1, issues: [] });
  expect(
    checkModel(
      "cube.3mf",
      zipSync({
        "3D/3dmodel.model": model(object, '<item objectid="1"/>'),
      }),
    ),
  ).toMatchObject({ ok: true, sizeMm: [10, 10, 10], parts: 1, issues: [] });
});

test.each([
  ["millimeter", 10],
  ["centimeter", 100],
  ["inch", 254],
])("a 3MF file in %ss is measured in mm", (unit, mm) => {
  const check = checkModel(
    "cube.3mf",
    zipSync({
      "3D/3dmodel.model": model(CUBE_OBJECT, '<item objectid="1"/>', unit),
    }),
  );
  if (!check.ok) throw new Error(check.reason);
  for (const side of check.sizeMm) expect(side).toBeCloseTo(mm);
  expect(check).toMatchObject({ parts: 1, issues: [] });
});

test("a 3MF object is placed as often, as big and as turned as the plate says", () => {
  const build = [
    '<item objectid="1"/>',
    // Twice as wide, then moved 100 mm along
    '<item objectid="1" transform="2 0 0 0 1 0 0 0 1 100 0 0"/>',
  ].join("");
  expect(
    checkModel(
      "two.3mf",
      zipSync({ "3D/3dmodel.model": model(CUBE_OBJECT, build) }),
    ),
  ).toMatchObject({ ok: true, sizeMm: [20, 10, 10], parts: 2, issues: [] });
});

test("a 3MF project with its objects in separate files is put together", () => {
  // The part is made 3 times taller, then the plate turns it on its side
  const root = model(
    '<object id="5"><components><component p:path="/3D/Objects/cube.model" objectid="1" transform="1 0 0 0 1 0 0 0 3 0 0 0"/></components></object>',
    '<item objectid="5" transform="0 0 1 0 1 0 -1 0 0 0 0 0"/>',
  );
  expect(
    checkModel(
      "project.3mf",
      zipSync({
        "3D/3dmodel.model": root,
        "3D/Objects/cube.model": model(CUBE_OBJECT, ""),
      }),
    ),
  ).toMatchObject({ ok: true, sizeMm: [30, 10, 10], parts: 1, issues: [] });
});

test("moves in a 3MF file are in its own unit too", () => {
  // The part moves 20 cm in its object, and the object 5 cm on the plate
  const file = model(
    `${CUBE_OBJECT}<object id="5"><components><component objectid="1" transform="1 0 0 0 1 0 0 0 1 20 0 0"/></components></object>`,
    '<item objectid="5" transform="1 0 0 0 1 0 0 0 1 5 0 0"/>',
    "centimeter",
  );
  const check = checkModel("moved.3mf", zipSync({ "3D/3dmodel.model": file }));
  if (!check.ok) throw new Error(check.reason);
  const xs = check.mesh.positions.filter((_, i) => i % 3 === 0);
  expect([Math.min(...xs), Math.max(...xs)]).toEqual([250, 350]);
});

test.each([
  ["bracket.step", "unsupported"],
  ["bracket", "unsupported"],
  ["empty.stl", "unreadable"],
  ["empty.obj", "unreadable"],
  ["empty.3mf", "unreadable"],
])("%s with nothing in it is %s", (fileName, reason) => {
  expect(checkModel(fileName, new Uint8Array())).toEqual({ ok: false, reason });
});

test("broken points or faces are unreadable, not a wrong size", () => {
  const unreadable = { ok: false, reason: "unreadable" };
  const points = "v 0 0 0\nv 10 0 0\nv 0 10 0\n";
  expect(checkModel("a.obj", strToU8(`${points}f 1 2 9`))).toEqual(unreadable);
  expect(checkModel("a.obj", strToU8(`${points}v 1 x 1\nf 1 2 4`))).toEqual(
    unreadable,
  );
  expect(
    checkModel("a.3mf", zipSync({ "notes.txt": strToU8("no model") })),
  ).toEqual(unreadable);
});

test("a file too large to read on a phone is left for the Maker", () => {
  expect(checkModel("big.stl", new Uint8Array(MAX_CHECK_BYTES + 1))).toEqual({
    ok: false,
    reason: "too-large",
  });
});

test("sizes are shown in whole mm, or a tenth when small", () => {
  expect(formatSize([118.4, 63.6, 9.96])).toBe("118 × 64 × 10 mm");
  expect(formatSize([2.54, 0.4, 40])).toBe("2.5 × 0.4 × 40 mm");
});
