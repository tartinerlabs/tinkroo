import { Link } from "@heroui/react";
import brand from "@tinkroo/brand";
import { DeviceTheme } from "@web/components/device-theme";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Terms",
  alternates: { canonical: "/terms" },
};

const sections = [
  {
    title: `What ${brand.name} is`,
    body: [
      `${brand.name} connects people who want something 3D printed (customers) with people near them who own a 3D printer (Makers). ${brand.name} doesn't own printers or print anything itself. Each print is made by an independent Maker.`,
      "One account can be both: you can order prints and, if you set up a printer, print for others.",
    ],
  },
  {
    title: "Your account",
    body: [
      `You log in with Google. Keep your Google account secure, because anyone who can use it can use ${brand.name} as you.`,
      `You can delete your ${brand.name} account at any time from Account in the app.`,
    ],
  },
  {
    title: "Ordering prints",
    body: [
      "You send one request with your models to up to 3 Makers. Each request waits 24 hours. The first Maker to accept gets the whole order; if nobody accepts, the request expires and you can choose again.",
      "Only share models you're allowed to have printed. Don't request anything illegal, dangerous, or that copies someone else's protected design without permission.",
      "You collect your order in person from the Maker, with a 4-digit collection code.",
    ],
  },
  {
    title: "Printing as a Maker",
    body: [
      "Keep your printer, filament in stock and pickup area up to date, so you only get requests you can print. Turn off Accept new requests when you're away or busy.",
      "When you accept a request, print every model in it, mark it ready only when everything is done, and hand it all over together. If you can't finish, release the job with a reason so the customer can choose another Maker.",
      "You can decline any request, and you may refuse to print anything you think is unsafe or not allowed.",
    ],
  },
  {
    title: "Chat",
    body: [
      "A customer and the Maker who accepted their order can chat about it. Be respectful, and use chat only for that order, such as agreeing where to meet.",
    ],
  },
  {
    title: "Things you must not do",
    body: [
      `Don't harass anyone, give false information, try to get around ${brand.name}'s privacy protections (for example by asking for someone's street address), or use ${brand.name} to break the law.`,
      "We may suspend or close accounts that break these terms.",
    ],
  },
  {
    title: "Our responsibility",
    body: [
      `${brand.name} is an early version and may change, pause or have errors. Prints are made by Makers, not by ${brand.name}, so check your prints before you use them, especially for anything that bears weight, gets hot or touches food.`,
    ],
  },
  {
    title: "Changes",
    body: [
      "We may update these terms. We'll show the new date at the top of this page, and tell you in the app about important changes.",
    ],
  },
];

export default function TermsPage() {
  return (
    <DeviceTheme light>
      <main className="mx-auto flex w-full max-w-2xl flex-col gap-8 px-6 py-12">
        <header className="flex flex-col gap-2">
          <h1 className="font-semibold text-3xl">Terms</h1>
          <p className="text-sm text-muted">Last updated 13 December 2026</p>
          <p className="text-muted">
            These terms apply when you use {brand.name}, in the app or on the
            web. Read them with our{" "}
            <Link href="/privacy" className="text-link underline">
              Privacy Policy
            </Link>
            .
          </p>
        </header>
        {sections.map((s) => (
          <section key={s.title} className="flex flex-col gap-2">
            <h2 className="text-lg font-semibold">{s.title}</h2>
            {s.body.map((p) => (
              <p key={p} className="text-muted">
                {p}
              </p>
            ))}
          </section>
        ))}
      </main>
    </DeviceTheme>
  );
}
