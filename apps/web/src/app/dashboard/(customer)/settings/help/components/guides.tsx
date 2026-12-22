"use client";

import { Accordion } from "@heroui/react";
import brand from "@tinkroo/brand";

// The app's guides (apps/mobile/src/app/help.tsx), worded for the web.
const GUIDES = [
  {
    id: "how",
    title: `How ${brand.name} works`,
    body: "Save models you like, add them to your cart and send a request to up to 3 Makers near you. The first to accept gives you one price and a ready-by date. You pay, they print, and you collect from them.",
  },
  {
    id: "pickup",
    title: "Pickup and codes",
    body: "Your Maker’s postal code shows on your order page when it’s ready to collect. Agree a time in chat, then show your 4-digit collection code when you meet.",
  },
  {
    id: "paying",
    title: "Paying and refunds",
    body: "You pay the Maker’s price plus a S$ 0.50 service fee. If the Maker can’t finish your order after you’ve paid, you get a full refund and can choose another Maker. If something’s wrong with a print, report it from your order page.",
  },
  {
    id: "safety",
    title: "Safety and privacy",
    body: "Makers see your name only after they accept, and only the Maker who accepts can download your files. Chats and photos disappear 7 days after you collect. You can block someone from their chat.",
  },
];

export function Guides() {
  return (
    <Accordion>
      {GUIDES.map((guide) => (
        <Accordion.Item key={guide.id} id={guide.id}>
          <Accordion.Heading>
            <Accordion.Trigger className="text-base">
              {guide.title}
              <Accordion.Indicator />
            </Accordion.Trigger>
          </Accordion.Heading>
          <Accordion.Panel>
            <Accordion.Body>{guide.body}</Accordion.Body>
          </Accordion.Panel>
        </Accordion.Item>
      ))}
    </Accordion>
  );
}
