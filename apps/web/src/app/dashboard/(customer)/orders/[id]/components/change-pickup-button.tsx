"use client";

import {
  Button,
  Description,
  Label,
  Modal,
  Radio,
  RadioGroup,
} from "@heroui/react";
import { isRedirect } from "@web/components/is-redirect";
import { sendOrderMessageAction } from "@web/lib/actions";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ErrorAlert } from "../../../components/error-alert";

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
      try {
        const result = await sendOrderMessageAction(
          orderId,
          `Can I collect on ${day}, ${label.toLowerCase()} instead?`,
        );
        if (!result.ok) {
          setError(result.error);
          return;
        }
        router.push(`/dashboard/orders/${encodeURIComponent(orderId)}/chat`);
      } catch (e) {
        if (isRedirect(e)) throw e;
        setError(
          "Couldn't send your message. Check your connection and try again.",
        );
      }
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
