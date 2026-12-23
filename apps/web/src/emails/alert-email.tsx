import { Link, Text } from "react-email";
import { ActionButton } from "./action-button";
import { EmailLayout } from "./layout";

export type AlertEmailProps = {
  site: string;
  /** "TK-1041" */
  orderId: string;
  title: string;
  body: string;
  action: { label: string; url: string };
  /** Turns off this kind of email. */
  stop: { topic: string; url: string };
  settingsUrl: string;
};

/** The email copy of an order alert: what happened, and one button. */
export default function AlertEmail({
  site,
  orderId,
  title,
  body,
  action,
  stop,
  settingsUrl,
}: AlertEmailProps) {
  return (
    <EmailLayout
      site={site}
      preview={`${orderId} · ${body}`}
      heading={title}
      footer={
        <Text className="mt-2 mb-0 text-sm text-stone leading-6">
          <Link href={stop.url} className="text-link underline">
            Stop emails about {stop.topic}
          </Link>{" "}
          or{" "}
          <Link href={settingsUrl} className="text-link underline">
            choose which alerts you get
          </Link>
          .
        </Text>
      }
    >
      <Text className="m-0 text-base text-ink leading-6">{body}</Text>
      <Text className="mt-2 mb-0 text-sm text-stone leading-6">
        Order {orderId}
      </Text>
      <ActionButton href={action.url}>{action.label}</ActionButton>
    </EmailLayout>
  );
}
