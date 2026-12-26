"use client";

import {
  Button,
  buttonVariants,
  Card,
  Label,
  NumberField,
  Skeleton,
  Spinner,
  toast,
} from "@heroui/react";
import {
  EmptyState,
  EmptyStateDescription,
  EmptyStateHeader,
  EmptyStateMedia,
  EmptyStateTitle,
} from "@heroui-pro/react";
import { serializeLogin } from "@web/app/(auth)/login/search-params";
import { isRedirect } from "@web/components/is-redirect";
import { ModelLink } from "@web/components/model-link";
import type { Colour, Material } from "@web/lib/data/types";
import { formatBytes, formatMinutes } from "@web/lib/format";
import { File as FileIcon, ShoppingCart } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useRef, useState, useTransition } from "react";
import { AddToCartModal } from "../../components/add-to-cart-modal";
import {
  type CartLine,
  useCustomerStore,
} from "../../components/customer-store";
import { MAX_QTY } from "../../components/limits";
import { ModelTile } from "../../components/model-tile";
import {
  MODEL_FILE_TYPES,
  uploadModelFile,
} from "../../components/model-upload";
import { WaysToAdd } from "../../components/ways-to-add";

/**
 * The cart: every line goes out as ONE request to the Makers the customer
 * picks next, so it's one acceptance, one pickup and one chat.
 */
export function CartView({
  materials,
  colours,
}: {
  materials: Material[];
  colours: Colour[];
}) {
  const { isLoaded, loggedIn, cart } = useCustomerStore();

  if (!isLoaded) {
    return (
      <Shell>
        <Skeleton className="h-64 rounded-2xl" />
      </Shell>
    );
  }

  if (cart.length === 0) {
    // As in the app: the message, then the three ways to add a model.
    return (
      <Shell>
        <Card>
          <EmptyState size="lg">
            <EmptyStateHeader>
              <EmptyStateMedia variant="icon">
                <ShoppingCart />
              </EmptyStateMedia>
              <EmptyStateTitle>Your cart is empty</EmptyStateTitle>
              <EmptyStateDescription>
                Add a model to get started. One Maker prints everything in your
                cart as one request: one pickup, one chat.
              </EmptyStateDescription>
            </EmptyStateHeader>
          </EmptyState>
        </Card>
        <WaysToAdd />
      </Shell>
    );
  }

  const pieces = cart.reduce((sum, l) => sum + l.qty, 0);
  const known = cart.every(
    (l) => l.model.gramsEach !== undefined && l.model.minutesEach !== undefined,
  );
  const grams = cart.reduce(
    (sum, l) => sum + (l.model.gramsEach ?? 0) * l.qty,
    0,
  );
  const minutes = cart.reduce(
    (sum, l) => sum + (l.model.minutesEach ?? 0) * l.qty,
    0,
  );
  const missingFiles = cart.filter((l) => !l.file).length;

  return (
    <Shell>
      <div className="grid items-start gap-6 lg:grid-cols-3">
        <Card className="min-w-0 lg:col-span-2">
          <ul
            aria-label="Cart"
            className="flex flex-col divide-y divide-separator"
          >
            {cart.map((line) => (
              <CartRow
                key={line.modelId}
                line={line}
                materials={materials}
                colours={colours}
              />
            ))}
          </ul>
        </Card>
        <Card aria-labelledby="summary-h">
          <Card.Header>
            <Card.Title id="summary-h" aria-level={2}>
              Summary
            </Card.Title>
          </Card.Header>
          <Card.Content className="gap-4 text-sm">
            <dl className="grid grid-cols-2 gap-y-2">
              <dt className="text-muted">Models</dt>
              <dd className="text-right tabular-nums">{cart.length}</dd>
              <dt className="text-muted">Pieces</dt>
              <dd className="text-right tabular-nums">{pieces}</dd>
              {known ? (
                <>
                  <dt className="text-muted">Est. filament</dt>
                  <dd className="text-right tabular-nums">{grams} g</dd>
                  <dt className="text-muted">Est. print time</dt>
                  <dd className="text-right tabular-nums">
                    {formatMinutes(minutes)}
                  </dd>
                </>
              ) : null}
            </dl>
            <p className="text-muted">
              The Maker who accepts gives one total for everything. You pay
              after they accept, before they print.
            </p>
          </Card.Content>
          <Card.Footer className="flex-col gap-2">
            {missingFiles > 0 ? (
              <>
                <Button fullWidth isDisabled aria-describedby="files-needed">
                  Choose Makers
                </Button>
                <p id="files-needed" className="text-sm text-muted">
                  {missingFiles === 1
                    ? "Add the model file for 1 model to continue."
                    : `Add the model files for ${missingFiles} models to continue.`}
                </p>
              </>
            ) : (
              /* Sending to Makers needs an account; the cart itself doesn't. */
              <Link
                href={
                  loggedIn
                    ? "/dashboard/cart/makers"
                    : serializeLogin("/login", { reason: "cart" })
                }
                className={buttonVariants({ fullWidth: true })}
              >
                Choose Makers
              </Link>
            )}
          </Card.Footer>
        </Card>
      </div>
    </Shell>
  );
}

function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-col gap-6 pt-6">
      <header className="flex flex-col gap-1">
        <h1 className="font-semibold text-2xl">Cart</h1>
        <p className="text-muted text-sm">
          Everything here goes out as one order, to Makers you choose.
        </p>
      </header>
      {children}
    </div>
  );
}

function CartRow({
  line,
  materials,
  colours,
}: {
  line: CartLine;
  materials: Material[];
  colours: Colour[];
}) {
  const { loggedIn, setQty, removeLine, upsertLine, setLineFile } =
    useCustomerStore();
  const [editing, setEditing] = useState(false);
  const [isPending, startTransition] = useTransition();
  const fileInput = useRef<HTMLInputElement>(null);
  const colour = colours.find((c) => c.id === line.colourId);
  const material =
    materials.find((m) => m.id === line.material)?.name ??
    line.material.toUpperCase();

  const remove = () => {
    removeLine(line.modelId);
    toast(`Removed ${line.model.name}`, {
      actionProps: { children: "Undo", onPress: () => upsertLine(line) },
    });
  };

  const addFile = (picked: File) =>
    startTransition(async () => {
      try {
        const result = await uploadModelFile(picked);
        if ("error" in result) toast.danger(result.error);
        else {
          setLineFile(line.modelId, result.file);
          toast.success(`Added the file for ${line.model.name}`);
        }
      } catch (e) {
        if (isRedirect(e)) throw e;
        toast.danger(
          "Your file didn't upload. Check your connection and try again.",
        );
      }
    });

  return (
    <li className="flex flex-wrap items-center gap-4 p-4">
      <ModelTile model={line.model} className="size-16" />
      <div className="flex min-w-0 grow basis-48 flex-col gap-1">
        <p className="truncate font-medium">{line.model.name}</p>
        <p className="flex items-center gap-2 text-sm text-muted">
          <span
            aria-hidden="true"
            className="size-3 shrink-0 rounded-full border border-border"
            style={{ backgroundColor: colour?.hex }}
          />
          {material}, {colour?.name ?? "colour not available"}
        </p>
        {line.note ? (
          <p className="truncate text-sm text-muted">Note: {line.note}</p>
        ) : null}
        {line.file ? (
          <p className="flex items-center gap-2 text-sm text-muted">
            <FileIcon aria-hidden="true" className="size-3 shrink-0" />
            <span className="truncate">{line.file.name}</span>
            <span className="shrink-0 tabular-nums">
              {formatBytes(line.file.sizeBytes)}
            </span>
          </p>
        ) : (
          <>
            <p className="text-sm text-warning">Model file needed</p>
            <p className="text-sm text-muted">
              {line.model.url
                ? "Download the model file from the site it came from, then add it here."
                : "Add the model file from your computer to send it to Makers."}
            </p>
            {line.model.url ? (
              <ModelLink url={line.model.url} className="text-sm" />
            ) : null}
          </>
        )}
      </div>
      <NumberField
        value={line.qty}
        onChange={(n) => {
          if (typeof n === "number" && !Number.isNaN(n))
            setQty(line.modelId, n);
        }}
        minValue={1}
        maxValue={MAX_QTY}
        aria-label={`Quantity of ${line.model.name}`}
      >
        <Label className="sr-only">Quantity</Label>
        <NumberField.Group>
          <NumberField.DecrementButton aria-label="Decrease quantity" />
          <NumberField.Input className="w-12 tabular-nums" />
          <NumberField.IncrementButton aria-label="Increase quantity" />
        </NumberField.Group>
      </NumberField>
      <div className="flex gap-1">
        {line.file ? null : !loggedIn ? (
          // Files are kept with the account, so log in first.
          <Link
            href={serializeLogin("/login", { reason: "cart" })}
            aria-label={`Log in to add the file for ${line.model.name}`}
            className={buttonVariants({ variant: "secondary", size: "sm" })}
          >
            Add file
          </Link>
        ) : (
          <>
            <input
              ref={fileInput}
              type="file"
              accept={MODEL_FILE_TYPES}
              className="sr-only"
              tabIndex={-1}
              aria-hidden="true"
              onChange={(e) => {
                const picked = e.target.files?.[0];
                if (picked) addFile(picked);
                e.target.value = "";
              }}
            />
            <Button
              variant="secondary"
              size="sm"
              isPending={isPending}
              aria-label={`Add file for ${line.model.name}`}
              onPress={() => fileInput.current?.click()}
            >
              {({ isPending }) => (
                <>
                  {isPending ? <Spinner color="current" size="sm" /> : null}
                  {isPending ? "Uploading…" : "Add file"}
                </>
              )}
            </Button>
          </>
        )}
        <Button variant="ghost" size="sm" onPress={() => setEditing(true)}>
          Edit
        </Button>
        <Button variant="ghost" size="sm" onPress={remove}>
          Remove
        </Button>
      </div>
      {editing ? (
        <AddToCartModal
          model={line.model}
          materials={materials}
          colours={colours}
          isOpen={editing}
          onOpenChange={setEditing}
        />
      ) : null}
    </li>
  );
}
