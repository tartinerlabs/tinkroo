"use client";

import {
  Alert,
  Button,
  Description,
  FieldError,
  Input,
  Label,
  Modal,
  Spinner,
  Tabs,
  TextField,
  toast,
} from "@heroui/react";
import { DropZone } from "@heroui-pro/react";
import {
  checkModel,
  formatSize,
  ISSUE_MESSAGES,
  type ModelCheck,
} from "@tinkroo/mesh";
import { formatBytes } from "@web/lib/format";
import { linkedModel, parseModelLink } from "@web/lib/model-link";
import { FileUp } from "lucide-react";
import dynamic from "next/dynamic";
import { type FormEvent, useState, useTransition } from "react";
import { useCustomerStore } from "./customer-store";
import { MAX_NAME } from "./limits";
import { MODEL_FILE_TYPES } from "./model-upload";

const FILE_TYPE_ERROR =
  "That file type won't work. Use an STL, 3MF or OBJ file.";

/** Only the types the cart takes, so a saved file can be ordered. */
const isModelFile = (name: string) =>
  MODEL_FILE_TYPES.split(",").some((ext) => name.toLowerCase().endsWith(ext));

/** Colour of models uploaded from a file, until a filament is picked. */
const FILE_HEX = "#e7e5e4";

/** three.js needs the browser, so the preview loads only when shown. */
const ModelViewer = dynamic(() => import("./model-viewer"), {
  ssr: false,
  loading: () => <Spinner color="current" size="sm" />,
});

/** "cable-clip_v3.stl" -> "Cable clip v3" */
const nameFromFile = (file: string) => {
  const words = file
    .replace(/\.[^.]+$/, "")
    .replace(/[-_]+/g, " ")
    .trim();
  return (words.charAt(0).toUpperCase() + words.slice(1)).slice(0, MAX_NAME);
};

/**
 * Saves a model from a Printables, MakerWorld or Thingiverse link, or from a
 * file on this computer. Links are saved as they are: nothing is fetched.
 */
export function AddModelModal({
  isOpen,
  onOpenChange,
  defaultTab = "link",
}: {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  /** Which way it opens on: pasting a link or uploading a file. */
  defaultTab?: "link" | "file";
}) {
  const { save } = useCustomerStore();
  const [tab, setTab] = useState<"link" | "file">(defaultTab);
  const [link, setLink] = useState("");
  const [linkName, setLinkName] = useState("");
  const [linkError, setLinkError] = useState<string>();
  const [file, setFile] = useState<File>();
  const [fileName, setFileName] = useState("");
  const [check, setCheck] = useState<ModelCheck>();
  const [fileError, setFileError] = useState<string>();
  const [isPending, startTransition] = useTransition();

  const parsed = parseModelLink(link);

  const reset = () => {
    setLink("");
    setLinkName("");
    setLinkError(undefined);
    setFile(undefined);
    setFileName("");
    setCheck(undefined);
    setFileError(undefined);
  };

  const close = () => {
    onOpenChange(false);
    reset();
  };

  const saved = (name: string, added: boolean) => {
    if (added) toast.success(`Saved ${name}`);
    else toast(`${name} is already in Saved`);
    close();
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (tab === "link") {
      if (!parsed) {
        setLinkError(
          "Paste a link to a model on Printables, MakerWorld or Thingiverse.",
        );
        return;
      }
      const name = (linkName.trim() || parsed.suggestedName || "Model").slice(
        0,
        MAX_NAME,
      );
      saved(name, save(linkedModel(parsed, name)));
      return;
    }
    if (!file) return;
    const name = (fileName.trim() || nameFromFile(file.name)).slice(
      0,
      MAX_NAME,
    );
    saved(
      name,
      save({
        id: `file-${Date.now()}`,
        name,
        source: file.name,
        hex: FILE_HEX,
        fileCount: 1,
        sizeMm: check?.ok ? check.sizeMm : undefined,
      }),
    );
  };

  const canSave =
    tab === "link" ? link.trim().length > 0 : Boolean(file) && !isPending;

  /** Reads the file here in the browser; nothing is uploaded. */
  const pick = (picked: File) => {
    if (!isModelFile(picked.name)) {
      setFileError(FILE_TYPE_ERROR);
      return;
    }
    setFileError(undefined);
    setFile(picked);
    setFileName(nameFromFile(picked.name));
    setCheck(undefined);
    startTransition(async () => {
      const bytes = new Uint8Array(await picked.arrayBuffer());
      setCheck(checkModel(picked.name, bytes));
    });
  };

  return (
    <Modal.Backdrop
      isOpen={isOpen}
      onOpenChange={(open) => (open ? onOpenChange(true) : close())}
    >
      <Modal.Container size="md">
        <Modal.Dialog>
          <form onSubmit={submit} className="contents">
            <Modal.CloseTrigger />
            <Modal.Header>
              <Modal.Heading>Add a model</Modal.Heading>
              <p className="text-sm text-muted">
                It goes to Saved. Add it to your cart when you want it printed.
              </p>
            </Modal.Header>
            <Modal.Body>
              <Tabs
                selectedKey={tab}
                onSelectionChange={(key) => setTab(key as "link" | "file")}
              >
                <Tabs.ListContainer>
                  <Tabs.List aria-label="How to add the model">
                    <Tabs.Tab id="link">
                      Paste a link
                      <Tabs.Indicator />
                    </Tabs.Tab>
                    <Tabs.Tab id="file">
                      Upload a file
                      <Tabs.Indicator />
                    </Tabs.Tab>
                  </Tabs.List>
                </Tabs.ListContainer>
                <Tabs.Panel id="link" className="flex flex-col gap-4 pt-4">
                  <TextField
                    value={link}
                    onChange={(v) => {
                      setLink(v);
                      setLinkError(undefined);
                    }}
                    isInvalid={Boolean(linkError)}
                    isRequired
                    autoFocus
                  >
                    <Label>Link to the model</Label>
                    <Input
                      type="text"
                      inputMode="url"
                      autoCapitalize="none"
                      spellCheck={false}
                      placeholder="https://www.printables.com/model/…"
                    />
                    <Description>
                      Printables, MakerWorld or Thingiverse
                    </Description>
                    <FieldError>{linkError}</FieldError>
                  </TextField>
                  {parsed ? (
                    <TextField
                      value={linkName}
                      onChange={setLinkName}
                      maxLength={MAX_NAME}
                    >
                      <Label>Name</Label>
                      <Input placeholder={parsed.suggestedName || "Model"} />
                      <Description>From {parsed.site}</Description>
                    </TextField>
                  ) : null}
                </Tabs.Panel>
                <Tabs.Panel id="file" className="flex flex-col gap-4 pt-4">
                  <DropZone>
                    <DropZone.Area
                      onDrop={async (e) => {
                        for (const item of e.items) {
                          if (item.kind === "file" && isModelFile(item.name)) {
                            pick(await item.getFile());
                            return;
                          }
                        }
                        setFileError(FILE_TYPE_ERROR);
                      }}
                    >
                      <DropZone.Icon>
                        <FileUp />
                      </DropZone.Icon>
                      {file ? (
                        <>
                          <DropZone.Label className="break-all">
                            {file.name}
                          </DropZone.Label>
                          <DropZone.Description className="tabular-nums">
                            {formatBytes(file.size)}
                          </DropZone.Description>
                        </>
                      ) : (
                        <>
                          <DropZone.Label>
                            Drop your model file here
                          </DropZone.Label>
                          <DropZone.Description>
                            STL, 3MF or OBJ
                          </DropZone.Description>
                        </>
                      )}
                      <DropZone.Trigger>
                        {file ? "Choose another" : "Choose a file"}
                      </DropZone.Trigger>
                    </DropZone.Area>
                    <DropZone.Input
                      accept={MODEL_FILE_TYPES}
                      onSelect={(files) => pick(files[0])}
                    />
                  </DropZone>
                  <p
                    className="text-sm text-danger empty:hidden"
                    aria-live="polite"
                  >
                    {fileError}
                  </p>
                  {/* Saved keeps only the file's name; the file itself isn't stored. */}
                  <p className="text-sm text-muted">
                    You'll add the file again when you order.
                  </p>
                  {isPending ? (
                    <p className="flex items-center gap-2 text-sm text-muted">
                      <Spinner color="current" size="sm" />
                      Checking your file…
                    </p>
                  ) : check?.ok ? (
                    <>
                      <div className="flex aspect-video w-full items-center justify-center overflow-hidden rounded-2xl bg-surface-secondary">
                        <ModelViewer
                          mesh={check.mesh}
                          hex={FILE_HEX}
                          label={fileName || file?.name || "your model"}
                        />
                      </div>
                      <p className="text-sm text-muted tabular-nums">
                        Drag to turn · {formatSize(check.sizeMm)}
                        {check.parts > 1 ? ` · ${check.parts} parts` : ""}
                      </p>
                      {check.issues.length > 0 ? (
                        <Alert status="warning">
                          <Alert.Indicator />
                          <Alert.Content>
                            <Alert.Title>Worth a look</Alert.Title>
                            {check.issues.map((issue) => (
                              <Alert.Description key={issue}>
                                {ISSUE_MESSAGES[issue]}
                              </Alert.Description>
                            ))}
                          </Alert.Content>
                        </Alert>
                      ) : null}
                    </>
                  ) : check ? (
                    <p className="text-sm text-muted">
                      {check.reason === "unreadable"
                        ? "We couldn't read this file. You can still save it, and your Maker will check it."
                        : "Your Maker will check the size and fit."}
                    </p>
                  ) : null}
                  {file ? (
                    <TextField
                      value={fileName}
                      onChange={setFileName}
                      maxLength={MAX_NAME}
                      isRequired
                    >
                      <Label>Name</Label>
                      <Input />
                    </TextField>
                  ) : null}
                </Tabs.Panel>
              </Tabs>
            </Modal.Body>
            <Modal.Footer>
              <Button slot="close" variant="tertiary">
                Cancel
              </Button>
              <Button type="submit" isDisabled={!canSave}>
                Save
              </Button>
            </Modal.Footer>
          </form>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
