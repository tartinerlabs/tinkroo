"use client";

import {
  Alert,
  AlertDialog,
  Button,
  Description,
  FieldError,
  Label,
  Modal,
  Radio,
  RadioGroup,
  Spinner,
  Tag,
  TagGroup,
  TextArea,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  toast,
} from "@heroui/react";
import {
  Elements,
  PaymentElement,
  useElements,
  useStripe,
} from "@stripe/react-stripe-js";
import type { Stripe, StripeError } from "@stripe/stripe-js";
import { loadStripe } from "@stripe/stripe-js/pure";
import {
  confirmPaymentAction,
  declinePriceAction,
  rateOrderAction,
  reportProblemAction,
  sendOrderMessageAction,
  startPaymentAction,
} from "@web/lib/actions";
import type {
  Order,
  PaymentMethod,
  RatingTag,
  ReportReason,
} from "@web/lib/data/types";
import {
  formatDateTime,
  formatSgd,
  modelSite,
  REPORT_LABEL,
} from "@web/lib/format";
import { Star } from "lucide-react";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useState, useTransition } from "react";
import { useCustomerStore } from "../../../components/customer-store";

/** Shows a failed action's message inside the open dialog. */
function ErrorAlert({ error }: { error?: string }) {
  return (
    <div aria-live="polite" className="empty:hidden">
      {error ? (
        <Alert status="danger">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>{error}</Alert.Title>
          </Alert.Content>
        </Alert>
      ) : null}
    </div>
  );
}

export const PAYMENT_LABEL: Record<PaymentMethod, string> = {
  card: "Card",
  apple_pay: "Apple Pay",
  google_pay: "Google Pay",
};

/**
 * A Stripe error in plain words. Only says "you haven't been charged" where
 * Stripe guarantees it: card errors, a failed bank check and unfinished card
 * details leave the payment unpaid. A lost connection might not.
 */
function paymentErrorMessage({ type, code }: StripeError) {
  if (code === "payment_intent_authentication_failure")
    return "Your bank couldn't confirm it's you. You haven't been charged. Try again or use another card.";
  if (type === "card_error") {
    if (code === "expired_card")
      return "Your card has expired. You haven't been charged. Try another card.";
    if (code === "incorrect_cvc" || code === "invalid_cvc")
      return "The security code on your card didn't match. You haven't been charged. Check it and try again.";
    if (code === "incorrect_number" || code === "invalid_number")
      return "The card number isn't right. You haven't been charged. Check it and try again.";
    return "Your card was declined. You haven't been charged. Try another card.";
  }
  if (type === "validation_error")
    return "Check your card details above. You haven't been charged.";
  if (type === "api_connection_error")
    return "We lost the connection. Check your internet, then reload this page to see if your payment went through.";
  return "Your payment didn't go through. Try again in a moment.";
}

/** Stripe.js, loaded once per publishable key and only when someone pays. */
const stripes = new Map<string, Promise<Stripe | null>>();
const stripeFor = (publishableKey: string) => {
  let stripe = stripes.get(publishableKey);
  if (!stripe) {
    stripe = loadStripe(publishableKey);
    stripes.set(publishableKey, stripe);
  }
  return stripe;
};

/**
 * Pays the Maker's total plus the service fee with Stripe's Payment Element:
 * card, Apple Pay or Google Pay. The server sets the amount.
 */
export function PayButton({
  orderId,
  makerName,
  quoteCents,
  feeCents,
}: {
  orderId: string;
  makerName: string;
  quoteCents: number;
  feeCents: number;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [payment, setPayment] = useState<{
    clientSecret: string;
    publishableKey: string;
  }>();
  const [error, setError] = useState<string>();
  const [isPending, startTransition] = useTransition();
  /** Paying is under way inside the form, so the modal can't close. */
  const [isPaying, setIsPaying] = useState(false);
  const total = formatSgd(quoteCents + feeCents);

  const load = () => {
    setError(undefined);
    startTransition(async () => {
      const result = await startPaymentAction(orderId);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setPayment(result.data);
    });
  };

  const open = () => {
    setIsOpen(true);
    load();
  };

  return (
    <>
      <Button fullWidth onPress={open}>
        Pay {total}
      </Button>
      <Modal.Backdrop
        isOpen={isOpen}
        onOpenChange={(o) => !isPending && !isPaying && setIsOpen(o)}
      >
        <Modal.Container size="sm">
          <Modal.Dialog>
            <Modal.CloseTrigger />
            <Modal.Header>
              <Modal.Heading>Pay {total}</Modal.Heading>
            </Modal.Header>
            <Modal.Body className="flex flex-col gap-6">
              <dl className="grid grid-cols-2 gap-y-2 text-sm">
                <dt className="text-muted">{makerName}'s price</dt>
                <dd className="text-right tabular-nums">
                  {formatSgd(quoteCents)}
                </dd>
                <dt className="text-muted">Service fee</dt>
                <dd className="text-right tabular-nums">
                  {formatSgd(feeCents)}
                </dd>
                <dt className="font-medium">Total</dt>
                <dd className="text-right font-medium tabular-nums">{total}</dd>
              </dl>
              {payment ? (
                <Elements
                  stripe={stripeFor(payment.publishableKey)}
                  options={{ clientSecret: payment.clientSecret }}
                >
                  <PayForm
                    orderId={orderId}
                    makerName={makerName}
                    total={total}
                    isPractice={payment.publishableKey.startsWith("pk_test_")}
                    onPayingChange={setIsPaying}
                    onPaid={() => setIsOpen(false)}
                  />
                </Elements>
              ) : (
                <>
                  {isPending ? (
                    <div className="flex justify-center py-6">
                      <Spinner aria-label="Loading payment" />
                    </div>
                  ) : null}
                  <ErrorAlert error={error} />
                  {error && !isPending ? (
                    <div className="flex justify-end">
                      <Button onPress={load}>Try again</Button>
                    </div>
                  ) : null}
                </>
              )}
            </Modal.Body>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </>
  );
}

/** Stripe's payment form and the Pay button, inside <Elements>. */
function PayForm({
  orderId,
  makerName,
  total,
  isPractice,
  onPayingChange,
  onPaid,
}: {
  orderId: string;
  makerName: string;
  total: string;
  /** Stripe test keys: no real money moves. */
  isPractice: boolean;
  onPayingChange: (isPaying: boolean) => void;
  onPaid: () => void;
}) {
  const stripe = useStripe();
  const elements = useElements();
  const [isReady, setIsReady] = useState(false);
  const [error, setError] = useState<string>();
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    onPayingChange(isPending);
    return () => onPayingChange(false);
  }, [isPending, onPayingChange]);

  const pay = () => {
    if (!stripe || !elements) return;
    setError(undefined);
    startTransition(async () => {
      // Cards that need a bank check (3D Secure) show it in a pop-up here;
      // only methods that must leave the page redirect, back to this order
      const { error: failed } = await stripe.confirmPayment({
        elements,
        confirmParams: { return_url: window.location.href },
        redirect: "if_required",
      });
      if (failed) {
        setError(paymentErrorMessage(failed));
        return;
      }
      const result = await confirmPaymentAction(orderId).catch(() => null);
      if (!result?.ok) {
        // Stripe already took the payment, so don't suggest paying again.
        setError(
          "We couldn't check your payment. Reload this page in a moment before paying again.",
        );
        return;
      }
      onPaid();
      if (result.data.paid) toast.success(`Paid ${total}`);
      else toast(`Your payment of ${total} is going through`);
    });
  };

  return (
    <div className="flex flex-col gap-6">
      <PaymentElement onReady={() => setIsReady(true)} />
      <p className="text-sm text-muted">
        Paid securely through Stripe. Tinkroo never sees your card details.{" "}
        {makerName} starts printing once you've paid.
      </p>
      {isPractice ? (
        <p className="text-sm text-muted">
          Practice payment: no real money is taken.
        </p>
      ) : null}
      <ErrorAlert error={error} />
      <div className="flex justify-end gap-2">
        <Button slot="close" variant="tertiary" isDisabled={isPending}>
          Cancel
        </Button>
        <Button
          isDisabled={!stripe || !isReady}
          isPending={isPending}
          onPress={pay}
        >
          Pay {total}
        </Button>
      </div>
    </div>
  );
}

/** Turns down the Maker's price; the order goes back to choosing Makers. */
export function DeclinePriceButton({
  orderId,
  makerName,
}: {
  orderId: string;
  makerName: string;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [isPending, startTransition] = useTransition();

  const decline = () =>
    startTransition(async () => {
      const result = await declinePriceAction(orderId);
      setIsOpen(false);
      if (!result.ok) toast.danger(result.error);
    });

  return (
    <>
      <Button variant="tertiary" fullWidth onPress={() => setIsOpen(true)}>
        Decline price
      </Button>
      <AlertDialog.Backdrop isOpen={isOpen} onOpenChange={setIsOpen}>
        <AlertDialog.Container>
          <AlertDialog.Dialog className="sm:max-w-md">
            <AlertDialog.Header>
              <AlertDialog.Icon status="warning" />
              <AlertDialog.Heading>
                Decline {makerName}'s price?
              </AlertDialog.Heading>
            </AlertDialog.Header>
            <AlertDialog.Body>
              <p>
                {makerName} won't print this order. You can choose other Makers
                for it straight after.
              </p>
            </AlertDialog.Body>
            <AlertDialog.Footer>
              <Button slot="close" variant="tertiary" isDisabled={isPending}>
                Keep price
              </Button>
              <Button variant="danger" isPending={isPending} onPress={decline}>
                Decline price
              </Button>
            </AlertDialog.Footer>
          </AlertDialog.Dialog>
        </AlertDialog.Container>
      </AlertDialog.Backdrop>
    </>
  );
}

const RATING_TAGS: { id: RatingTag; label: string }[] = [
  { id: "clean", label: "Clean prints" },
  { id: "on-time", label: "On time" },
  { id: "easy-pickup", label: "Easy pickup" },
  { id: "quick-replies", label: "Quick replies" },
  { id: "well-packed", label: "Well packed" },
];

/** Rates the Maker of a collected order, once: stars, quick tags and a comment. */
export function RateButton({
  orderId,
  makerName,
}: {
  orderId: string;
  makerName: string;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [stars, setStars] = useState(0);
  const [tags, setTags] = useState<RatingTag[]>([]);
  const [comment, setComment] = useState("");
  const [error, setError] = useState<string>();
  const [isPending, startTransition] = useTransition();

  const rate = () => {
    setError(undefined);
    startTransition(async () => {
      const result = await rateOrderAction(orderId, {
        stars,
        tags,
        comment: comment.trim() || undefined,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setIsOpen(false);
      toast.success(`Thanks for rating ${makerName}`);
    });
  };

  return (
    <>
      <Button fullWidth onPress={() => setIsOpen(true)}>
        Rate {makerName}
      </Button>
      <Modal.Backdrop
        isOpen={isOpen}
        onOpenChange={(open) => !isPending && setIsOpen(open)}
      >
        <Modal.Container size="md">
          <Modal.Dialog>
            <Modal.CloseTrigger />
            <Modal.Header>
              <Modal.Heading>How was {makerName}?</Modal.Heading>
              <p className="text-sm text-muted">
                Other customers see your stars and tags.
              </p>
            </Modal.Header>
            <Modal.Body className="flex flex-col gap-6">
              <ToggleButtonGroup
                aria-label="Stars"
                selectionMode="single"
                disallowEmptySelection
                selectedKeys={stars ? [String(stars)] : []}
                onSelectionChange={(keys) => {
                  const [key] = [...keys];
                  if (key) setStars(Number(key));
                }}
              >
                {[1, 2, 3, 4, 5].map((n) => (
                  <ToggleButton
                    key={n}
                    id={String(n)}
                    isIconOnly
                    variant="ghost"
                    aria-label={n === 1 ? "1 star" : `${n} stars`}
                  >
                    <Star
                      className={
                        n <= stars ? "fill-warning text-warning" : "text-muted"
                      }
                    />
                  </ToggleButton>
                ))}
              </ToggleButtonGroup>
              <TagGroup
                selectionMode="multiple"
                selectedKeys={tags}
                onSelectionChange={(keys) => setTags([...keys] as RatingTag[])}
              >
                <Label>What went well?</Label>
                <TagGroup.List>
                  {RATING_TAGS.map((t) => (
                    <Tag key={t.id} id={t.id}>
                      {t.label}
                    </Tag>
                  ))}
                </TagGroup.List>
              </TagGroup>
              <TextField value={comment} onChange={setComment}>
                <Label>Comment</Label>
                <TextArea rows={3} maxLength={500} />
                <Description>Optional</Description>
              </TextField>
              <ErrorAlert error={error} />
            </Modal.Body>
            <Modal.Footer>
              <Button slot="close" variant="tertiary" isDisabled={isPending}>
                Not now
              </Button>
              <Button
                isDisabled={stars === 0}
                isPending={isPending}
                onPress={rate}
              >
                Send rating
              </Button>
            </Modal.Footer>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </>
  );
}

/** Reports a problem with a paid order. The Maker isn't paid while it's open. */
export function ReportButton({ orderId }: { orderId: string }) {
  const [isOpen, setIsOpen] = useState(false);
  const [reason, setReason] = useState<ReportReason>();
  const [details, setDetails] = useState("");
  const [error, setError] = useState<string>();
  const [isPending, startTransition] = useTransition();
  const needsDetails = reason === "other" && !details.trim();

  const report = () => {
    if (!reason) return;
    setError(undefined);
    startTransition(async () => {
      const result = await reportProblemAction(
        orderId,
        reason,
        details.trim() || undefined,
      );
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setIsOpen(false);
      toast.success("Problem reported. We'll be in touch.");
    });
  };

  return (
    <>
      <Button variant="tertiary" fullWidth onPress={() => setIsOpen(true)}>
        Report a problem
      </Button>
      <Modal.Backdrop
        isOpen={isOpen}
        onOpenChange={(open) => !isPending && setIsOpen(open)}
      >
        <Modal.Container size="md">
          <Modal.Dialog>
            <Modal.CloseTrigger />
            <Modal.Header>
              <Modal.Heading>Report a problem</Modal.Heading>
              <p className="text-sm text-muted">
                We hold the Maker's payment until it's sorted out.
              </p>
            </Modal.Header>
            <Modal.Body className="flex flex-col gap-6">
              <RadioGroup
                name="reason"
                value={reason ?? null}
                onChange={(v) => setReason(v as ReportReason)}
                isRequired
              >
                <Label>What went wrong?</Label>
                {(Object.keys(REPORT_LABEL) as ReportReason[]).map((r) => (
                  <Radio key={r} value={r}>
                    <Radio.Content>
                      <Radio.Control>
                        <Radio.Indicator />
                      </Radio.Control>
                      {REPORT_LABEL[r]}
                    </Radio.Content>
                  </Radio>
                ))}
              </RadioGroup>
              <TextField
                value={details}
                onChange={setDetails}
                isRequired={reason === "other"}
              >
                <Label>Details</Label>
                <TextArea rows={4} maxLength={1000} />
                <Description>
                  {reason === "other" ? "Required" : "Optional"}
                </Description>
                <FieldError />
              </TextField>
              <ErrorAlert error={error} />
            </Modal.Body>
            <Modal.Footer>
              <Button slot="close" variant="tertiary" isDisabled={isPending}>
                Cancel
              </Button>
              <Button
                isDisabled={!reason || needsDetails}
                isPending={isPending}
                onPress={report}
              >
                Send report
              </Button>
            </Modal.Footer>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </>
  );
}

/** The receipt for a paid order. */
export function ReceiptButton({ order }: { order: Order }) {
  const [isOpen, setIsOpen] = useState(false);
  const { payment, quote } = order;
  if (!payment) return null;
  const rows: [string, ReactNode][] = [
    [
      "Receipt",
      <span key="receipt" className="font-mono">
        {payment.receiptNumber}
      </span>,
    ],
    [
      "Order",
      <span key="order" className="font-mono">
        {order.id}
      </span>,
    ],
    ["Paid", formatDateTime(payment.at)],
    ["Method", PAYMENT_LABEL[payment.method]],
    ...(quote
      ? ([
          [
            `${order.owner?.name ?? "Maker"}'s price`,
            formatSgd(quote.totalCents),
          ],
          ["Service fee", formatSgd(order.serviceFeeCents)],
        ] as [string, ReactNode][])
      : []),
  ];

  return (
    <>
      <Button variant="tertiary" fullWidth onPress={() => setIsOpen(true)}>
        View receipt
      </Button>
      <Modal.Backdrop isOpen={isOpen} onOpenChange={setIsOpen}>
        <Modal.Container size="sm">
          <Modal.Dialog>
            <Modal.CloseTrigger />
            <Modal.Header>
              <Modal.Heading>Receipt</Modal.Heading>
            </Modal.Header>
            <Modal.Body className="flex flex-col gap-4 text-sm">
              <ul className="flex flex-col gap-1">
                {order.lines.map((l) => (
                  <li key={l.id} className="flex justify-between gap-2">
                    <span>{l.name}</span>
                    <span className="tabular-nums text-muted">
                      ×{l.quantity}
                    </span>
                  </li>
                ))}
              </ul>
              <dl className="grid grid-cols-2 gap-y-2 border-t border-separator pt-4">
                {rows.map(([label, value]) => (
                  <div key={label} className="contents">
                    <dt className="text-muted">{label}</dt>
                    <dd className="text-right tabular-nums">{value}</dd>
                  </div>
                ))}
                <dt className="font-medium">Total</dt>
                <dd className="text-right font-medium tabular-nums">
                  {formatSgd(payment.totalCents)}
                </dd>
              </dl>
            </Modal.Body>
            <Modal.Footer>
              <Button variant="tertiary" onPress={() => window.print()}>
                Print
              </Button>
              <Button slot="close">Done</Button>
            </Modal.Footer>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </>
  );
}

const PICKUP_TIMES = [
  { id: "morning", label: "Morning", hours: "9 am to 12 pm" },
  { id: "afternoon", label: "Afternoon", hours: "12 to 5 pm" },
  { id: "evening", label: "Evening", hours: "5 to 9 pm" },
];

/** The next 5 days from tomorrow, e.g. "Mon 21 Dec". */
const nextDays = () =>
  [1, 2, 3, 4, 5].map((n) => {
    const d = new Date();
    d.setDate(d.getDate() + n);
    const part = (o: Intl.DateTimeFormatOptions) =>
      d.toLocaleDateString("en-SG", o);
    return `${part({ weekday: "short" })} ${d.getDate()} ${part({ month: "short" })}`;
  });

/** Asks the Maker in chat for another pickup time. Nothing changes until they agree. */
export function ChangePickupButton({
  orderId,
  makerName,
  current,
}: {
  orderId: string;
  makerName: string;
  current?: string;
}) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [days, setDays] = useState<string[]>([]);
  const [day, setDay] = useState("");
  const [time, setTime] = useState("evening");
  const [error, setError] = useState<string>();
  const [isPending, startTransition] = useTransition();

  const open = () => {
    const next = nextDays();
    setDays(next);
    setDay(next[0]);
    setError(undefined);
    setIsOpen(true);
  };

  const ask = () => {
    const label = PICKUP_TIMES.find((t) => t.id === time)?.label ?? "";
    setError(undefined);
    startTransition(async () => {
      const result = await sendOrderMessageAction(
        orderId,
        `Can I collect on ${day}, ${label.toLowerCase()} instead?`,
      );
      if (!result.ok) {
        setError(result.error);
        return;
      }
      router.push(`/dashboard/orders/${encodeURIComponent(orderId)}/chat`);
    });
  };

  return (
    <>
      <Button variant="tertiary" fullWidth onPress={open}>
        Change pickup time
      </Button>
      <Modal.Backdrop
        isOpen={isOpen}
        onOpenChange={(o) => !isPending && setIsOpen(o)}
      >
        <Modal.Container size="sm">
          <Modal.Dialog>
            <Modal.CloseTrigger />
            <Modal.Header>
              <Modal.Heading>Pick another time</Modal.Heading>
              {current ? (
                <p className="text-sm text-muted">
                  Your pickup time now: {current}
                </p>
              ) : null}
            </Modal.Header>
            <Modal.Body className="flex flex-col gap-6">
              <RadioGroup name="day" value={day} onChange={setDay}>
                <Label>Day</Label>
                {days.map((d) => (
                  <Radio key={d} value={d}>
                    <Radio.Content>
                      <Radio.Control>
                        <Radio.Indicator />
                      </Radio.Control>
                      {d}
                    </Radio.Content>
                  </Radio>
                ))}
              </RadioGroup>
              <RadioGroup name="time" value={time} onChange={setTime}>
                <Label>Time</Label>
                {PICKUP_TIMES.map((t) => (
                  <Radio key={t.id} value={t.id}>
                    <Radio.Content>
                      <Radio.Control>
                        <Radio.Indicator />
                      </Radio.Control>
                      {t.label}
                      <Description>{t.hours}</Description>
                    </Radio.Content>
                  </Radio>
                ))}
              </RadioGroup>
              <p className="text-sm text-muted">
                Nothing changes until {makerName} says yes in chat.
              </p>
              <ErrorAlert error={error} />
            </Modal.Body>
            <Modal.Footer>
              <Button slot="close" variant="tertiary" isDisabled={isPending}>
                Cancel
              </Button>
              <Button isPending={isPending} onPress={ask}>
                Ask {makerName}
              </Button>
            </Modal.Footer>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </>
  );
}

/** Puts every model from an order back in the cart, as it was ordered. */
export function PrintAgainButton({
  order,
  label = "Print again",
}: {
  order: Order;
  label?: string;
}) {
  const router = useRouter();
  const { upsertLine } = useCustomerStore();

  const again = () => {
    for (const line of order.lines) {
      upsertLine({
        modelId: `${order.id}-${line.id}`,
        model: {
          id: `${order.id}-${line.id}`,
          name: line.name,
          source: line.sourceUrl ? modelSite(line.sourceUrl) : "Your file",
          url: line.sourceUrl,
          hex: line.colour.hex,
          sizeMm: line.sizeMm,
          gramsEach: line.gramsEach,
          minutesEach: line.minutesEach,
        },
        material: line.material,
        colourId: line.colour.id,
        qty: line.quantity,
        note: line.note,
      });
    }
    const n = order.lines.length;
    toast(`Added ${n} ${n === 1 ? "model" : "models"} to your cart`, {
      description: `Add the ${n === 1 ? "file" : "files"} again to send.`,
    });
    router.push("/dashboard/cart");
  };

  return (
    <Button variant="secondary" fullWidth onPress={again}>
      {label}
    </Button>
  );
}
