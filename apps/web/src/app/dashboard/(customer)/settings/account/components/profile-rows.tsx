"use client";

import {
  Avatar,
  Button,
  FieldError,
  Input,
  Label,
  Modal,
  Separator,
  TextField,
  toast,
} from "@heroui/react";
import { ItemCard } from "@heroui-pro/react";
import { shrinkPhoto } from "@web/lib/shrink-photo";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { changeNameAction, changePhotoAction } from "../actions";

type Props = { name: string; email: string; image: string | null };

export function ProfileRows({ name, email, image }: Props) {
  return (
    <>
      <PhotoRow name={name} image={image} />
      <Separator />
      <NameRow name={name} />
      <Separator />
      <ItemCard>
        <ItemCard.Content>
          <ItemCard.Title>Email</ItemCard.Title>
          <ItemCard.Description className="whitespace-normal">
            {email}. Comes from your Google account.
          </ItemCard.Description>
        </ItemCard.Content>
      </ItemCard>
    </>
  );
}

function PhotoRow({ name, image }: Pick<Props, "name" | "image">) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [isPending, startTransition] = useTransition();

  function pick(file: File | undefined) {
    if (!file) return;
    startTransition(async () => {
      try {
        const result = await changePhotoAction(await shrinkPhoto(file));
        if (result.ok) router.refresh();
        else toast.danger(result.error);
      } catch {
        toast.danger("Couldn’t change your photo. Try another one.");
      }
    });
  }

  return (
    <ItemCard>
      <Avatar size="lg">
        {image ? (
          <Avatar.Image alt="" src={image} referrerPolicy="no-referrer" />
        ) : null}
        <Avatar.Fallback>{name.trim()[0]?.toUpperCase()}</Avatar.Fallback>
      </Avatar>
      <ItemCard.Content>
        <ItemCard.Title>Photo</ItemCard.Title>
        <ItemCard.Description className="whitespace-normal">
          Only you see it. Others see your initials.
        </ItemCard.Description>
      </ItemCard.Content>
      <ItemCard.Action>
        <Button
          variant="tertiary"
          isPending={isPending}
          onPress={() => input.current?.click()}
        >
          Change photo
        </Button>
        <input
          ref={input}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            pick(e.target.files?.[0]);
            // Picking the same file again still fires
            e.target.value = "";
          }}
        />
      </ItemCard.Action>
    </ItemCard>
  );
}

function NameRow({ name }: Pick<Props, "name">) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [draft, setDraft] = useState(name);
  const [error, setError] = useState<string>();
  const [isPending, startTransition] = useTransition();

  function save() {
    setError(undefined);
    startTransition(async () => {
      try {
        const result = await changeNameAction(draft);
        if (!result.ok) {
          setError(result.error);
          return;
        }
        setIsOpen(false);
        router.refresh();
      } catch {
        setError("Couldn’t save. Check your connection and try again.");
      }
    });
  }

  return (
    <ItemCard>
      <ItemCard.Content>
        <ItemCard.Title>Name</ItemCard.Title>
        <ItemCard.Description>{name}</ItemCard.Description>
      </ItemCard.Content>
      <ItemCard.Action>
        <Button
          variant="tertiary"
          aria-label="Edit name"
          onPress={() => {
            setDraft(name);
            setError(undefined);
            setIsOpen(true);
          }}
        >
          Edit
        </Button>
      </ItemCard.Action>
      <Modal.Backdrop
        isOpen={isOpen}
        onOpenChange={(open) => {
          if (!isPending) setIsOpen(open);
        }}
      >
        <Modal.Container size="sm">
          <Modal.Dialog>
            <form
              className="contents"
              onSubmit={(e) => {
                e.preventDefault();
                save();
              }}
            >
              <Modal.Header>
                <Modal.Heading>Change your name</Modal.Heading>
              </Modal.Header>
              <Modal.Body>
                <TextField
                  value={draft}
                  onChange={setDraft}
                  maxLength={60}
                  isInvalid={!!error}
                  isRequired
                  autoFocus
                >
                  <Label>Name</Label>
                  <Input autoComplete="name" />
                  <FieldError>{error}</FieldError>
                </TextField>
              </Modal.Body>
              <Modal.Footer>
                <Button slot="close" variant="tertiary" isDisabled={isPending}>
                  Cancel
                </Button>
                <Button
                  type="submit"
                  isPending={isPending}
                  isDisabled={!draft.trim()}
                >
                  Save
                </Button>
              </Modal.Footer>
            </form>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </ItemCard>
  );
}
