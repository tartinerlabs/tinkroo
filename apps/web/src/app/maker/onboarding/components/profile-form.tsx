"use client";

import {
  Alert,
  Button,
  buttonVariants,
  Description,
  FieldError,
  Fieldset,
  Form,
  Input,
  Label,
  NumberField,
  Radio,
  RadioGroup,
  TextField,
} from "@heroui/react";
import { isRedirect } from "@web/components/is-redirect";
import { saveMakerProfileAction } from "@web/lib/actions";
import type { MakerKind, MakerProfile } from "@web/lib/data/types";
import type { Route } from "next";
import NextLink from "next/link";
import { type FormEvent, useState, useTransition } from "react";

type Props = {
  profile?: MakerProfile;
  /** Where to go after saving. */
  next: string;
  cancelHref: Route;
};

export function ProfileForm({ profile, next, cancelHref }: Props) {
  const [displayName, setDisplayName] = useState(profile?.displayName ?? "");
  const [kind, setKind] = useState<MakerKind | "">(profile?.kind ?? "");
  const [uen, setUen] = useState(profile?.uen ?? "");
  const [years, setYears] = useState(profile?.yearsExperience ?? Number.NaN);
  const [hours, setHours] = useState(profile?.hours ?? "");
  const [phone, setPhone] = useState(profile?.phone ?? "");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    if (!kind) {
      setError("Choose whether you're an individual or a registered business.");
      return;
    }
    startTransition(async () => {
      try {
        const result = await saveMakerProfileAction(
          {
            displayName,
            kind,
            uen: kind === "business" ? uen : undefined,
            yearsExperience: Number.isNaN(years) ? undefined : years,
            hours,
            phone,
          },
          next,
        );
        if (!result.ok) setError(result.error);
      } catch (e) {
        if (isRedirect(e)) throw e;
        setError("Couldn't save. Check your connection and try again.");
      }
    });
  }

  return (
    <Form onSubmit={submit} className="flex flex-col gap-6">
      <Fieldset>
        <Fieldset.Legend>Customers see</Fieldset.Legend>
        <Description>
          Your name, experience and hours. They help customers choose you.
        </Description>
        <Fieldset.Group className="flex flex-col gap-4">
          <TextField
            name="displayName"
            value={displayName}
            onChange={setDisplayName}
            isRequired
            maxLength={60}
            className="max-w-md"
            fullWidth
          >
            <Label>Your name or company name</Label>
            <Input placeholder="Jun Hao Prints" />
            <Description>
              The name customers see when they pick you.
            </Description>
            <FieldError />
          </TextField>

          <NumberField
            name="yearsExperience"
            value={years}
            onChange={setYears}
            minValue={0}
            maxValue={60}
            formatOptions={{ maximumFractionDigits: 0 }}
            className="w-48"
          >
            <Label>Years of 3D printing (optional)</Label>
            <NumberField.Group>
              <NumberField.Input className="font-mono tabular-nums" />
            </NumberField.Group>
            <FieldError />
          </NumberField>

          <TextField
            name="hours"
            value={hours}
            onChange={setHours}
            maxLength={120}
            className="max-w-md"
            fullWidth
          >
            <Label>Opening hours (recommended)</Label>
            <Input placeholder="Weekdays 7-10 pm, weekends 10 am-6 pm" />
            <Description>
              When you reply to messages and customers can collect.
            </Description>
            <FieldError />
          </TextField>
        </Fieldset.Group>
      </Fieldset>

      <Fieldset>
        <Fieldset.Legend>Only Tinkroo sees</Fieldset.Legend>
        <Fieldset.Group className="flex flex-col gap-4">
          <RadioGroup
            name="kind"
            value={kind}
            onChange={(v) => setKind(v as MakerKind)}
            isRequired
          >
            <Label>You print as</Label>
            <Radio value="individual">
              <Radio.Content>
                <Radio.Control>
                  <Radio.Indicator />
                </Radio.Control>
                An individual
              </Radio.Content>
            </Radio>
            <Radio value="business">
              <Radio.Content>
                <Radio.Control>
                  <Radio.Indicator />
                </Radio.Control>
                A registered business
              </Radio.Content>
            </Radio>
          </RadioGroup>

          {kind === "business" && (
            <TextField
              name="uen"
              value={uen}
              onChange={setUen}
              isRequired
              maxLength={12}
              className="max-w-xs"
              fullWidth
            >
              <Label>Business registration number (UEN)</Label>
              <Input className="font-mono uppercase" placeholder="201912345K" />
              <Description>
                The 9 or 10 letters and numbers from ACRA.
              </Description>
              <FieldError />
            </TextField>
          )}

          <TextField
            name="phone"
            type="tel"
            value={phone}
            onChange={setPhone}
            maxLength={20}
            className="max-w-xs"
            fullWidth
          >
            <Label>Phone number (optional)</Label>
            <Input placeholder="9123 4567" />
            <Description>
              Only Tinkroo sees this, in case we need to reach you about an
              order.
            </Description>
            <FieldError />
          </TextField>

          <p className="text-sm text-default-soft-foreground">
            <span className="font-medium">Country:</span> Singapore. You set
            your pickup area separately.
          </p>
        </Fieldset.Group>
      </Fieldset>

      {error && (
        <Alert status="danger">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>Not saved</Alert.Title>
            <Alert.Description>{error}</Alert.Description>
          </Alert.Content>
        </Alert>
      )}

      <div className="flex gap-2">
        <Button type="submit" isPending={isPending}>
          Save details
        </Button>
        <NextLink
          href={cancelHref}
          className={buttonVariants({ variant: "outline" })}
        >
          Cancel
        </NextLink>
      </div>
    </Form>
  );
}
