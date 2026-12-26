"use client";

import { Button, Input, Label, Modal, TextField } from "@heroui/react";
import type { SavedModel } from "@web/lib/data/types";
import { useState } from "react";
import { useCustomerStore } from "./customer-store";
import { MAX_NAME } from "./limits";

export function RenameModal({
  model,
  onClose,
}: {
  model: SavedModel;
  onClose: () => void;
}) {
  const { rename } = useCustomerStore();
  const [name, setName] = useState(model.name);

  return (
    <Modal.Backdrop isOpen onOpenChange={(open) => !open && onClose()}>
      <Modal.Container size="sm">
        <Modal.Dialog>
          <form
            className="contents"
            onSubmit={(e) => {
              e.preventDefault();
              rename(model.id, name);
              onClose();
            }}
          >
            <Modal.Header>
              <Modal.Heading>Rename model</Modal.Heading>
            </Modal.Header>
            <Modal.Body>
              <TextField
                value={name}
                onChange={setName}
                maxLength={MAX_NAME}
                isRequired
                autoFocus
              >
                <Label>Name</Label>
                <Input />
              </TextField>
            </Modal.Body>
            <Modal.Footer>
              <Button slot="close" variant="tertiary">
                Cancel
              </Button>
              <Button type="submit" isDisabled={!name.trim()}>
                Save
              </Button>
            </Modal.Footer>
          </form>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
