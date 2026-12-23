import { db } from "@web/db";
import { orderChats, orders } from "@web/db/schema/orders";
import { deleteFiles, type Folder } from "@web/workflows/delete-files";
import { eq } from "drizzle-orm";
import { start } from "workflow/api";

/**
 * Where an account's files are: model files, photos of saved models, their
 * profile photo, printer photos, and chat photos. Ask before deleting it: its
 * orders and chats go with it.
 */
export async function accountFolders(userId: string): Promise<Folder[]> {
  const [placed, asMaker] = await Promise.all([
    db
      .select({ id: orders.id })
      .from(orders)
      .where(eq(orders.customerUserId, userId)),
    db
      .select({ orderId: orderChats.orderId })
      .from(orderChats)
      .where(eq(orderChats.makerUserId, userId)),
  ]);
  return [
    { bucket: "model-files", prefix: `customers/${userId}/` },
    { bucket: "saved-photos", prefix: `customers/${userId}/` },
    { bucket: "printer-photos", prefix: `makers/${userId}/` },
    // All of their own orders' chats, so one that starts meanwhile counts too
    ...placed.map(({ id }) => ({
      bucket: "chat-photos" as const,
      prefix: `orders/${id}/`,
    })),
    // On other people's orders, only their own chat
    ...asMaker.map(({ orderId }) => ({
      bucket: "chat-photos" as const,
      prefix: `orders/${orderId}/${userId}/`,
    })),
  ];
}

/** Hands an account's folders to a workflow. Never throws: the account is already gone. */
export async function deleteAccountFiles(folders: Folder[]) {
  await start(deleteFiles, [folders]).catch((error) =>
    // With the folders, so they can still be deleted by hand
    console.error("[files] couldn't start deleting", { folders }, error),
  );
}
