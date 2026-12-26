// Keep "server-only" out of this file. auth.ts deletes an account's files, so
// it can come to import this, and the Better Auth CLI can't load "server-only".

import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { PrinterPhotos } from "./types";

export const PHOTO_BUCKET = "printer-photos";
/** How long a link to a printer or chat photo works. */
export const PHOTO_LINK_SECONDS = 15 * 60;

/** Reads the bucket's credentials, endpoint and region from the AWS_* variables Neon sets. */
export const photoStore = new S3Client({ forcePathStyle: true });

export const isUuid = (id: string) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

/** Saves the new photos (data URLs) to the bucket and returns every photo as a key. */
export async function storePhotos(
  userId: string,
  printerId: string,
  photos: PrinterPhotos,
): Promise<PrinterPhotos> {
  const store = async (slot: keyof PrinterPhotos) => {
    const photo = photos[slot];
    const match = photo && /^data:(image\/(\w+));base64,(.+)$/.exec(photo);
    if (!match) return photo;
    const key = `makers/${userId}/printers/${printerId}/${slot}-${crypto.randomUUID()}.${match[2] === "jpeg" ? "jpg" : match[2]}`;
    await photoStore.send(
      new PutObjectCommand({
        Bucket: PHOTO_BUCKET,
        Key: key,
        Body: Buffer.from(match[3], "base64"),
        ContentType: match[1],
      }),
    );
    return key;
  };
  const [printer, serial, print] = await Promise.all([
    store("printer"),
    store("serial"),
    store("print"),
  ]);
  return { printer: printer ?? "", serial, print };
}

/** Deletes photos no longer used. A failed delete only leaves a stray file. */
export async function deletePhotos(keys: (string | undefined)[]) {
  await Promise.allSettled(
    keys
      .filter((key): key is string => !!key)
      .map((key) =>
        photoStore.send(
          new DeleteObjectCommand({ Bucket: PHOTO_BUCKET, Key: key }),
        ),
      ),
  );
}

const CHAT_PHOTO_BUCKET = "chat-photos";

/** Saves a checked chat photo (a data URL) to the bucket and returns its key. */
export async function storeChatPhoto(
  orderId: string,
  makerUserId: string,
  photo: string,
) {
  const match = /^data:(image\/(\w+));base64,(.+)$/.exec(photo);
  if (!match) throw new Error("Not a photo");
  const key = `orders/${orderId}/${makerUserId}/${crypto.randomUUID()}.${match[2] === "jpeg" ? "jpg" : match[2]}`;
  await photoStore.send(
    new PutObjectCommand({
      Bucket: CHAT_PHOTO_BUCKET,
      Key: key,
      Body: Buffer.from(match[3], "base64"),
      ContentType: match[1],
    }),
  );
  return key;
}

/** A short-lived link to a chat photo, for the people in that chat. */
export function chatPhotoLink(key: string) {
  return getSignedUrl(
    photoStore,
    new GetObjectCommand({ Bucket: CHAT_PHOTO_BUCKET, Key: key }),
    { expiresIn: PHOTO_LINK_SECONDS },
  );
}

export const SAVED_PHOTO_BUCKET = "saved-photos";

export const savedPhotoPrefix = (userId: string) =>
  `customers/${userId}/saved/`;

export function savedPhotoLink(key: string) {
  return getSignedUrl(
    photoStore,
    new GetObjectCommand({ Bucket: SAVED_PHOTO_BUCKET, Key: key }),
    { expiresIn: PHOTO_LINK_SECONDS },
  );
}

/** Saves a checked photo (a data URL) of a saved model and returns its key. */
export async function storeSavedPhoto(userId: string, photo: string) {
  const match = /^data:(image\/(\w+));base64,(.+)$/.exec(photo);
  if (!match) throw new Error("Not a photo");
  const key = `${savedPhotoPrefix(userId)}${crypto.randomUUID()}.${match[2] === "jpeg" ? "jpg" : match[2]}`;
  await photoStore.send(
    new PutObjectCommand({
      Bucket: SAVED_PHOTO_BUCKET,
      Key: key,
      Body: Buffer.from(match[3], "base64"),
      ContentType: match[1],
    }),
  );
  return key;
}

/** Largest printer or chat photo, after the app or browser shrinks it. */
const PHOTO_MAX_BYTES = 400 * 1024;

/** Why a photo (an image data URL) can't be saved, if it can't. */
export function photoError(photo: string) {
  const match =
    /^data:image\/(?:jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(photo);
  if (!match) return "Add photos as JPEG, PNG or WebP files.";
  const base64 = match[1];
  const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
  if ((base64.length * 3) / 4 - padding > PHOTO_MAX_BYTES)
    return "Each photo must be 400 KB or smaller. Try a smaller photo.";
  return undefined;
}
