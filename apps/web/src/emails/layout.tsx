import brand from "@tinkroo/brand";
import type { ReactNode } from "react";
import {
  Body,
  Container,
  Head,
  Heading,
  Hr,
  Html,
  Img,
  Preview,
  Section,
  Tailwind,
  Text,
} from "react-email";
import { theme } from "./theme";

type Props = {
  /** The site's address, for the icon. */
  site: string;
  /** What the inbox shows after the subject. */
  preview: string;
  heading: string;
  children: ReactNode;
  /** Small print, under "reply to this email". */
  footer?: ReactNode;
};

/** The frame around every email. */
export function EmailLayout({
  site,
  preview,
  heading,
  children,
  footer,
}: Props) {
  return (
    <Html lang="en" dir="ltr">
      <Tailwind config={theme}>
        <Head />
        <Body className="m-0 bg-porcelain py-8 font-sans">
          <Preview>{preview}</Preview>
          {/* Some inboxes drop <html>'s lang and dir, so they're here too */}
          <Container
            lang="en"
            dir="ltr"
            className="mx-auto max-w-[560px] bg-white p-8"
          >
            {/* The app icon has its own background, so it also shows in dark mode */}
            <Img
              src={`${site}/apple-icon.png`}
              alt={brand.name}
              width="40"
              height="40"
              className="rounded-lg"
            />
            <Heading
              as="h1"
              className="mt-6 mb-0 font-bold text-2xl text-ink leading-8"
            >
              {heading}
            </Heading>
            <Section className="mt-4">{children}</Section>
            <Hr className="mt-8 mb-6 border-0 border-line border-t border-solid" />
            <Text className="m-0 text-sm text-stone leading-6">
              Questions? Reply to this email and we'll help.
            </Text>
            {footer}
          </Container>
        </Body>
      </Tailwind>
    </Html>
  );
}
