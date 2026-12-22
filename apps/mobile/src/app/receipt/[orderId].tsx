import { SetupFallback } from "@mobile/components/maker-setup";
import { fullDayClock, PAYMENT_METHOD, plural, sgd } from "@mobile/data/orders";
import { useTRPC } from "@mobile/lib/trpc";
import { useQuery } from "@tanstack/react-query";
import { formatDate } from "@web/lib/format";
import { useLocalSearchParams } from "expo-router";
import { ListGroup, Separator, Typography } from "heroui-native";
import { Fragment } from "react";
import { ScrollView, View } from "react-native";

function Row({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <ListGroup.Item>
      <ListGroup.ItemContent>
        <ListGroup.ItemTitle>{label}</ListGroup.ItemTitle>
      </ListGroup.ItemContent>
      <ListGroup.ItemSuffix>
        <Typography
          color="muted"
          className={mono ? "font-mono" : "tabular-nums"}
        >
          {value}
        </Typography>
      </ListGroup.ItemSuffix>
    </ListGroup.Item>
  );
}

/**
 * The receipt of a paid order: what was ordered, the price, the fee and how it
 * was paid. Opened by order number, or by receipt id from Settings, since an
 * order can be paid again after a refund.
 */
export default function ReceiptScreen() {
  const { orderId } = useLocalSearchParams<{ orderId: string }>();
  const trpc = useTRPC();
  const query = useQuery(
    trpc.settings.payments.receipt.queryOptions({ id: orderId }),
  );
  const receipt = query.data;

  if (receipt === undefined)
    return <SetupFallback setup={query} title="Couldn’t load this receipt" />;

  if (!receipt) {
    return (
      <View className="flex-1 bg-background p-6">
        <Typography color="muted">
          There’s no receipt for this order.
        </Typography>
      </View>
    );
  }

  const { company, refund } = receipt;

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      className="bg-background"
      contentContainerClassName="w-full max-w-2xl self-center p-4 gap-6"
    >
      <View className="gap-1 px-1 pt-2">
        <Typography
          type="h1"
          weight="bold"
          className="tabular-nums"
          accessibilityRole="header"
        >
          {sgd(receipt.totalCents)}
        </Typography>
        <Typography type="body-sm" color="muted">
          Paid with {PAYMENT_METHOD[receipt.method]} on{" "}
          {fullDayClock(receipt.paidAt)}
        </Typography>
        {refund ? (
          <Typography type="body-sm" weight="medium">
            {refund.state === "done"
              ? `Refunded ${sgd(receipt.refundedCents)} on ${formatDate(refund.at)}`
              : "Your refund is on its way."}
          </Typography>
        ) : null}
      </View>

      <ListGroup accessibilityLabel="What you paid for">
        {receipt.lines.map((line, index) => (
          <Fragment key={line.id}>
            {index > 0 ? <Separator className="mx-4" /> : null}
            <ListGroup.Item>
              <ListGroup.ItemContent>
                <ListGroup.ItemTitle>{line.name}</ListGroup.ItemTitle>
                <ListGroup.ItemDescription>
                  {line.material}, {line.colour},{" "}
                  {plural(line.quantity, "piece")}
                </ListGroup.ItemDescription>
              </ListGroup.ItemContent>
            </ListGroup.Item>
          </Fragment>
        ))}
        <Separator className="mx-4" />
        <Row
          label={`${receipt.makerName}’s price`}
          value={sgd(receipt.priceCents)}
        />
        <Separator className="mx-4" />
        <Row label="Service fee" value={sgd(receipt.serviceFeeCents)} />
      </ListGroup>

      <ListGroup accessibilityLabel="Details">
        <Row label="Order" value={receipt.orderId} mono />
        <Separator className="mx-4" />
        <Row label="Maker" value={receipt.makerName} />
        <Separator className="mx-4" />
        <Row label="Paid by" value={receipt.customerName} />
        {company ? (
          <>
            <Separator className="mx-4" />
            <Row label="Company" value={company.name} />
            <Separator className="mx-4" />
            <Row label="UEN" value={company.uen} mono />
          </>
        ) : null}
        <Separator className="mx-4" />
        <Row label="Receipt number" value={receipt.receiptNumber} mono />
      </ListGroup>
    </ScrollView>
  );
}
