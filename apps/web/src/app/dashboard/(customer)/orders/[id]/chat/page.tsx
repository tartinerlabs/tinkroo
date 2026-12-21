import { Avatar, Breadcrumbs, Card, Link, Skeleton } from "@heroui/react";
import { ChatThread } from "@web/components/chat-thread";
import {
  markOrderChatReadAction,
  sendOrderMessageAction,
} from "@web/lib/actions";
import { getMyOrder, getMyOrderChat } from "@web/lib/data";
import { formatDay } from "@web/lib/format";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

export const metadata: Metadata = { title: "Messages" };

export default function OrderChatPage({
  params,
}: PageProps<"/dashboard/orders/[id]/chat">) {
  return (
    <div className="flex flex-col gap-4 pt-6">
      <Suspense fallback={<Skeleton className="h-192 rounded-2xl" />}>
        <OrderChat params={params} />
      </Suspense>
    </div>
  );
}

/** "Jun Hao T." -> "Jun Hao" */
const firstName = (name: string) => name.replace(/\s+\S\.$/, "");

async function OrderChat({
  params,
}: Pick<PageProps<"/dashboard/orders/[id]/chat">, "params">) {
  const { id } = await params;
  const [order, chat] = await Promise.all([getMyOrder(id), getMyOrderChat(id)]);
  if (!order?.owner || !chat) notFound();
  const owner = order.owner;
  const name = firstName(owner.name);
  const canSend = chat.state === "open" || chat.state === "ending";

  return (
    <>
      <Breadcrumbs>
        <Breadcrumbs.Item href="/dashboard/orders">Orders</Breadcrumbs.Item>
        <Breadcrumbs.Item href={`/dashboard/orders/${encodeURIComponent(id)}`}>
          <span className="font-mono tabular-nums">{id}</span>
        </Breadcrumbs.Item>
        <Breadcrumbs.Item>Messages</Breadcrumbs.Item>
      </Breadcrumbs>
      <Card
        role="region"
        aria-labelledby="chat-heading"
        className="h-192 max-w-3xl min-w-0 gap-0 overflow-hidden p-0"
      >
        <Card.Header className="flex-row items-center gap-4 border-b border-separator px-6 py-4">
          <Avatar>
            <Avatar.Fallback>{owner.initials}</Avatar.Fallback>
          </Avatar>
          <div className="min-w-0">
            <h1 id="chat-heading" className="font-semibold">
              {owner.name}
            </h1>
            <Card.Description>
              {order.title}
              {chat.state === "read_only"
                ? " · Messages are closed"
                : chat.deletesOn
                  ? ` · Messages are deleted on ${formatDay(chat.deletesOn)}`
                  : ""}
            </Card.Description>
          </div>
        </Card.Header>
        <ChatThread
          threadId={id}
          send={sendOrderMessageAction}
          markRead={markOrderChatReadAction}
          messages={chat.messages}
          firstUnreadId={chat.firstUnreadId}
          otherName={name}
          canSend={canSend}
          readOnly={chat.state === "read_only"}
          emptyText={
            chat.state === "deleted"
              ? "Messages and photos were deleted."
              : `No messages yet. Say hi to ${name}.`
          }
        />
        {chat.state === "read_only" ? (
          <Card.Footer className="shrink-0 flex-col items-start gap-1 border-t border-separator px-6 py-4 text-sm">
            <p className="font-medium">
              This chat is closed, so you can't send messages.
              {chat.deletesOn
                ? ` You can read it until ${formatDay(chat.deletesOn)}.`
                : ""}
            </p>
            {order.payment && !order.report ? (
              <p className="text-muted">
                Something wrong?{" "}
                <Link href={`/dashboard/orders/${encodeURIComponent(id)}`}>
                  Report a problem
                </Link>{" "}
                from your order page.
              </p>
            ) : null}
          </Card.Footer>
        ) : null}
      </Card>
    </>
  );
}
