import { Button, Link, Text } from "react-email";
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

/**
 * The email copy of an order alert: what happened, and one button. Its words,
 * and those of the alerts it carries, follow ASD-STE100.
 */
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
          </Link>
          <br />
          <Link href={settingsUrl} className="text-link underline">
            Change your alert settings
          </Link>
        </Text>
      }
    >
      <Text className="m-0 text-base text-ink leading-6">{body}</Text>
      <Text className="mt-2 mb-0 text-sm text-stone leading-6">
        Order {orderId}
      </Text>
      {/* Full width, so it's easy to tap on a phone */}
      <Button
        href={action.url}
        className="mt-6 box-border block w-full rounded-lg bg-ink px-6 py-4 text-center font-semibold text-base text-white no-underline"
      >
        {action.label}
      </Button>
    </EmailLayout>
  );
}
