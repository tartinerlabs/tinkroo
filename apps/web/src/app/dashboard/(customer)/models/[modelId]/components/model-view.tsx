"use client";

import {
  Button,
  buttonVariants,
  Card,
  Dropdown,
  Skeleton,
  toast,
} from "@heroui/react";
import {
  EmptyState,
  EmptyStateContent,
  EmptyStateDescription,
  EmptyStateHeader,
  EmptyStateMedia,
  EmptyStateTitle,
} from "@heroui-pro/react";
import { ModelLink } from "@web/components/model-link";
import type { Colour, Material } from "@web/lib/data/types";
import { formatDimensions, formatMinutes, modelSite } from "@web/lib/format";
import { Bookmark, Clock, Ellipsis, Ruler } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AddToCartModal } from "../../../components/add-to-cart-modal";
import { useCustomerStore } from "../../../components/customer-store";
import { findIdea } from "../../../components/ideas";
import { ModelTile } from "../../../components/model-tile";
import { RenameModal } from "../../../components/rename-model-modal";

/**
 * A model's page, as in the app: photo, name, where it's from, size and print
 * time, with Add to cart first. Ideas open here unsaved; saving is the
 * customer's choice.
 */
export function ModelView({
  modelId,
  materials,
  colours,
}: {
  modelId: string;
  materials: Material[];
  colours: Colour[];
}) {
  const router = useRouter();
  const { isLoaded, saved, cart, save, unsave, restore } = useCustomerStore();
  const [addOpen, setAddOpen] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);

  const idea = findIdea(modelId);
  const line = cart.find((l) => l.modelId === modelId);
  const savedModel = saved.find((m) => m.id === modelId);
  // A cart line keeps its own copy, so the page still works after Saved drops it.
  const model = savedModel ?? line?.model ?? idea?.model;

  if (!model) {
    if (!isLoaded) return <Skeleton className="mt-6 h-96 rounded-2xl" />;
    return (
      <Card className="mt-6">
        <EmptyState size="lg">
          <EmptyStateHeader>
            <EmptyStateMedia variant="icon">
              <Bookmark />
            </EmptyStateMedia>
            <EmptyStateTitle>This model is no longer in Saved</EmptyStateTitle>
            <EmptyStateDescription>
              It may have been removed here or in the app.
            </EmptyStateDescription>
          </EmptyStateHeader>
          <EmptyStateContent>
            <Link href="/dashboard/saved" className={buttonVariants()}>
              Go to Saved
            </Link>
          </EmptyStateContent>
        </EmptyState>
      </Card>
    );
  }

  const isSaved = Boolean(savedModel);
  // Ideas come with no link or file, so a cart line could never get one.
  const canOrder = Boolean(line) || !idea || Boolean(model.url);
  // Saved from a link: nothing was fetched, so the size is unknown.
  const isLinkOnly = Boolean(model.url) && !model.sizeMm;
  const facts = [
    model.sizeMm
      ? { label: "Size", value: formatDimensions(model.sizeMm), icon: Ruler }
      : null,
    model.minutesEach != null
      ? {
          label: "Print time",
          value: `About ${formatMinutes(model.minutesEach)} each`,
          icon: Clock,
        }
      : null,
  ].filter((fact) => fact !== null);

  const saveForLater = () => {
    if (save(model)) toast.success(`Saved ${model.name}`);
  };

  // No confirm: the toast offers Undo instead, as on the Saved page.
  const remove = () => {
    const index = saved.findIndex((m) => m.id === model.id);
    unsave(model.id);
    // Ideas and cart lines still have a page; anything else goes to Saved.
    if (!idea && !line) router.push("/dashboard/saved");
    toast(
      line
        ? "Removed from Saved. It stays in your cart."
        : "Removed from Saved",
      {
        actionProps: {
          children: "Undo",
          onPress: () => restore(model, index),
        },
      },
    );
  };

  return (
    <div className="grid items-start gap-8 pt-6 lg:grid-cols-2">
      <ModelTile model={model} className="aspect-square w-full" />
      <div className="flex flex-col gap-6">
        <div className="flex items-start gap-2">
          <div className="flex min-w-0 grow flex-col gap-1">
            <h1 className="font-semibold text-2xl">{model.name}</h1>
            {model.url ? (
              <ModelLink url={model.url} className="text-sm" />
            ) : (
              <p className="text-muted text-sm">From {model.source}</p>
            )}
          </div>
          {isSaved || model.url ? (
            <Dropdown>
              <Button
                isIconOnly
                variant="ghost"
                aria-label={`More for ${model.name}`}
              >
                <Ellipsis />
              </Button>
              <Dropdown.Popover placement="bottom end">
                <Dropdown.Menu
                  aria-label={`Actions for ${model.name}`}
                  onAction={(key) => {
                    if (key === "rename") setRenameOpen(true);
                    if (key === "remove") remove();
                  }}
                >
                  {isSaved ? (
                    <Dropdown.Item id="rename" textValue="Rename">
                      Rename
                    </Dropdown.Item>
                  ) : null}
                  {model.url ? (
                    <Dropdown.Item
                      id="open"
                      textValue={`Open on ${modelSite(model.url)}`}
                      href={model.url}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Open on {modelSite(model.url)}
                    </Dropdown.Item>
                  ) : null}
                  {isSaved ? (
                    <Dropdown.Item
                      id="remove"
                      textValue="Remove from Saved"
                      variant="danger"
                    >
                      Remove from Saved
                    </Dropdown.Item>
                  ) : null}
                </Dropdown.Menu>
              </Dropdown.Popover>
            </Dropdown>
          ) : null}
        </div>

        {isLinkOnly ? (
          <p className="text-muted text-sm">
            Links don't tell us the size. The Maker you pick opens the link and
            checks it fits before accepting.
          </p>
        ) : facts.length > 0 ? (
          <Card className="p-0">
            <dl className="flex flex-col divide-y divide-separator">
              {facts.map((fact) => (
                <div key={fact.label} className="flex items-center gap-2 p-4">
                  <fact.icon
                    className="size-4 shrink-0 text-muted"
                    aria-hidden="true"
                  />
                  <dt className="grow">{fact.label}</dt>
                  <dd className="text-muted tabular-nums">{fact.value}</dd>
                </div>
              ))}
            </dl>
          </Card>
        ) : null}

        <div className="flex flex-col gap-2">
          {canOrder ? (
            <Button fullWidth size="lg" onPress={() => setAddOpen(true)}>
              {line ? "Change in cart" : "Add to cart"}
            </Button>
          ) : (
            <p className="text-muted text-sm">
              There's no model file for this idea yet, so it can't be ordered.
            </p>
          )}
          {isSaved ? null : (
            <Button
              fullWidth
              size="lg"
              variant="secondary"
              onPress={saveForLater}
            >
              Save for later
            </Button>
          )}
        </div>
      </div>

      {addOpen ? (
        <AddToCartModal
          model={model}
          materials={materials}
          colours={colours}
          isOpen={addOpen}
          onOpenChange={setAddOpen}
        />
      ) : null}
      {renameOpen && savedModel ? (
        <RenameModal model={savedModel} onClose={() => setRenameOpen(false)} />
      ) : null}
    </div>
  );
}
