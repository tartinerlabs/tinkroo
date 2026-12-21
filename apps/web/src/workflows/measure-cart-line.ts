/**
 * Measures a cart line's model file for price estimates: slices it with
 * OrcaSlicer's standard profile in the line's material, in a Vercel Sandbox,
 * and saves the grams and print minutes of one piece on the line.
 */

import { GetObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { Sandbox } from "@vercel/sandbox";
import { db } from "@web/db";
import { customerCartLines } from "@web/db/schema/customers";
import type { MaterialId } from "@web/lib/data/types";
import { and, eq } from "drizzle-orm";

export type MeasureInput = {
  userId: string;
  modelId: string;
  /** The file and material measured: the result is saved only while both still match. */
  fileKey: string;
  material: MaterialId;
};

type Measure = { gramsEach: number; minutesEach: number } | null;

const MODEL_FILE_BUCKET = "model-files";
/** The OrcaSlicer image in the project's Vercel container registry (apps/web/slicer). */
const SLICER_IMAGE = "orcaslicer:2.5.4";
const PROFILES = "/opt/orca-profiles/BBL";
const PRINTER = `${PROFILES}/machine/Bambu Lab X1 Carbon 0.4 nozzle.json;${PROFILES}/process/0.20mm Standard @BBL X1C.json`;
/** OrcaSlicer's generic filament for each material. */
const FILAMENT: Record<MaterialId, string> = {
  pla: "Generic PLA",
  petg: "Generic PETG",
  tpu: "Generic TPU",
  abs: "Generic ABS",
  asa: "Generic ASA",
  "pa-cf": "Generic PA-CF",
};
const DIR = "/vercel/sandbox";

export async function measureCartLine(input: MeasureInput) {
  "use workflow";
  let measure: Measure = null;
  try {
    measure = await sliceModel(input.fileKey, input.material);
  } catch {
    // Out of retries: the line shows it couldn't be measured
  }
  await saveMeasure(input, measure);
}

/** One piece's grams and minutes, or null when OrcaSlicer can't slice the file. */
async function sliceModel(
  fileKey: string,
  material: MaterialId,
): Promise<Measure> {
  "use step";
  const store = new S3Client({ forcePathStyle: true });
  const object = await store.send(
    new GetObjectCommand({ Bucket: MODEL_FILE_BUCKET, Key: fileKey }),
  );
  const content = await object.Body?.transformToByteArray();
  if (!content) return null;
  const file = `${DIR}/model.${fileKey.split(".").pop()}`;
  const out = `${DIR}/out`;
  const sandbox = await Sandbox.create({
    image: SLICER_IMAGE,
    resources: { vcpus: 2 },
    persistent: false,
    networkPolicy: "deny-all",
    timeout: 10 * 60 * 1000,
  });
  try {
    await sandbox.writeFiles([{ path: file, content }]);
    const result = await sandbox.runCommand("orca-slicer", [
      "--load-settings",
      PRINTER,
      "--load-filaments",
      `${PROFILES}/filament/${FILAMENT[material]}.json`,
      "--slice",
      "0",
      "--export-statistics",
      "--outputdir",
      out,
      file,
    ]);
    if (result.exitCode !== 0) return null;
    const stats = await sandbox.readFileToBuffer({
      path: `${out}/plate_1.statistics.json`,
    });
    if (!stats) return null;
    // A file with several objects slices as one plate: one piece
    const { summary } = JSON.parse(stats.toString()) as {
      summary?: { weight?: number; time?: number };
    };
    if (!summary?.weight || !summary.time) return null;
    // Whole grams and minutes: every screen shows them as whole numbers.
    return {
      gramsEach: Math.max(1, Math.round(summary.weight)),
      minutesEach: Math.max(1, Math.round(summary.time / 60)),
    };
  } finally {
    await sandbox.stop();
  }
}
sliceModel.maxRetries = 2;

async function saveMeasure(input: MeasureInput, measure: Measure) {
  "use step";
  await db
    .update(customerCartLines)
    .set(
      measure
        ? { measureState: "done", ...measure }
        : { measureState: "failed", gramsEach: null, minutesEach: null },
    )
    .where(
      and(
        eq(customerCartLines.userId, input.userId),
        eq(customerCartLines.modelId, input.modelId),
        eq(customerCartLines.fileKey, input.fileKey),
        eq(customerCartLines.material, input.material),
      ),
    );
}
