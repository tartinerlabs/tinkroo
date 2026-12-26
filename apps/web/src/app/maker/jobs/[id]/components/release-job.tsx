"use client";

import {
  Alert,
  Button,
  Card,
  Description,
  Label,
  ListBox,
  Modal,
  Select,
  Spinner,
  TextArea,
  TextField,
  toast,
  useOverlayState,
} from "@heroui/react";
import { isRedirect } from "@web/components/is-redirect";
import { releaseJobAction } from "@web/lib/actions";
import { useState, useTransition } from "react";

const REASONS = [
  "Printer problem",
  "Ran out of a material or colour",
  "A model won't print well",
  "Can't make the pickup time",
  "Something else",
];

type Props = {
  jobId: string;
  models: number;
  firstName: string;
  /** The customer has paid, so releasing refunds them. */
  isPaid: boolean;
};

/** "Can't finish this order?": give the whole order back to the customer, with a reason. */
export function ReleaseJob({ jobId, models, firstName, isPaid }: Props) {
  const modal = useOverlayState();
  const [reason, setReason] = useState<string | null>(null);
  const [details, setDetails] = useState("");
  const [error, setError] = useState<string>();
  const [isPending, startTransition] = useTransition();

  // The customer reads this: their own words when given, else the category
  const message = details.trim() || reason;
  const needsDetails = reason === "Something else" && !details.trim();

  const release = () => {
    if (!message || needsDetails) return;
    setError(undefined);
    startTransition(async () => {
      try {
        const result = await releaseJobAction(jobId, message);
        if (result.ok) {
          modal.close();
          toast.success(`Released. ${firstName} is choosing another Maker.`);
        } else {
          setError(result.error);
        }
      } catch (e) {
        if (isRedirect(e)) throw e;
        setError("Check your connection and try again.");
      }
    });
  };

  return (
    <Card role="region" aria-labelledby="release-heading">
      <Card.Header>
        <Card.Title id="release-heading">Can't finish this order?</Card.Title>
        <Card.Description>
          Releasing returns the whole order
          {models > 1 && (
            <>
              , all <span className="font-mono tabular-nums">{models}</span>{" "}
              models,
            </>
          )}{" "}
          to {firstName} to choose another Maker. You can't release part of it.
        </Card.Description>
      </Card.Header>
      <Card.Content className="gap-4">
        <Select
          fullWidth
          placeholder="Choose a reason"
          value={reason}
          onChange={(value) =>
            setReason(typeof value === "string" ? value : null)
          }
        >
          <Label>Reason</Label>
          <Select.Trigger>
            <Select.Value />
            <Select.Indicator />
          </Select.Trigger>
          <Select.Popover>
            <ListBox>
              {REASONS.map((r) => (
                <ListBox.Item key={r} id={r} textValue={r}>
                  {r}
                  <ListBox.ItemIndicator />
                </ListBox.Item>
              ))}
            </ListBox>
          </Select.Popover>
        </Select>
        <TextField value={details} onChange={setDetails}>
          <Label>Details for {firstName}</Label>
          <TextArea rows={3} maxLength={300} />
          <Description>
            {reason === "Something else" ? "Required" : "Optional"}
          </Description>
        </TextField>
      </Card.Content>
      <Card.Footer>
        <Button
          variant="outline"
          className="text-danger"
          isDisabled={!reason || needsDetails}
          onPress={modal.open}
        >
          Release whole order
        </Button>
      </Card.Footer>

      <Modal.Backdrop
        isOpen={modal.isOpen}
        onOpenChange={(open) => {
          if (!isPending) modal.setOpen(open);
        }}
      >
        <Modal.Container>
          <Modal.Dialog className="sm:max-w-md">
            <Modal.CloseTrigger />
            <Modal.Header>
              <Modal.Heading>Release the whole order?</Modal.Heading>
            </Modal.Header>
            <Modal.Body className="flex flex-col gap-4">
              <p>
                {firstName} sees your reason, "{message}", and chooses another
                Maker. You won't be asked for this order again, and the chat
                turns read-only.
              </p>
              {isPaid && (
                <p className="font-medium">
                  {firstName} gets a full refund, and you won't be paid for this
                  order.
                </p>
              )}
              <div aria-live="polite">
                {error && (
                  <Alert status="danger">
                    <Alert.Indicator />
                    <Alert.Content>
                      <Alert.Title>{error}</Alert.Title>
                    </Alert.Content>
                  </Alert>
                )}
              </div>
            </Modal.Body>
            <Modal.Footer>
              <Button slot="close" variant="secondary" isDisabled={isPending}>
                Keep order
              </Button>
              <Button variant="danger" isPending={isPending} onPress={release}>
                {({ isPending }) => (
                  <>
                    {isPending && <Spinner color="current" size="sm" />}
                    Release whole order
                  </>
                )}
              </Button>
            </Modal.Footer>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Card>
  );
}
