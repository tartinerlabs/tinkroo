import { Column, Hr, Row, Section, Text } from "react-email";
import { ActionButton } from "./action-button";
import { EmailLayout } from "./layout";

export type ReceiptEmailProps = {
  site: string;
  orderId: string;
  receiptNumber: string;
  title: string;
  makerName: string;
  /** "18 Dec 2026" */
  paidOn: string;
  lines: { id: string; name: string; details: string }[];
  /** Amounts as shown, "S$ 12.50". */
  price: string;
  serviceFee: string;
  total: string;
  receiptUrl: string;
};

/** Sent once a customer's payment goes through. */
export default function ReceiptEmail({
  site,
  orderId,
  receiptNumber,
  title,
  makerName,
  paidOn,
  lines,
  price,
  serviceFee,
  total,
  receiptUrl,
}: ReceiptEmailProps) {
  return (
    <EmailLayout
      site={site}
      preview={`You paid ${total} for ${orderId}. ${makerName} can start printing.`}
      heading={`You paid ${total}`}
    >
      <Text className="m-0 text-base text-ink leading-6">
        Thanks. {makerName} can now start printing {title}.
      </Text>
      <Text className="mt-2 mb-0 text-sm text-stone leading-6">
        Order {orderId} · Receipt {receiptNumber} · {paidOn}
      </Text>
      <Hr className="my-6 border-0 border-line border-t border-solid" />
      {lines.map((line) => (
        <Section key={line.id} className="mb-4">
          <Text className="m-0 text-base text-ink leading-6">{line.name}</Text>
          <Text className="m-0 text-sm text-stone leading-6">
            {line.details}
          </Text>
        </Section>
      ))}
      <Hr className="mt-2 mb-4 border-0 border-line border-t border-solid" />
      <Amount label="Print" value={price} />
      <Amount label="Service fee" value={serviceFee} />
      <Amount label="Total" value={total} isTotal />
      <ActionButton href={receiptUrl}>View receipt</ActionButton>
    </EmailLayout>
  );
}

function Amount({
  label,
  value,
  isTotal = false,
}: {
  label: string;
  value: string;
  isTotal?: boolean;
}) {
  const text = `m-0 text-base text-ink leading-8 ${isTotal ? "font-bold" : ""}`;
  return (
    <Row>
      <Column>
        <Text className={text}>{label}</Text>
      </Column>
      <Column align="right">
        <Text className={text}>{value}</Text>
      </Column>
    </Row>
  );
}
