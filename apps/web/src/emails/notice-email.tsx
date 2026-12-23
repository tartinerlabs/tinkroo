import { Text } from "react-email";
import { EmailLayout } from "./layout";

export type NoticeEmailProps = {
  site: string;
  /** What the inbox shows after the subject. */
  preview: string;
  heading: string;
  /** One line of text each. */
  lines: string[];
};

/** A plain message that people can't turn off. Its words follow ASD-STE100. */
export default function NoticeEmail({
  site,
  preview,
  heading,
  lines,
}: NoticeEmailProps) {
  return (
    <EmailLayout site={site} preview={preview} heading={heading}>
      {lines.map((line) => (
        <Text
          key={line}
          className="m-0 mb-2 whitespace-pre-wrap text-base text-ink leading-6"
        >
          {line}
        </Text>
      ))}
    </EmailLayout>
  );
}
