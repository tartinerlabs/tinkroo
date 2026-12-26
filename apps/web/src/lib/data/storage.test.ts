import { GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import {
  chatPhotoLink,
  photoStore,
  savedPhotoLink,
  storeChatPhoto,
  storePhotos,
  storeSavedPhoto,
} from "./storage";

const getSignedUrl = vi.hoisted(() => vi.fn(async () => "https://link"));
vi.mock("@aws-sdk/s3-request-presigner", () => ({ getSignedUrl }));

const send = vi.spyOn(photoStore, "send");
beforeEach(() => {
  send.mockImplementation(async () => ({}));
});
afterEach(() => vi.clearAllMocks());

const JPEG = `data:image/jpeg;base64,${btoa("a jpeg")}`;
const WEBP = `data:image/webp;base64,${btoa("a webp")}`;
const UUID = "[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}";

/** What was uploaded, with its body as text. */
const uploads = () =>
  send.mock.calls.map(([command]) => {
    if (!(command instanceof PutObjectCommand)) throw new Error("Not a save");
    return { ...command.input, Body: `${command.input.Body}` };
  });

// Deleting an account finds its files by these buckets and folders
test("each photo goes to its own bucket and folder", async () => {
  const chat = await storeChatPhoto("TK-1001", "maker", JPEG);
  const saved = await storeSavedPhoto("customer", WEBP);
  expect(chat).toMatch(new RegExp(`^orders/TK-1001/maker/${UUID}\\.jpg$`));
  expect(saved).toMatch(
    new RegExp(`^customers/customer/saved/${UUID}\\.webp$`),
  );
  expect(uploads()).toEqual([
    {
      Bucket: "chat-photos",
      Key: chat,
      Body: "a jpeg",
      ContentType: "image/jpeg",
    },
    {
      Bucket: "saved-photos",
      Key: saved,
      Body: "a webp",
      ContentType: "image/webp",
    },
  ]);
});

test("only a printer's new photos are uploaded", async () => {
  const kept = "makers/maker/printers/p1/serial-1.jpg";
  const photos = await storePhotos("maker", "p1", {
    printer: JPEG,
    serial: kept,
  });
  expect(photos).toEqual({
    printer: expect.stringMatching(
      new RegExp(`^makers/maker/printers/p1/printer-${UUID}\\.jpg$`),
    ),
    serial: kept,
    print: undefined,
  });
  expect(uploads()).toEqual([
    {
      Bucket: "printer-photos",
      Key: photos.printer,
      Body: "a jpeg",
      ContentType: "image/jpeg",
    },
  ]);
});

test("something that isn't a photo is never uploaded", async () => {
  await expect(storeChatPhoto("TK-1001", "maker", "hello")).rejects.toThrow();
  await expect(storeSavedPhoto("customer", "hello")).rejects.toThrow();
  expect(send).not.toHaveBeenCalled();
});

test("links to photos work for 15 minutes", async () => {
  await chatPhotoLink("chat.jpg");
  await savedPhotoLink("saved.jpg");
  for (const [i, input] of [
    { Bucket: "chat-photos", Key: "chat.jpg" },
    { Bucket: "saved-photos", Key: "saved.jpg" },
  ].entries()) {
    const [store, command, options] = getSignedUrl.mock.calls[i] as unknown as [
      unknown,
      GetObjectCommand,
      unknown,
    ];
    expect(store).toBe(photoStore);
    expect(command).toBeInstanceOf(GetObjectCommand);
    expect(command.input).toEqual(input);
    expect(options).toEqual({ expiresIn: 900 });
  }
});
