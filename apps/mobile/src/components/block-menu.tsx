import { MenuToolbar } from "@mobile/components/header-actions";
import { saveFailed } from "@mobile/components/maker-setup";
import { useTRPC } from "@mobile/lib/trpc";
import { useToast } from "@mobile/lib/use-toast";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTransition } from "react";
import { Alert } from "react-native";

/** In a chat's header: blocks the other person, after asking, or unblocks them. */
export function BlockMenu({
  orderId,
  name,
}: {
  orderId: string;
  /** The other person. */
  name: string;
}) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { data: block } = useQuery(
    trpc.settings.privacy.orderBlock.queryOptions({ orderId }),
  );
  const { mutateAsync: sendBlock } = useMutation(
    trpc.settings.privacy.block.mutationOptions(),
  );
  const { mutateAsync: sendUnblock } = useMutation(
    trpc.settings.privacy.unblock.mutationOptions(),
  );
  const [isPending, startTransition] = useTransition();

  if (!block) return null;
  const { userId, isBlocked } = block;

  const change = () =>
    startTransition(async () => {
      try {
        const result = isBlocked
          ? await sendUnblock({ userId })
          : await sendBlock({ orderId });
        if (!result.ok) {
          // Says why, e.g. they still have an order to finish together.
          Alert.alert(
            isBlocked ? `Couldn't unblock ${name}` : `Couldn't block ${name}`,
            result.error,
          );
          return;
        }
        // Blocking also declines requests waiting between the two.
        await Promise.all(
          [
            trpc.settings.privacy.pathFilter(),
            trpc.orders.pathFilter(),
            trpc.maker.pathFilter(),
            trpc.makers.pathFilter(),
          ].map((filter) => queryClient.invalidateQueries(filter)),
        );
        toast.show({ label: isBlocked ? "Unblocked" : "Blocked" });
      } catch (error) {
        saveFailed(
          error,
          isBlocked ? `Couldn't unblock ${name}` : `Couldn't block ${name}`,
        );
      }
    });

  const confirmBlock = () =>
    Alert.alert(
      `Block ${name}?`,
      "They can't send you requests, accept yours or message you. We don't tell them. You can unblock them in Settings.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Block", style: "destructive", onPress: change },
      ],
    );

  return (
    <MenuToolbar
      accessibilityLabel="Chat options"
      items={[
        {
          label: `${isBlocked ? "Unblock" : "Block"} ${name}`,
          icon: isBlocked ? "hand.raised.slash" : "hand.raised",
          destructive: !isBlocked,
          hidden: isPending,
          onPress: isBlocked ? change : confirmBlock,
        },
      ]}
    />
  );
}
