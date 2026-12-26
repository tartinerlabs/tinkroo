"use client";

import { Button, Card, Spinner, toast } from "@heroui/react";
import { isRedirect } from "@web/components/is-redirect";
import { ModelLink } from "@web/components/model-link";
import { jobFileLinkAction } from "@web/lib/actions";
import type { JobFile, OrderLine } from "@web/lib/data/types";
import { formatBytes } from "@web/lib/format";
import { Download, File as FileIcon, Link as LinkIcon } from "lucide-react";
import { useTransition } from "react";

/**
 * The print files, unlocked once the owner accepted. Each download is a
 * short-lived link made when pressed. Models sent as a link also list the link.
 */
export function FilesCard({
  jobId,
  files,
  lines,
}: {
  jobId: string;
  files: JobFile[];
  lines: OrderLine[];
}) {
  const linked = lines.flatMap((l) =>
    l.sourceUrl ? [{ ...l, sourceUrl: l.sourceUrl }] : [],
  );
  return (
    <Card role="region" aria-labelledby="files-heading">
      <Card.Header className="flex-row items-center justify-between gap-2">
        <Card.Title id="files-heading">
          {files.length > 0 && (
            <>
              Files{" "}
              <span className="font-mono text-muted tabular-nums">
                {files.length}
              </span>
            </>
          )}
          {files.length > 0 && linked.length > 0 && " · "}
          {linked.length > 0 && (
            <>
              Links{" "}
              <span className="font-mono text-muted tabular-nums">
                {linked.length}
              </span>
            </>
          )}
        </Card.Title>
      </Card.Header>
      <Card.Content className="gap-2">
        <ul className="flex flex-col divide-y divide-separator">
          {files.map((f) => (
            <li key={f.id} className="flex items-center gap-2 py-2">
              <FileIcon
                aria-hidden="true"
                className="size-4 shrink-0 text-muted"
              />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-mono text-sm">
                  {f.name}
                </span>
                <span className="block text-sm text-muted">
                  {f.modelName} ·{" "}
                  <span className="font-mono tabular-nums">
                    {formatBytes(f.sizeBytes)}
                  </span>
                </span>
              </span>
              <DownloadButton jobId={jobId} file={f} />
            </li>
          ))}
          {linked.map((l) => (
            <li key={l.id} className="flex items-center gap-2 py-2">
              <LinkIcon
                aria-hidden="true"
                className="size-4 shrink-0 text-muted"
              />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm">{l.name}</span>
                <span className="block text-sm text-muted">
                  Sent as a link too.
                </span>
              </span>
              <ModelLink url={l.sourceUrl} className="text-sm" />
            </li>
          ))}
        </ul>
      </Card.Content>
    </Card>
  );
}

function DownloadButton({ jobId, file }: { jobId: string; file: JobFile }) {
  const [isPending, startTransition] = useTransition();
  const download = () =>
    startTransition(async () => {
      try {
        const result = await jobFileLinkAction(jobId, file.id);
        if (result.ok) window.location.assign(result.data.url);
        else toast.danger(result.error);
      } catch (e) {
        if (isRedirect(e)) throw e;
        toast.danger(
          "Couldn't download the file. Check your connection and try again.",
        );
      }
    });
  return (
    <Button
      isIconOnly
      variant="ghost"
      isPending={isPending}
      onPress={download}
      aria-label={`Download ${file.name}`}
    >
      {({ isPending }) =>
        isPending ? <Spinner color="current" size="sm" /> : <Download />
      }
    </Button>
  );
}
