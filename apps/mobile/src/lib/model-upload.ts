import { useTRPC } from "@mobile/lib/trpc";
import { useMutation } from "@tanstack/react-query";
import type { UploadedFile } from "@web/lib/data/types";
import { fetch } from "expo/fetch";
import * as DocumentPicker from "expo-document-picker";
import { File } from "expo-file-system";

const MODEL_FILE = /\.(stl|3mf|obj)$/i;

type PickedModelFile = { name: string; uri: string; sizeBytes: number };

/** Picks a model file from Files. Undefined when cancelled. */
export async function pickModelFile(): Promise<
  PickedModelFile | { error: string } | undefined
> {
  const result = await DocumentPicker.getDocumentAsync({
    type: "*/*",
    copyToCacheDirectory: true,
  });
  const picked = result.canceled ? undefined : result.assets[0];
  if (!picked) return undefined;
  if (!MODEL_FILE.test(picked.name))
    return { error: "Choose an STL, 3MF or OBJ file." };
  return {
    name: picked.name,
    uri: picked.uri,
    sizeBytes: picked.size ?? new File(picked.uri).size,
  };
}

/**
 * Uploads a picked model file straight to storage. Resolves to the uploaded
 * file or a message to show.
 */
export function useModelFileUpload() {
  const trpc = useTRPC();
  const { mutateAsync: prepare } = useMutation(
    trpc.customer.prepareUpload.mutationOptions(),
  );
  const { mutateAsync: logFailure } = useMutation(
    trpc.customer.logUploadFailure.mutationOptions(),
  );
  return async (
    picked: PickedModelFile,
  ): Promise<{ file: UploadedFile } | { error: string }> => {
    try {
      const prepared = await prepare({
        name: picked.name,
        sizeBytes: picked.sizeBytes,
      });
      if (!prepared.ok) return { error: prepared.error };
      const response = await fetch(prepared.data.url, {
        method: "PUT",
        body: new File(picked.uri),
        headers: prepared.data.headers,
      });
      if (!response.ok) {
        // Storage explains a refusal in XML, e.g. <Code>SignatureDoesNotMatch</Code>
        const body = await response.text().catch(() => "");
        void logFailure({
          status: response.status,
          code: /<Code>([^<]{1,100})<\/Code>/.exec(body)?.[1],
          sizeBytes: picked.sizeBytes,
        }).catch(() => {});
        throw new Error(`Upload failed: ${response.status}`);
      }
      return {
        file: {
          key: prepared.data.key,
          name: picked.name,
          sizeBytes: picked.sizeBytes,
        },
      };
    } catch {
      return {
        error: "Your file didn't upload. Check your connection and try again.",
      };
    }
  };
}
