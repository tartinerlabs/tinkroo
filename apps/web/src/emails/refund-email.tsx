import { Text } from "react-email";
import { ActionButton } from "./action-button";
import { EmailLayout } from "./layout";

export type RefundEmailProps = {
  site: string;
  orderId: string;
  title: string;
  /** "S$ 12.50" */
  amount: string;
  orderUrl: string;
};

/** Sent once Stripe confirms a refund. */
export default function RefundEmail({
  site,
  orderId,
  title,
  amount,
  orderUrl,
}: RefundEmailProps) {
  return (
    <EmailLayout
      site={site}
      preview={`${orderId} · It can take 5 to 10 business days to show.`}
      heading={`We've refunded ${amount}`}
    >
      <Text className="m-0 text-base text-ink leading-6">
        It's going back to the card you paid for {title} with. Banks can take 5
        to 10 business days to show it.
      </Text>
      <Text className="mt-2 mb-0 text-sm text-stone leading-6">
        Order {orderId}
      </Text>
      <ActionButton href={orderUrl}>View your order</ActionButton>
    </EmailLayout>
  );
}
