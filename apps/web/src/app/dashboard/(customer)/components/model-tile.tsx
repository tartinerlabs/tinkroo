import type { SavedModel } from "@web/lib/data/types";
import { Box } from "lucide-react";
import Image from "next/image";
import { isIdeaPhoto } from "./ideas";

/** A model's photo, or its colour with a box icon when it has none. */
export function ModelTile({
  model,
  className = "",
}: {
  model: Pick<SavedModel, "image" | "hex">;
  className?: string;
}) {
  if (model.image) {
    return (
      <Image
        src={model.image}
        alt=""
        width={600}
        height={600}
        // Only the sample idea photos are optimised; the customer's own
        // photos are short-lived private links, shown as they are.
        unoptimized={!isIdeaPhoto(model.image)}
        className={`shrink-0 rounded-xl border border-border object-cover ${className}`}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className={`flex shrink-0 items-center justify-center rounded-xl border border-border text-black/40 ${className}`}
      style={{ backgroundColor: model.hex }}
    >
      <Box className="size-1/3" />
    </span>
  );
}
