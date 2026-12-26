"use client";

import {
  Button,
  Description,
  Label,
  Modal,
  Tag,
  TagGroup,
  TextArea,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  toast,
} from "@heroui/react";
import { isRedirect } from "@web/components/is-redirect";
import { rateOrderAction } from "@web/lib/actions";
import type { RatingTag } from "@web/lib/data/types";
import { Star } from "lucide-react";
import { useState, useTransition } from "react";
import { ErrorAlert } from "../../../components/error-alert";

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
      try {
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
      } catch (e) {
        if (isRedirect(e)) throw e;
        setError(
          "Couldn't send your rating. Check your connection and try again.",
        );
      }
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
