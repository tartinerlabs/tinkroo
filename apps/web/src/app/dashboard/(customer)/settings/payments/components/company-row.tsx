"use client";

import {
  Button,
  Form,
  Input,
  Label,
  Modal,
  Switch,
  TextField,
} from "@heroui/react";
import { ItemCard } from "@heroui-pro/react";
import {
  SaveError,
  useAutosave,
} from "@web/app/maker/profile/components/autosave";
import type { ReceiptCompany } from "@web/lib/data/settings/payments";
import { useOptimistic, useState } from "react";
import { setReceiptCompanyAction } from "../actions";

/** Puts a company's name and UEN on the customer's receipts. */
export function CompanyRow({ company }: { company: ReceiptCompany | null }) {
  const [isOpen, setIsOpen] = useState(false);
  // Goes back to on by itself when turning it off fails
  const [isOn, setIsOn] = useOptimistic(!!company);
  const { error, save } = useAutosave();

  return (
    <>
      <ItemCard>
        <ItemCard.Content>
          <ItemCard.Title className="whitespace-normal">
            Add a company to my receipts
          </ItemCard.Title>
          <ItemCard.Description className="whitespace-normal">
            {isOn && company
              ? `${company.name}, ${company.uen}`
              : "For expense claims."}
          </ItemCard.Description>
        </ItemCard.Content>
        <ItemCard.Action className="flex items-center gap-2">
          {isOn && company ? (
            <Button
              variant="tertiary"
              aria-label="Change company"
              onPress={() => setIsOpen(true)}
            >
              Change
            </Button>
          ) : null}
          <Switch
            aria-label="Add a company to my receipts"
            isSelected={isOn}
            onChange={(on) => {
              if (on) setIsOpen(true);
              else
                save(() => {
                  setIsOn(false);
                  return setReceiptCompanyAction(null);
                });
            }}
          >
            <Switch.Content>
              <Switch.Control>
                <Switch.Thumb />
              </Switch.Control>
            </Switch.Content>
          </Switch>
        </ItemCard.Action>
      </ItemCard>
      <SaveError error={error} />
      <Modal.Backdrop isOpen={isOpen} onOpenChange={setIsOpen}>
        <Modal.Container size="sm">
          <Modal.Dialog>
            <Modal.CloseTrigger />
            <Modal.Header>
              <Modal.Heading>Company on receipts</Modal.Heading>
            </Modal.Header>
            <CompanyForm company={company} onSaved={() => setIsOpen(false)} />
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </>
  );
}

function CompanyForm({
  company,
  onSaved,
}: {
  company: ReceiptCompany | null;
  onSaved: () => void;
}) {
  const [name, setName] = useState(company?.name ?? "");
  const [uen, setUen] = useState(company?.uen ?? "");
  const { isPending, error, save } = useAutosave();

  return (
    <Form
      onSubmit={(event) => {
        event.preventDefault();
        save(async () => {
          const result = await setReceiptCompanyAction({ name, uen });
          if (result.ok) onSaved();
          return result;
        });
      }}
    >
      <Modal.Body className="flex flex-col gap-4">
        <TextField
          isRequired
          fullWidth
          name="company"
          variant="secondary"
          maxLength={100}
          value={name}
          onChange={setName}
        >
          <Label>Company name</Label>
          <Input autoComplete="organization" />
        </TextField>
        <TextField
          isRequired
          fullWidth
          name="uen"
          variant="secondary"
          value={uen}
          onChange={setUen}
        >
          <Label>Company registration number (UEN)</Label>
          <Input placeholder="201912345K" autoComplete="off" />
        </TextField>
        <p className="text-muted text-sm">
          Shown on all your receipts, including past ones.
        </p>
        <SaveError error={error} />
      </Modal.Body>
      <Modal.Footer>
        <Button slot="close" variant="tertiary" isDisabled={isPending}>
          Cancel
        </Button>
        <Button type="submit" isPending={isPending}>
          Save
        </Button>
      </Modal.Footer>
    </Form>
  );
}
