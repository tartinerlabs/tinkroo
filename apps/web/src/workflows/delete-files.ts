/**
 * Deletes a closed account's files from storage. A workflow, so a storage
 * failure is retried: once the account is gone, nothing else knows of them.
 */

import {
  DeleteObjectsCommand,
  ListObjectsV2Command,
  S3Client,
} from "@aws-sdk/client-s3";
import { FatalError, sleep } from "workflow";

/** Everything in a bucket whose name starts with `prefix`. */
export type Folder = {
  bucket: "model-files" | "saved-photos" | "printer-photos" | "chat-photos";
  prefix: string;
};

/**
 * One person's folder, one order's, or one Maker's chat on an order. Anything
 * shorter could match other people's files.
 */
const OWN_FOLDER =
  /^((customers|makers|orders)\/[\w-]+|orders\/[\w-]+\/[\w-]+)\/$/;

export async function deleteFiles(folders: Folder[]) {
  "use workflow";
  await Promise.allSettled(folders.map(deleteFolder));
  // Then once more: another device stays logged in for up to 30 minutes, and
  // an upload link it asks for works for 10 more
  await sleep("1h");
  // One folder failing doesn't keep the others
  const results = await Promise.allSettled(folders.map(deleteFolder));
  const failed = results.filter((result) => result.status === "rejected");
  if (failed.length > 0)
    throw new Error(`${failed.length} of ${folders.length} folders are left`);
}

async function deleteFolder({ bucket, prefix }: Folder) {
  "use step";
  if (!OWN_FOLDER.test(prefix))
    throw new FatalError(`Not one person's folder: "${prefix}"`);
  const store = new S3Client({ forcePathStyle: true });
  let isTruncated = true;
  while (isTruncated) {
    // Always the first page: the one before it is deleted by now
    const page = await store.send(
      new ListObjectsV2Command({ Bucket: bucket, Prefix: prefix }),
    );
    const files = (page.Contents ?? []).flatMap(({ Key }) =>
      Key ? [{ Key }] : [],
    );
    if (files.length === 0) return;
    const { Errors: errors = [] } = await store.send(
      new DeleteObjectsCommand({
        Bucket: bucket,
        Delete: { Objects: files, Quiet: true },
      }),
    );
    if (errors.length > 0)
      throw new Error(`${errors.length} files left: ${errors[0].Message}`);
    isTruncated = page.IsTruncated ?? false;
  }
}
deleteFolder.maxRetries = 10;
