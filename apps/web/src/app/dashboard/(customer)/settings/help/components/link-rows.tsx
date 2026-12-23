import { Separator } from "@heroui/react";
import { LinkRow } from "@web/components/settings/link-row";

const SUPPORT_EMAIL = "contact@tinkroo.com";

export function ContactRows() {
  return (
    <>
      <LinkRow
        href="/dashboard/settings/help/guides"
        title="Guides"
        description="Ordering, collecting, paying and safety"
      />
      <Separator />
      <LinkRow
        href="/dashboard/orders"
        title="Problem with an order"
        description="Pick the order to report it"
      />
      <Separator />
      <LinkRow
        isExternal
        href={`mailto:${SUPPORT_EMAIL}`}
        title="Email us"
        description={`${SUPPORT_EMAIL}. We reply within 1 working day.`}
      />
      <Separator />
      <LinkRow
        isExternal
        href={`mailto:${SUPPORT_EMAIL}?subject=Suggestion`}
        title="Suggest something"
        description="Tell us what’s missing"
      />
    </>
  );
}

export function LegalRows() {
  return (
    <>
      <LinkRow href="/terms" title="Terms" />
      <Separator />
      <LinkRow href="/privacy" title="Privacy" />
    </>
  );
}
