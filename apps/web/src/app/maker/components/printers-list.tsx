"use client";

import {
  Alert,
  AlertDialog,
  Button,
  buttonVariants,
  Chip,
} from "@heroui/react";
import { isRedirect } from "@web/components/is-redirect";
import { removePrinterAction } from "@web/lib/actions";
import type { Printer, PrinterTechnology } from "@web/lib/data/types";
import { Camera, CircleCheck } from "lucide-react";
import NextLink from "next/link";
import { useState, useTransition } from "react";
import { serializeOnboarding } from "../onboarding/search-params";

const TECHNOLOGY_LABEL: Record<PrinterTechnology, string> = {
  FDM: "Filament",
  SLA: "Resin",
  MSLA: "Resin",
  SLS: "Powder",
};

/** Printer name as customers see it; "Other" isn't a brand. */
const printerName = (p: Printer) =>
  p.brand === "Other" ? p.model : `${p.brand} ${p.model}`;

type Props = {
  printers: Printer[];
  /** Coming from Profile: the printer form goes back there after saving. */
  fromProfile?: boolean;
};

export function PrintersList({ printers, fromProfile }: Props) {
  const [removing, setRemoving] = useState<Printer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const from = fromProfile ? "profile" : null;

  function remove(printer: Printer) {
    setRemoving(null);
    setError(null);
    startTransition(async () => {
      try {
        const result = await removePrinterAction(printer.id);
        if (!result.ok) setError(result.error);
      } catch (e) {
        if (isRedirect(e)) throw e;
        setError(
          "Couldn't remove the printer. Check your connection and try again.",
        );
      }
    });
  }

  return (
    <div className="flex flex-col gap-4">
      {printers.length > 0 && (
        <ul className="flex flex-col divide-y divide-separator">
          {printers.map((p) => {
            const name = printerName(p);
            const [w, d, h] = p.buildVolumeMm;
            const photo = p.photos?.printer;
            return (
              <li key={p.id} className="flex items-center gap-2 py-4">
                <div className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-default-soft">
                  {/* The list has only SAVED_PHOTO, not the photo itself */}
                  {photo ? (
                    <CircleCheck
                      aria-hidden="true"
                      className="size-5 text-success"
                    />
                  ) : (
                    <Camera aria-hidden="true" className="size-5 text-muted" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{p.nickname || name}</p>
                  <p className="text-sm text-muted">
                    {p.nickname ? `${name} · ` : ""}
                    {TECHNOLOGY_LABEL[p.technology]} ·{" "}
                    <span className="font-mono tabular-nums">
                      {w} × {d} × {h} mm
                    </span>
                    {p.multiColour ? " · Several colours" : ""}
                  </p>
                  {!photo && (
                    <Chip
                      size="sm"
                      color="warning"
                      variant="soft"
                      className="mt-1"
                    >
                      Photo needed
                    </Chip>
                  )}
                </div>
                <NextLink
                  href={serializeOnboarding("/maker/onboarding", {
                    step: "printers",
                    printer: p.id,
                    from,
                  })}
                  aria-label={`${photo ? "Edit" : "Add a photo of"} ${p.nickname || name}`}
                  className={buttonVariants({
                    variant: photo ? "ghost" : "outline",
                    size: "sm",
                  })}
                >
                  {photo ? "Edit" : "Add photo"}
                </NextLink>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={`Remove ${p.nickname || name}`}
                  isDisabled={isPending}
                  onPress={() => setRemoving(p)}
                >
                  Remove
                </Button>
              </li>
            );
          })}
        </ul>
      )}

      {error && (
        <Alert status="danger">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>Not removed</Alert.Title>
            <Alert.Description>{error}</Alert.Description>
          </Alert.Content>
        </Alert>
      )}

      <div>
        <NextLink
          href={serializeOnboarding("/maker/onboarding", {
            step: "printers",
            printer: "new",
            from,
          })}
          className={buttonVariants({ variant: "outline" })}
        >
          Add a printer
        </NextLink>
      </div>

      <AlertDialog.Backdrop
        isOpen={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
      >
        <AlertDialog.Container>
          <AlertDialog.Dialog className="sm:max-w-sm">
            <AlertDialog.Header>
              <AlertDialog.Icon status="danger" />
              <AlertDialog.Heading>Remove this printer?</AlertDialog.Heading>
            </AlertDialog.Header>
            <AlertDialog.Body>
              <p>
                You won't get requests that only fit{" "}
                {removing && (removing.nickname || printerName(removing))}. Jobs
                you've already accepted aren't affected.
              </p>
            </AlertDialog.Body>
            <AlertDialog.Footer>
              <Button slot="close" variant="tertiary">
                Keep it
              </Button>
              <Button
                variant="danger"
                onPress={() => removing && remove(removing)}
              >
                Remove printer
              </Button>
            </AlertDialog.Footer>
          </AlertDialog.Dialog>
        </AlertDialog.Container>
      </AlertDialog.Backdrop>
    </div>
  );
}
