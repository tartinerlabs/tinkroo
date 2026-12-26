import "server-only";
import {
  DeleteObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { fail } from "./result";
import { signedInUser } from "./session";
import { photoStore } from "./storage";
import type { ActionResult, ModelUpload, UploadedFile } from "./types";

export const MODEL_FILE_BUCKET = "model-files";
/** Largest model file a customer can upload. */
const MODEL_FILE_MAX_BYTES = 100 * 1024 * 1024;
const MODEL_FILE_TYPES = ["stl", "3mf", "obj"];
/** Every model file is uploaded and stored as plain bytes. */
const MODEL_FILE_CONTENT_TYPE = "application/octet-stream";
/** How long an upload or download link works. */
export const MODEL_FILE_LINK_SECONDS = 10 * 60;

const modelFilePrefix = (userId: string) => `customers/${userId}/models/`;
const modelFileType = (name: string) =>
  /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase();

/** Why this file can't be uploaded, if it can't. */
function modelFileError(name: string, sizeBytes: number) {
  const type = modelFileType(name);
  if (!type || !MODEL_FILE_TYPES.includes(type))
    return "Choose an STL, 3MF or OBJ file.";
  if (!Number.isInteger(sizeBytes) || sizeBytes <= 0)
    return "This file is empty. Choose another one.";
  if (sizeBytes > MODEL_FILE_MAX_BYTES)
    return "This file is over 100 MB. Choose a smaller one.";
  return undefined;
}

/**
 * A short-lived link to upload one model file straight to storage, so large
 * files never pass through this server. The size and type are signed in.
 */
export async function prepareModelUpload(file: {
  name: string;
  sizeBytes: number;
}): Promise<ActionResult<ModelUpload>> {
  const user = await signedInUser();
  const error = modelFileError(file.name, file.sizeBytes);
  if (error) return fail("invalid_input", error);
  const key = `${modelFilePrefix(user.id)}${crypto.randomUUID()}.${modelFileType(file.name)}`;
  const url = await getSignedUrl(
    photoStore,
    new PutObjectCommand({
      Bucket: MODEL_FILE_BUCKET,
      Key: key,
      ContentType: MODEL_FILE_CONTENT_TYPE,
      ContentLength: file.sizeBytes,
      // Write-once: the link can't replace the file after it's measured or sent
      IfNoneMatch: "*",
    }),
    { expiresIn: MODEL_FILE_LINK_SECONDS },
  );
  return {
    ok: true,
    data: {
      key,
      url,
      headers: {
        "Content-Type": MODEL_FILE_CONTENT_TYPE,
        "If-None-Match": "*",
      },
    },
  };
}

/**
 * Logs an upload that storage refused or that never arrived, with storage's
 * error code (such as SignatureDoesNotMatch), so failures show in the logs.
 */
export async function logModelUploadFailure(failure: {
  status: number;
  code?: string;
  sizeBytes: number;
}) {
  const user = await signedInUser();
  console.error("[uploads] a model file didn't upload", {
    userId: user.id,
    ...failure,
  });
}

/**
 * The uploaded file as stored, if it is this customer's and passes the checks.
 * The size comes from storage, not the client; a file over the limit is deleted.
 */
export async function uploadedFile(
  userId: string,
  file: UploadedFile,
): Promise<UploadedFile | null> {
  const name = file.name.trim().slice(0, 200);
  if (
    !file.key.startsWith(modelFilePrefix(userId)) ||
    file.key.includes("..") ||
    !name ||
    /[\\/]/.test(name) ||
    modelFileError(name, 1)
  )
    return null;
  const head = await photoStore
    .send(new HeadObjectCommand({ Bucket: MODEL_FILE_BUCKET, Key: file.key }))
    .catch(() => null);
  const sizeBytes = head?.ContentLength;
  if (!sizeBytes) return null;
  if (sizeBytes > MODEL_FILE_MAX_BYTES) {
    await photoStore
      .send(
        new DeleteObjectCommand({ Bucket: MODEL_FILE_BUCKET, Key: file.key }),
      )
      .catch(() => {});
    return null;
  }
  return { key: file.key, name, sizeBytes };
}
