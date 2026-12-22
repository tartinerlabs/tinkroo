import "server-only";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  NoSuchKey,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { db } from "@web/db";
import { sessions, users } from "@web/db/schema/auth";
import { pushTokens } from "@web/db/schema/notifications";
import { auth } from "@web/lib/auth";
import { and, desc, eq, gt, isNull } from "drizzle-orm";
import { headers } from "next/headers";
import { cache } from "react";
import { fail, ok } from "../result";
import { signedInUser } from "../session";
import type { ActionResult } from "../types";
import type { LoggedInDevice } from "./types";

const NAME_MAX = 60;
const PHOTO_MAX_BYTES = 400 * 1024;
/** Private, like the customer's other photos: getProfilePhoto serves them. */
const PHOTO_BUCKET = "saved-photos";

const photoStore = new S3Client({ forcePathStyle: true });

const photoKey = (userId: string, photoId: string) =>
  `customers/${userId}/profile/${photoId}`;
const photoPath = (userId: string, photoId: string) =>
  `/api/profile-photo/${userId}/${photoId}`;

const isUuid = (id: string) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id);

/**
 * The account's name, email and photo. Read from the database, since the
 * session cookie can hold an old name for up to 30 minutes.
 */
export const getAccount = cache(async () => {
  const { id } = await signedInUser();
  const [account] = await db
    .select({ name: users.name, email: users.email, image: users.image })
    .from(users)
    .where(eq(users.id, id));
  if (!account) throw new Error("Account not found");
  return account;
});

export async function changeName(name: string): Promise<ActionResult> {
  await signedInUser();
  const tidy = name.trim().replace(/\s+/g, " ");
  if (!tidy) return fail("invalid_input", "Enter your name.");
  if (tidy.length > NAME_MAX)
    return fail("invalid_input", `Keep it to ${NAME_MAX} characters.`);
  await auth.api.updateUser({
    headers: await headers(),
    body: { name: tidy },
  });
  return ok;
}

/** Saves a new profile photo (an image data URL) and removes the old one. */
export async function changePhoto(photo: string): Promise<ActionResult> {
  const { id } = await signedInUser();
  const match =
    /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(
      photo,
    );
  if (!match) return fail("invalid_input", "Choose a JPEG, PNG or WebP photo.");
  const body = Buffer.from(match[2], "base64");
  if (body.byteLength > PHOTO_MAX_BYTES)
    return fail("invalid_input", "That photo is too big. Try a smaller one.");

  const requestHeaders = await headers();
  const { image: oldImage } = await getAccount();
  const photoId = crypto.randomUUID();
  await photoStore.send(
    new PutObjectCommand({
      Bucket: PHOTO_BUCKET,
      Key: photoKey(id, photoId),
      Body: body,
      ContentType: match[1],
    }),
  );
  // A full address, since the phone app loads it too
  const host =
    requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host");
  await auth.api.updateUser({
    headers: requestHeaders,
    body: { image: `https://${host}${photoPath(id, photoId)}` },
  });

  const oldId = oldImage?.split(photoPath(id, ""))[1];
  if (oldId && isUuid(oldId))
    // A failed delete only leaves a file nobody can open
    await photoStore
      .send(
        new DeleteObjectCommand({
          Bucket: PHOTO_BUCKET,
          Key: photoKey(id, oldId),
        }),
      )
      .catch(() => {});
  return ok;
}

/**
 * A profile photo, while its account uses it. Needs no login, as with photos
 * from Google: the phone app loads it without one. The random id can't be
 * guessed.
 */
export async function getProfilePhoto(userId: string, photoId: string) {
  if (!isUuid(photoId)) return null;
  const [user] = await db
    .select({ image: users.image })
    .from(users)
    .where(eq(users.id, userId));
  if (!user?.image?.endsWith(photoPath(userId, photoId))) return null;
  try {
    const { Body, ContentType } = await photoStore.send(
      new GetObjectCommand({
        Bucket: PHOTO_BUCKET,
        Key: photoKey(userId, photoId),
      }),
    );
    if (!Body || !ContentType) return null;
    return { stream: Body.transformToWebStream(), type: ContentType };
  } catch (error) {
    if (error instanceof NoSuchKey) return null;
    throw error;
  }
}

// First match wins: most browsers also claim to be Chrome or Safari
const APPS: [RegExp, string][] = [
  [/CFNetwork|okhttp|Expo/, "Tinkroo app"],
  [/Edg(e|A|iOS)?\//, "Edge"],
  [/OPR\//, "Opera"],
  [/SamsungBrowser\//, "Samsung Internet"],
  [/Firefox\/|FxiOS\//, "Firefox"],
  [/Chrome\/|CriOS\//, "Chrome"],
  [/Safari\//, "Safari"],
];
const SYSTEMS: [RegExp, string, LoggedInDevice["kind"]][] = [
  [/iPhone/, "iPhone", "phone"],
  [/iPad/, "iPad", "phone"],
  [/Android|okhttp/, "Android", "phone"],
  [/Windows/, "Windows", "computer"],
  [/CrOS/, "Chromebook", "computer"],
  [/Macintosh/, "Mac", "computer"],
  [/CFNetwork/, "iPhone", "phone"],
  [/Linux/, "Linux", "computer"],
];

/** "Chrome on Mac", from what the browser says about itself. */
function deviceFrom(userAgent: string | null) {
  const app = APPS.find(([test]) => test.test(userAgent ?? ""))?.[1];
  const [, system, kind = "computer" as const] =
    SYSTEMS.find(([test]) => test.test(userAgent ?? "")) ?? [];
  const name = app && system ? `${app} on ${system}` : (app ?? system);
  return { name: name ?? "Unknown device", kind };
}

async function currentSessionId() {
  const session = await auth.api.getSession({ headers: await headers() });
  return session?.session.id;
}

/**
 * Where the account is logged in, this device first. Read from the table:
 * Better Auth's own list refuses anyone who logged in over a day ago.
 */
export async function listDevices(): Promise<LoggedInDevice[]> {
  const { id: userId } = await signedInUser();
  const [current, rows] = await Promise.all([
    currentSessionId(),
    db
      .select({
        id: sessions.id,
        userAgent: sessions.userAgent,
        updatedAt: sessions.updatedAt,
      })
      .from(sessions)
      .where(
        and(eq(sessions.userId, userId), gt(sessions.expiresAt, new Date())),
      )
      .orderBy(desc(sessions.updatedAt)),
  ]);
  return rows
    .map((row) => ({
      id: row.id,
      ...deviceFrom(row.userAgent),
      lastActiveAt: row.updatedAt.toISOString(),
      isCurrent: row.id === current,
    }))
    .sort((a, b) => Number(b.isCurrent) - Number(a.isCurrent));
}

/** Logs out one other device, by its id in listDevices. */
export async function logOutDevice(sessionId: string): Promise<ActionResult> {
  const { id: userId } = await signedInUser();
  if (sessionId === (await currentSessionId()))
    return fail("invalid_input", "Use Log out to leave this device.");
  const [session] = await db
    .select({ token: sessions.token })
    .from(sessions)
    .where(and(eq(sessions.id, sessionId), eq(sessions.userId, userId)));
  // Already logged out there
  if (!session) return ok;
  const { status } = await auth.api.revokeSession({
    headers: await headers(),
    body: { token: session.token },
  });
  return status
    ? ok
    : fail("unavailable", "Couldn't log out that device. Try again.");
}

/** Logs out every other device. Alerts on them stop with their logins. */
export async function logOutOtherDevices(): Promise<ActionResult> {
  const { id: userId } = await signedInUser();
  await auth.api.revokeOtherSessions({ headers: await headers() });
  // Phones registered before alerts were tied to a login. This one registers
  // again when the app next opens.
  await db
    .delete(pushTokens)
    .where(and(eq(pushTokens.userId, userId), isNull(pushTokens.sessionId)));
  return ok;
}
