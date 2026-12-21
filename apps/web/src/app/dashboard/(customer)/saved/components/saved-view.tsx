"use client";

import {
  Button,
  Card,
  Dropdown,
  Input,
  Label,
  Modal,
  Skeleton,
  TextField,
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
import { Bookmark, Ellipsis, Plus } from "lucide-react";
import { useState } from "react";
import { AddToCartModal } from "../../components/add-to-cart-modal";
import {
  MAX_NAME,
  type SavedModel,
  useCustomerStore,
} from "../../components/customer-store";
import { ModelTile } from "../../components/model-tile";
import { AddModelModal } from "./add-model-modal";

/** Saved models, newest first, each one step from the cart. */
export function SavedView({
  materials,
  colours,
}: {
  materials: Material[];
  colours: Colour[];
}) {
  const { isLoaded, saved } = useCustomerStore();
  const [adding, setAdding] = useState(false);

  return (
    <div className="flex flex-col gap-6 pt-6">
      <header className="flex flex-wrap items-end justify-between gap-2">
        <div className="flex flex-col gap-1">
          <h1 className="font-semibold text-2xl">Saved</h1>
          <p className="text-muted text-sm">
            Models you might print. Add one to your cart when you're ready.
          </p>
        </div>
        {saved.length > 0 ? (
          <Button onPress={() => setAdding(true)}>
            <Plus />
            Add a model
          </Button>
        ) : null}
      </header>

      {!isLoaded ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-72 rounded-2xl" />
          ))}
        </div>
      ) : saved.length === 0 ? (
        <Card>
          <EmptyState size="lg">
            <EmptyStateHeader>
              <EmptyStateMedia variant="icon">
                <Bookmark />
              </EmptyStateMedia>
              <EmptyStateTitle>Nothing saved yet</EmptyStateTitle>
              <EmptyStateDescription>
                Paste a link from Printables, MakerWorld or Thingiverse, or
                upload a model file. A Maker near you prints it.
              </EmptyStateDescription>
            </EmptyStateHeader>
            <EmptyStateContent>
              <Button onPress={() => setAdding(true)}>
                <Plus />
                Add a model
              </Button>
            </EmptyStateContent>
          </EmptyState>
        </Card>
      ) : (
        <ul
          aria-label="Saved models"
          className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4"
        >
          {saved.map((model, index) => (
            <li key={model.id}>
              <SavedCard
                model={model}
                index={index}
                materials={materials}
                colours={colours}
              />
            </li>
          ))}
        </ul>
      )}

      <AddModelModal isOpen={adding} onOpenChange={setAdding} />
    </div>
  );
}

function SavedCard({
  model,
  index,
  materials,
  colours,
}: {
  model: SavedModel;
  index: number;
  materials: Material[];
  colours: Colour[];
}) {
  const { cart, unsave, restore } = useCustomerStore();
  const [addOpen, setAddOpen] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const inCart = cart.some((l) => l.modelId === model.id);

  const remove = () => {
    unsave(model.id);
    toast(`Removed ${model.name}`, {
      actionProps: {
        children: "Undo",
        onPress: () => restore(model, index),
      },
    });
  };

  return (
    <Card className="h-full gap-4 p-4">
      <ModelTile model={model} className="aspect-square w-full" />
      <div className="flex items-start gap-2 px-1">
        <div className="flex min-w-0 grow flex-col">
          <h2 className="truncate font-medium">{model.name}</h2>
          {model.url ? (
            <ModelLink url={model.url} className="text-sm" />
          ) : (
            <p className="truncate text-sm text-muted">{model.source}</p>
          )}
        </div>
        <Dropdown>
          <Button
            isIconOnly
            variant="ghost"
            size="sm"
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
              <Dropdown.Item id="rename" textValue="Rename">
                Rename
              </Dropdown.Item>
              <Dropdown.Item id="remove" textValue="Remove" variant="danger">
                Remove from Saved
              </Dropdown.Item>
            </Dropdown.Menu>
          </Dropdown.Popover>
        </Dropdown>
      </div>
      <Button
        variant={inCart ? "secondary" : "primary"}
        fullWidth
        onPress={() => setAddOpen(true)}
        className="mt-auto"
      >
        {inCart ? "Edit in cart" : "Add to cart"}
      </Button>
      {addOpen ? (
        <AddToCartModal
          model={model}
          materials={materials}
          colours={colours}
          isOpen={addOpen}
          onOpenChange={setAddOpen}
        />
      ) : null}
      {renameOpen ? (
        <RenameModal model={model} onClose={() => setRenameOpen(false)} />
      ) : null}
    </Card>
  );
}

export function RenameModal({
  model,
  onClose,
}: {
  model: SavedModel;
  onClose: () => void;
}) {
  const { rename } = useCustomerStore();
  const [name, setName] = useState(model.name);

  return (
    <Modal.Backdrop isOpen onOpenChange={(open) => !open && onClose()}>
      <Modal.Container size="sm">
        <Modal.Dialog>
          <form
            className="contents"
            onSubmit={(e) => {
              e.preventDefault();
              rename(model.id, name);
              onClose();
            }}
          >
            <Modal.Header>
              <Modal.Heading>Rename model</Modal.Heading>
            </Modal.Header>
            <Modal.Body>
              <TextField
                value={name}
                onChange={setName}
                maxLength={MAX_NAME}
                isRequired
                autoFocus
              >
                <Label>Name</Label>
                <Input />
              </TextField>
            </Modal.Body>
            <Modal.Footer>
              <Button slot="close" variant="tertiary">
                Cancel
              </Button>
              <Button type="submit" isDisabled={!name.trim()}>
                Save
              </Button>
            </Modal.Footer>
          </form>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
