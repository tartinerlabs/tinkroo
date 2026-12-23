import { db } from "@web/db";
import { orderChats, orders } from "@web/db/schema/orders";
import { deleteFiles, type Folder } from "@web/workflows/delete-files";
import { eq, or } from "drizzle-orm";
import { start } from "workflow/api";

/**
 * Where an account's files are: model files, photos of saved models, their
 * profile photo, printer photos, and the photos in every chat that goes with
 * the account. Ask before deleting it: the chats are found through its orders.
 */
export async function accountFolders(userId: string): Promise<Folder[]> {
  const chats = await db
    .select({
      orderId: orderChats.orderId,
      makerUserId: orderChats.makerUserId,
    })
    .from(orderChats)
    .innerJoin(orders, eq(orders.id, orderChats.orderId))
    .where(
      or(eq(orders.customerUserId, userId), eq(orderChats.makerUserId, userId)),
    );
  return [
    { bucket: "model-files", prefix: `customers/${userId}/` },
    { bucket: "saved-photos", prefix: `customers/${userId}/` },
    { bucket: "printer-photos", prefix: `makers/${userId}/` },
    ...chats.map(({ orderId, makerUserId }) => ({
      bucket: "chat-photos" as const,
      prefix: `orders/${orderId}/${makerUserId}/`,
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
