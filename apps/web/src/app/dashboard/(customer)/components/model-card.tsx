import type { SavedModel } from "@web/lib/data/types";
import Link from "next/link";
import { ModelTile } from "./model-tile";

/** A model's photo and name, opening its page. Used for Saved and ideas. */
export function ModelCard({
  model,
  caption,
}: {
  model: SavedModel;
  /** A short line under the name, e.g. the idea's category. */
  caption?: string;
}) {
  return (
    <Link
      href={`/dashboard/models/${encodeURIComponent(model.id)}`}
      className="flex flex-col gap-2 rounded-xl outline-none focus-visible:focus-ring"
    >
      <ModelTile model={model} className="aspect-square w-full" />
      <span className="flex flex-col gap-1 px-1">
        <span className="line-clamp-2 font-medium text-sm">{model.name}</span>
        {caption ? <span className="text-muted text-xs">{caption}</span> : null}
      </span>
    </Link>
  );
}
