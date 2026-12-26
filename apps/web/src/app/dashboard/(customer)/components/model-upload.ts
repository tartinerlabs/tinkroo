import {
  logModelUploadFailureAction,
  prepareModelUploadAction,
} from "@web/lib/actions";
import type { UploadedFile } from "@web/lib/data/types";

/** Model files customers can upload, for the file picker. */
export const MODEL_FILE_TYPES = ".stl,.3mf,.obj";

/**
 * Uploads a model file straight to storage. Returns the uploaded file, or a
 * message to show.
 */
export async function uploadModelFile(
  file: File,
): Promise<{ file: UploadedFile } | { error: string }> {
  const prepared = await prepareModelUploadAction({
    name: file.name,
    sizeBytes: file.size,
  });
  if (!prepared.ok) return { error: prepared.error };
  const response = await fetch(prepared.data.url, {
    method: "PUT",
    body: file,
    headers: prepared.data.headers,
  }).catch(() => null);
  if (!response?.ok) {
    // Storage explains a refusal in XML, e.g. <Code>SignatureDoesNotMatch</Code>
    const body = (await response?.text().catch(() => "")) ?? "";
    void logModelUploadFailureAction({
      status: response?.status ?? 0,
      code: /<Code>([^<]{1,100})<\/Code>/.exec(body)?.[1],
      sizeBytes: file.size,
    }).catch(() => {});
    return {
      error: "Your file didn't upload. Check your connection and try again.",
    };
  }
  return {
    file: { key: prepared.data.key, name: file.name, sizeBytes: file.size },
  };
}
