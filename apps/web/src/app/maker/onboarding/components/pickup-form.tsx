"use client";

import {
  Button,
  buttonVariants,
  Description,
  FieldError,
  Form,
  Input,
  Label,
  ListBox,
  Select,
  TextField,
} from "@heroui/react";
import { isRedirect } from "@web/components/is-redirect";
import { updatePickupLocationAction } from "@web/lib/actions";
import NextLink from "next/link";
import { type FormEvent, useState, useTransition } from "react";

type Props = {
  postalCode: string;
  /** The postal code on their customer profile, offered as a shortcut. */
  savedPostalCode: string;
  /** Saved area, or "" before the pickup step is done. */
  area: string;
  areas: string[];
  /** Where to go after saving. */
  next: string;
};

export function PickupForm({
  postalCode,
  savedPostalCode,
  area,
  areas,
  next,
}: Props) {
  const [code, setCode] = useState(postalCode);
  // Only asked for when we can't tell the area from the postal code.
  const [pickArea, setPickArea] = useState<string | null>(null);
  const [askArea, setAskArea] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const shownArea = code.trim() === postalCode ? area : "";

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const postal = code.trim();
    startTransition(async () => {
      try {
        const result = await updatePickupLocationAction(
          {
            postalCode: postal,
            area: askArea && pickArea ? pickArea : undefined,
          },
          next,
        );
        if (!result.ok) {
          // A valid code we can't place: let the owner choose the area.
          if (/^\d{6}$/.test(postal)) setAskArea(true);
          setError(result.error);
        }
      } catch (e) {
        if (isRedirect(e)) throw e;
        setError("Couldn't save. Check your connection and try again.");
      }
    });
  }

  function changeCode(v: string) {
    setCode(v);
    setAskArea(false);
    setPickArea(null);
  }

  const codeError = error && !askArea ? error : null;
  const areaError = error && askArea && !pickArea ? error : null;

  return (
    <Form onSubmit={submit} className="flex flex-col gap-6">
      <div className="grid items-start gap-6 md:grid-cols-2">
        <div className="flex flex-col gap-2">
          <TextField
            name="postalCode"
            autoComplete="postal-code"
            inputMode="numeric"
            maxLength={6}
            value={code}
            onChange={changeCode}
            isInvalid={Boolean(codeError)}
            fullWidth
          >
            <Label>Pickup postal code</Label>
            <Input className="font-mono tabular-nums" />
            <Description>6 digits</Description>
            <FieldError>{codeError}</FieldError>
          </TextField>
          {savedPostalCode && code.trim() !== savedPostalCode && (
            <Button
              variant="ghost"
              size="sm"
              className="self-start"
              onPress={() => changeCode(savedPostalCode)}
            >
              Use{" "}
              <span className="font-mono tabular-nums">{savedPostalCode}</span>{" "}
              (your saved postal code)
            </Button>
          )}
          {askArea ? (
            <Select
              fullWidth
              value={pickArea}
              onChange={(key) => typeof key === "string" && setPickArea(key)}
              isInvalid={Boolean(areaError)}
            >
              <Label>Area</Label>
              <Select.Trigger>
                <Select.Value />
                <Select.Indicator />
              </Select.Trigger>
              <Select.Popover>
                <ListBox>
                  {areas.map((a) => (
                    <ListBox.Item key={a} id={a} textValue={a}>
                      {a}
                      <ListBox.ItemIndicator />
                    </ListBox.Item>
                  ))}
                </ListBox>
              </Select.Popover>
              <Description>Shown to customers choosing a Maker</Description>
              <FieldError>{areaError}</FieldError>
            </Select>
          ) : (
            <p className="text-sm text-default-soft-foreground">
              {shownArea ? (
                <>
                  Area shown to customers:{" "}
                  <strong className="font-medium text-foreground">
                    {shownArea}
                  </strong>
                </>
              ) : (
                "We set the area customers see from your postal code."
              )}
            </p>
          )}
        </div>
        <div className="flex flex-col gap-2 rounded-xl bg-default-soft p-4 text-sm text-default-soft-foreground">
          <h3 className="font-semibold text-foreground">Who sees what</h3>
          <p>
            Before you accept: your area
            {shownArea ? ` (${shownArea})` : ""} and rough distance.
          </p>
          <p>
            After you accept: that customer also gets your pickup postal code.
          </p>
          <p>
            Never shown: your street, block or unit. Agree the exact meeting
            spot in chat.
          </p>
        </div>
      </div>
      <div className="flex gap-2">
        <Button type="submit" isPending={isPending}>
          Save pickup area
        </Button>
        <NextLink
          href="/maker/onboarding"
          className={buttonVariants({ variant: "outline" })}
        >
          Cancel
        </NextLink>
      </div>
    </Form>
  );
}
