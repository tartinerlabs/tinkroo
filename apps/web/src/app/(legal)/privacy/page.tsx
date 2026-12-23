import { Link } from "@heroui/react";
import brand from "@tinkroo/brand";
import { DeviceTheme } from "@web/components/device-theme";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Privacy Policy",
  alternates: { canonical: "/privacy" },
};

const sections = [
  {
    title: "What we collect",
    list: true,
    body: [
      "Your Google account's name, email address and profile photo, when you log in.",
      "Your postal code and the area it's in, to find Makers near you and sort them by distance.",
      "Your orders: the models you send, their material, colour and quantity, your notes, and each order's status.",
      "Chat messages and photos between a customer and the Maker printing their order.",
      "Problems you report about an order, which we also receive by email.",
      "If you're a Maker: your printer and its build volume, the filament you stock, your pickup postal code and area, and how you'd like to hear about new requests.",
      "Models you save in the app stay on your phone until you add them to your cart.",
    ],
  },
  {
    title: "Who sees your location",
    body: [
      "Customers choosing a Maker see the Maker's area, such as Tampines, and a rough distance. After a Maker accepts, that customer also sees the Maker's pickup postal code.",
      "Makers see a customer's area and distance, and the customer's first name after accepting.",
      "We never show anyone's street, block or unit. Agree the exact meeting spot in chat.",
    ],
  },
  {
    title: "How we use it",
    body: [
      `To run ${brand.name}: match requests to Makers who can print them, show order status, let you chat and collect your order, and send you alerts about your orders and print jobs.`,
      "We don't sell your personal data, and we don't use it for advertising.",
    ],
  },
  {
    title: "Alerts",
    body: [
      "You can get alerts about your orders and print jobs on your phone, in your browser and by email. You can turn each one off at any time in Settings. Alert emails are on until you turn them off, there or from the link in each one. We also email you when you report a problem or delete your account, and you can't turn those off.",
      "Resend delivers our emails, so it handles your email address and what each email says. Stripe emails your payment receipts, so we give it your email address when you pay.",
    ],
  },
  {
    title: "How long we keep it",
    body: [
      "Order chats are deleted for good 7 days after an order is collected. If an order is cancelled or released, its chat becomes read-only and is deleted 7 days later. An open refund or dispute keeps the chat until it's resolved.",
      "When you delete your account, we delete your personal data, except what we must keep by law.",
    ],
  },
  {
    title: "Your choices",
    body: [
      "You can change your postal code, alerts and Maker details at any time, and delete your account from Account in the app.",
      "You can ask us for a copy of your personal data, or to correct it, under Singapore's Personal Data Protection Act.",
    ],
  },
  {
    title: "Changes",
    body: [
      "We may update this policy. We'll show the new date at the top of this page, and tell you in the app about important changes.",
    ],
  },
];

export default function PrivacyPage() {
  return (
    <DeviceTheme light>
      <main className="mx-auto flex w-full max-w-2xl flex-col gap-8 px-6 py-12">
        <header className="flex flex-col gap-2">
          <h1 className="font-semibold text-3xl">Privacy Policy</h1>
          <p className="text-sm text-muted">Last updated 23 December 2026</p>
          <p className="text-muted">
            How {brand.name} handles your personal data, in the app and on the
            web. See also our{" "}
            <Link href="/terms" className="text-link underline">
              Terms
            </Link>
            .
          </p>
        </header>
        {sections.map((s) => (
          <section key={s.title} className="flex flex-col gap-2">
            <h2 className="text-lg font-semibold">{s.title}</h2>
            {"list" in s ? (
              <ul className="flex list-disc flex-col gap-1 pl-6 text-muted">
                {s.body.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            ) : (
              s.body.map((p) => (
                <p key={p} className="text-muted">
                  {p}
                </p>
              ))
            )}
          </section>
        ))}
      </main>
    </DeviceTheme>
  );
}
