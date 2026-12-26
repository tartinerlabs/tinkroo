"use client";

import {
  Button,
  Description,
  FieldError,
  Label,
  Modal,
  Radio,
  RadioGroup,
  TextArea,
  TextField,
  toast,
} from "@heroui/react";
import { isRedirect } from "@web/components/is-redirect";
import { reportProblemAction } from "@web/lib/actions";
import type { ReportReason } from "@web/lib/data/types";
import { REPORT_LABEL } from "@web/lib/format";
import { useState, useTransition } from "react";
import { ErrorAlert } from "../../../components/error-alert";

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
      try {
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
      } catch (e) {
        if (isRedirect(e)) throw e;
        setError(
          "Couldn't send your report. Check your connection and try again.",
        );
      }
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
