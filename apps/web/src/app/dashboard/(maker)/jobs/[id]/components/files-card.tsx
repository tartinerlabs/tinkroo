import { Button, Card } from "@heroui/react";
import { ModelLink } from "@web/components/model-link";
import type { JobFile, OrderLine } from "@web/lib/data/types";
import { formatBytes } from "@web/lib/format";
import { Download, File as FileIcon, Link as LinkIcon } from "lucide-react";

/**
 * The print files, unlocked once the owner accepted. Downloads have no backend
 * yet. Models sent as a link have no files here: the maker gets them from the link.
 */
export function FilesCard({
  files,
  lines,
  firstName,
}: {
  files: JobFile[];
  lines: OrderLine[];
  /** The customer, who sends the files until downloads exist. */
  firstName: string;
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
        {files.length > 0 && (
          <Button variant="outline" isDisabled aria-describedby="download-soon">
            <Download />
            Download all
          </Button>
        )}
      </Card.Header>
      <Card.Content className="gap-2">
        <ul className="flex flex-col divide-y divide-separator">
          {files.map((f) => (
            <li key={f.name} className="flex items-center gap-2 py-2">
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
              <Button
                isIconOnly
                variant="ghost"
                isDisabled
                aria-label={`Download ${f.name}`}
                aria-describedby="download-soon"
              >
                <Download />
              </Button>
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
                  Sent as a link. Get the files there.
                </span>
              </span>
              <ModelLink url={l.sourceUrl} className="text-sm" />
            </li>
          ))}
        </ul>
        {files.length > 0 && (
          <p id="download-soon" className="text-xs text-muted">
            You can&apos;t download files here yet. Ask {firstName} in chat to
            send them, for example as a download link.
          </p>
        )}
      </Card.Content>
    </Card>
  );
}
