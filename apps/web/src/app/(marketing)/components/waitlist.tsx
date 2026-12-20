"use client";

import {
  Button,
  buttonVariants,
  Description,
  FieldError,
  Input,
  Label,
  TextField,
} from "@heroui/react";
import brand from "@tinkroo/brand";
import { Check, CircleAlert, Printer, ShoppingBag } from "lucide-react";
import Link from "next/link";
import {
  type ReactNode,
  useEffect,
  useRef,
  useState,
  useTransition,
} from "react";
import { joinWaitlistAction, type WaitlistSignup } from "../actions";

type Role = "customer" | "maker";

type Interest = WaitlistSignup["interests"][number];

/** Must match waitlistInterests in the schema; the Interest type checks it. */
const INTERESTS: Interest[] = [
  "Replacement parts",
  "Cosplay & props",
  "Home & desk",
  "Gifts",
  "Tabletop minis",
];

const ROLES: {
  value: Role;
  icon: ReactNode;
  title: string;
  description: string;
}[] = [
  {
    value: "customer",
    icon: <ShoppingBag />,
    title: "I want things printed",
    description: "Use the app to send models to Makers nearby",
  },
  {
    value: "maker",
    icon: <Printer />,
    title: "I have a 3D printer",
    description: "Print orders for people in your area",
  },
];

/** Anchor the page's "Become a maker" links point at (page.tsx); it picks the maker role. */
const MAKER_ANCHOR = "become-maker";

const STEP = "text-[13px] font-semibold text-muted";
const STEP_TITLE = "text-[1.1875rem] font-bold";
const NOTE =
  "rounded-xl bg-default px-4 py-4 text-[15px] text-default-soft-foreground";
const TEXT_BUTTON =
  "min-h-11 cursor-pointer text-[1.0625rem] font-semibold text-link underline underline-offset-4 hover:text-[#9a3412]";
const FIELD_INPUT = "h-12 text-[1.0625rem]";

function validateEmail(value: string) {
  const v = value.trim();
  if (!v) return "Enter your email so we can tell you when it opens.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) {
    return "That email doesn’t look complete. Check for a typo, like a missing @ or domain.";
  }
  return "";
}

/** Waitlist sign-up, saved by joinWaitlistAction. Joining again with the same email updates it. */
export function Waitlist() {
  const [role, setRole] = useState<Role | null>(null);
  const [email, setEmail] = useState("");
  const [printer, setPrinter] = useState("");
  const [area, setArea] = useState("");
  const [interests, setInterests] = useState<Interest[]>([]);
  const [error, setError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [editing, setEditing] = useState(false);
  const [addedMaker, setAddedMaker] = useState(false);
  const [isPending, startTransition] = useTransition();
  const emailRef = useRef<HTMLInputElement>(null);
  const printerRef = useRef<HTMLInputElement>(null);
  /** What to focus after the next render, when the view changes under the user. */
  const focusNext = useRef<(() => HTMLElement | null) | null>(null);

  const isCustomer = role === "customer";
  const isMaker = role === "maker";
  const both = isCustomer && addedMaker;
  const showPrinter = isMaker || both;

  // The hero links pick a role as they scroll here.
  useEffect(() => {
    const pick = () => {
      if (window.location.hash === `#${MAKER_ANCHOR}`) setRole("maker");
      else if (window.location.hash === "#waitlist")
        setRole((r) => r ?? "customer");
    };
    pick();
    window.addEventListener("hashchange", pick);
    return () => window.removeEventListener("hashchange", pick);
  }, []);

  useEffect(() => {
    if (!focusNext.current) return;
    focusNext.current()?.focus();
    focusNext.current = null;
  });

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isPending) return;
    const err = validateEmail(email);
    setError(err);
    if (err) {
      emailRef.current?.focus();
      return;
    }
    setSaveError("");
    startTransition(async () => {
      const result = await joinWaitlistAction({
        email,
        wantsPrints: isCustomer,
        isMaker: showPrinter,
        printer,
        area,
        interests: isCustomer ? interests : [],
      });
      if (!result.ok) {
        setSaveError(result.error);
        return;
      }
      focusNext.current = () => document.getElementById("wl-success-h");
      setEmail((e) => e.trim());
      setEditing(false);
      setSubmitted(true);
    });
  }

  function startOver() {
    focusNext.current = () => document.getElementById("wl-role-customer");
    setRole(null);
    setEmail("");
    setPrinter("");
    setArea("");
    setInterests([]);
    setError("");
    setSaveError("");
    setEditing(false);
    setAddedMaker(false);
    setSubmitted(false);
  }

  const announce = isPending
    ? editing
      ? "Saving your changes…"
      : "Joining the waitlist…"
    : "";

  return (
    <div className="mg-card flex flex-col gap-6 rounded-3xl bg-surface p-6 shadow-[0_0_0_1px_var(--border),0_8px_24px_rgba(28,25,23,0.06)] sm:p-8">
      {submitted ? (
        <Success
          both={both}
          isMaker={isMaker}
          isCustomer={isCustomer}
          showPrinter={showPrinter}
          email={email}
          printer={printer}
          area={area}
          interests={interests}
          onAddMaker={
            isCustomer && !addedMaker
              ? () => {
                  focusNext.current = () => printerRef.current;
                  setAddedMaker(true);
                  setEditing(true);
                  setSubmitted(false);
                }
              : undefined
          }
          onChangeAnswers={() => {
            focusNext.current = () =>
              document.getElementById(
                `wl-role-${isMaker ? "maker" : "customer"}`,
              );
            setEditing(true);
            setSubmitted(false);
          }}
          onStartOver={startOver}
        />
      ) : (
        <form
          noValidate
          onSubmit={submit}
          aria-busy={isPending}
          className="flex flex-col gap-6"
        >
          <fieldset className="flex min-w-0 flex-col gap-4">
            <legend className="mb-4 flex flex-col gap-1">
              <span aria-hidden="true" className={STEP}>
                Step 1 of 2
              </span>
              <span className={STEP_TITLE}>
                <span className="sr-only">Step 1 of 2: </span>
                Which side are you on?
              </span>
            </legend>
            <div className="grid grid-cols-[repeat(auto-fit,minmax(min(208px,100%),1fr))] gap-4">
              {ROLES.map((r) => {
                const checked = role === r.value;
                return (
                  <label
                    key={r.value}
                    className={`flex min-h-32 cursor-pointer flex-col gap-2 rounded-[18px] bg-surface p-4 outline-offset-3 outline-link has-focus-visible:outline-2 forced-colors:has-checked:outline-3 forced-colors:has-checked:outline-[Highlight] ${checked ? "shadow-[0_0_0_2px_var(--foreground)]" : "shadow-[0_0_0_1px_var(--border)]"}`}
                  >
                    <input
                      id={`wl-role-${r.value}`}
                      className="sr-only"
                      type="radio"
                      name="role"
                      value={r.value}
                      checked={checked}
                      onChange={() => {
                        setRole(r.value);
                        setError("");
                      }}
                      aria-labelledby={`wl-role-${r.value}-t`}
                      aria-describedby={`wl-role-${r.value}-d`}
                    />
                    <span className="flex w-full items-center justify-between">
                      <span
                        aria-hidden="true"
                        className="[&>svg]:size-7 [&>svg]:stroke-[1.8]"
                      >
                        {r.icon}
                      </span>
                      <span
                        aria-hidden="true"
                        className={`flex size-7 shrink-0 items-center justify-center rounded-full ${checked ? "bg-foreground" : "bg-surface shadow-[inset_0_0_0_2px_var(--muted)]"}`}
                      >
                        {checked ? (
                          <Check
                            className="mg-pop-in size-4 text-background"
                            strokeWidth={3}
                          />
                        ) : null}
                      </span>
                    </span>
                    <span
                      id={`wl-role-${r.value}-t`}
                      className="text-[1.0625rem] font-bold"
                    >
                      {r.title}
                    </span>
                    <span
                      id={`wl-role-${r.value}-d`}
                      className="text-[15px] leading-[1.45] text-muted"
                    >
                      {r.description}
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          {role ? (
            <fieldset className="mg-enter flex min-w-0 flex-col gap-4 border-t border-separator pt-6">
              <legend className="float-left mb-1 flex w-full flex-col gap-1">
                <span aria-hidden="true" className={STEP}>
                  Step 2 of 2
                </span>
                <span className={STEP_TITLE}>
                  <span className="sr-only">Step 2 of 2: </span>
                  Where should we reach you?
                </span>
              </legend>
              <TextField
                fullWidth
                isRequired
                name="email"
                type="email"
                autoComplete="email"
                inputMode="email"
                value={email}
                onChange={(v) => {
                  setEmail(v);
                  if (error && !validateEmail(v)) setError("");
                }}
                onBlur={() => {
                  if (email.trim() || error) setError(validateEmail(email));
                }}
                isInvalid={Boolean(error)}
                className="clear-both"
              >
                <Label className="text-[15px] font-semibold">Email</Label>
                <Input
                  ref={emailRef}
                  className={FIELD_INPUT}
                  placeholder="you@example.com"
                />
                <FieldError className="flex items-start gap-2 text-[15px]">
                  <CircleAlert
                    aria-hidden="true"
                    className="mt-0.5 size-[18px] shrink-0"
                  />
                  <span>{error}</span>
                </FieldError>
              </TextField>
              <div className="grid grid-cols-[repeat(auto-fit,minmax(min(208px,100%),1fr))] gap-4">
                {showPrinter ? (
                  <TextField
                    fullWidth
                    name="printer"
                    className="mg-enter"
                    value={printer}
                    onChange={setPrinter}
                  >
                    <Label className="text-[15px] font-semibold">
                      Printer model{" "}
                      <span className="font-normal text-muted">(optional)</span>
                    </Label>
                    <Input ref={printerRef} className={FIELD_INPUT} />
                    <Description className="text-[13px] leading-snug">
                      Helps us match you with jobs. The make and model are
                      usually on the printer.
                    </Description>
                  </TextField>
                ) : null}
                <TextField
                  fullWidth
                  name="area"
                  autoComplete="address-level2"
                  value={area}
                  onChange={setArea}
                >
                  <Label className="text-[15px] font-semibold">
                    Area or neighbourhood{" "}
                    <span className="font-normal text-muted">(optional)</span>
                  </Label>
                  <Input className={FIELD_INPUT} placeholder="e.g. Tampines" />
                </TextField>
              </div>
              {isCustomer ? (
                <fieldset className="flex min-w-0 flex-col gap-2">
                  <legend className="mb-2 text-[15px] font-semibold">
                    What would you print first?{" "}
                    <span className="font-normal text-muted">
                      (optional, pick any)
                    </span>
                  </legend>
                  <div className="flex flex-wrap gap-2">
                    {INTERESTS.map((label) => {
                      const on = interests.includes(label);
                      return (
                        <button
                          key={label}
                          type="button"
                          aria-pressed={on}
                          onClick={() =>
                            setInterests((prev) =>
                              on
                                ? prev.filter((p) => p !== label)
                                : [...prev, label],
                            )
                          }
                          className={`inline-flex h-11 cursor-pointer items-center gap-2 rounded-full px-4 text-[15px] font-semibold outline-offset-3 outline-link focus-visible:outline-2 forced-colors:aria-pressed:outline-3 forced-colors:aria-pressed:outline-[Highlight] ${on ? "border-2 border-foreground bg-foreground text-background" : "border border-[var(--field-border)] bg-surface text-foreground"}`}
                        >
                          {on ? (
                            <Check
                              aria-hidden="true"
                              className="mg-pop-in size-4"
                              strokeWidth={3}
                            />
                          ) : null}
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </fieldset>
              ) : null}
              {editing ? (
                <p className={NOTE}>
                  You're already on the list. This updates your details.
                </p>
              ) : null}
              <div className="flex flex-col gap-4">
                {saveError ? (
                  <p role="alert" className="font-medium text-danger">
                    {saveError}
                  </p>
                ) : null}
                <Button
                  type="submit"
                  size="lg"
                  fullWidth
                  isPending={isPending}
                  className="h-13 text-[1.0625rem] md:h-13"
                >
                  {isPending
                    ? editing
                      ? "Saving…"
                      : "Joining…"
                    : editing
                      ? "Save changes"
                      : isMaker
                        ? "Join as a Maker"
                        : "Join the waitlist"}
                </Button>
                <p className="text-[13px] leading-normal text-muted">
                  We'll only email you about {brand.name} opening near you.
                  Nothing to pay.{" "}
                  <Link href="/privacy" className="text-link underline">
                    Privacy notice
                  </Link>
                </p>
              </div>
            </fieldset>
          ) : (
            <p className={NOTE}>
              Choose one to continue. You can change it later.
            </p>
          )}
        </form>
      )}
      <output aria-live="polite" className="sr-only">
        {announce}
      </output>
    </div>
  );
}

function Success({
  both,
  isMaker,
  isCustomer,
  showPrinter,
  email,
  printer,
  area,
  interests,
  onAddMaker,
  onChangeAnswers,
  onStartOver,
}: {
  both: boolean;
  isMaker: boolean;
  isCustomer: boolean;
  showPrinter: boolean;
  email: string;
  printer: string;
  area: string;
  interests: Interest[];
  onAddMaker?: () => void;
  onChangeAnswers: () => void;
  onStartOver: () => void;
}) {
  const rows = [
    {
      label: "Role",
      value: both
        ? "I want things printed, and I have a 3D printer"
        : isMaker
          ? "Maker, I have a 3D printer"
          : "I want things printed",
    },
    { label: "Email", value: email },
    ...(isCustomer
      ? [
          {
            label: "First print",
            value: interests.length ? interests.join(", ") : "Not given",
          },
        ]
      : []),
    ...(showPrinter
      ? [{ label: "Printer", value: printer.trim() || "Not given" }]
      : []),
    { label: "Area", value: area.trim() || "Not given" },
  ];
  return (
    <div className="mg-enter flex flex-col gap-6">
      <div className="flex flex-col gap-4">
        <span className="flex items-center gap-2 text-[15px] font-semibold text-success">
          <span
            aria-hidden="true"
            className="mg-pop-in flex size-8 items-center justify-center rounded-full bg-success-soft"
          >
            <Check className="size-[18px]" strokeWidth={2.6} />
          </span>
          You're on the list
        </span>
        <h3
          id="wl-success-h"
          tabIndex={-1}
          className="text-2xl leading-[1.2] font-extrabold tracking-[-0.02em] outline-none"
        >
          {both
            ? "Thanks. We’ll tell you when you can send your first print and start taking requests."
            : isMaker
              ? "Thanks. We’ll tell you when you can start taking requests."
              : "Thanks. We’ll tell you when you can send your first print."}
        </h3>
      </div>
      <dl className="overflow-hidden rounded-[18px] bg-surface text-[1.0625rem] shadow-[0_0_0_1px_var(--border)]">
        {rows.map((r) => (
          <div
            key={r.label}
            className="grid grid-cols-[128px_minmax(0,1fr)] gap-x-4 gap-y-1 border-b border-separator px-4 py-4 last:border-b-0"
          >
            <dt className="text-[15px] text-muted">{r.label}</dt>
            <dd className="[overflow-wrap:anywhere]">{r.value}</dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-col gap-2">
        <h4 className="text-[1.0625rem] font-bold">What happens next</h4>
        <p className="text-[1.0625rem] leading-[1.55] text-muted">
          {both
            ? `We’ll email you when ${brand.name} opens near you, with a link to download the app for iOS or Android, and a link to the Maker website where you add your printer, filament and pickup postal code.`
            : isMaker
              ? `We’ll email you when ${brand.name} opens near you, with a link to the Maker website where you add your printer, filament and pickup postal code.`
              : `We’ll email you when ${brand.name} opens near you, with a link to download the app for iOS or Android.`}
        </p>
      </div>
      <div className="flex flex-wrap gap-x-6 gap-y-1">
        {onAddMaker ? (
          <button type="button" onClick={onAddMaker} className={TEXT_BUTTON}>
            Also have a printer? Add Maker details
          </button>
        ) : null}
        <button type="button" onClick={onChangeAnswers} className={TEXT_BUTTON}>
          Change answers
        </button>
      </div>
      <p className={NOTE}>
        Know someone with a 3D printer? Tell them about {brand.name}.
      </p>
      <div className="flex flex-col gap-1 border-t border-separator pt-4">
        <button
          type="button"
          onClick={onStartOver}
          className={`${buttonVariants({ variant: "outline" })} h-11 self-start bg-surface px-6 text-[15px] font-semibold md:h-11`}
        >
          Sign up another email
        </button>
        <p className="text-[13px] text-muted">
          Your first signup stays on the list.
        </p>
      </div>
    </div>
  );
}
