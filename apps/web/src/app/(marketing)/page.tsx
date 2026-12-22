import { buttonVariants, Chip } from "@heroui/react";
import brand from "@tinkroo/brand";
import { BrandLogo } from "@web/components/brand-logo";
import { DeviceTheme } from "@web/components/device-theme";
import {
  ArrowRight,
  Bell,
  Check,
  ChevronRight,
  Eye,
  EyeOff,
  Hand,
  MapPin,
  MessageCircle,
  MonitorSmartphone,
  Package,
  Plus,
  Tag,
  Wallet,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { type CSSProperties, Fragment, type ReactNode } from "react";
import {
  CartLine,
  MakerList,
  ModelTile,
  ReadyCard,
  SavedPhone,
} from "./components/app-previews";
import { SiteHeader } from "./components/site-header";
import { Waitlist } from "./components/waitlist";

/** Links here scroll to the waitlist with the maker role picked (see Waitlist). */
const MAKER_ANCHOR = "become-maker";

export const metadata: Metadata = {
  alternates: { canonical: "/" },
  title: { absolute: `${brand.name}: 3D prints from Makers near you` },
  description:
    "Save a model from Printables, MakerWorld or Thingiverse, send it to up to three Makers nearby, and collect the print with a 4-digit code. Join the waitlist.",
};

const WRAP = "mx-auto w-full max-w-[1184px] px-6 md:px-8";
const SECTION = "py-16 md:py-24";
const H2 =
  "text-[clamp(2rem,3.2vw,2.5rem)] leading-[1.1] font-extrabold tracking-[-0.03em] text-balance";
/** Section intros. */
const INTRO = "text-[1.1875rem] leading-normal text-muted text-pretty";
const LEAD = "text-[1.0625rem] leading-[1.55] text-muted text-pretty";
const TILE_SHADOW = "shadow-[0_14px_34px_rgba(28,25,23,0.18)]";

/** One accented word or phrase per heading. */
const HERO_WORDS = ["Get", "3D", "models", "printed", "by", "someone"];

const STEPS = [
  {
    preview: <CartLine />,
    title: "Share a model to the app",
    body: "Found something on Printables, MakerWorld or Thingiverse? Tap your phone's Share button to save it. Add saved models to your cart and set the material, colour and quantity for each.",
  },
  {
    preview: <MakerList />,
    title: "Pick up to 3 Makers nearby",
    body: "Makers are listed by distance. Your whole cart goes out as one request, and the first Maker to accept takes it. If nobody accepts within 24 hours, the request expires and you can choose again.",
  },
  {
    preview: <ReadyCard />,
    title: "Collect with a 4-digit code",
    body: "Chat with your Maker in the app, with text and photos. When your order is ready, pick it up and show your code. Self-collect only for now.",
  },
];

const STATUSES = [
  { label: "Requested", color: "default" },
  { label: "Accepted", color: "default" },
  // Blue isn't a theme colour yet; matches the app's Printing badge.
  {
    label: "Printing",
    color: "default",
    className: "bg-[#dbeafe] text-[#1e40af]",
  },
  { label: "Ready to collect", color: "success" },
  { label: "Collected", color: "default" },
] as const;

const MAKER_POINTS: {
  icon: ReactNode;
  title: string;
  body: string;
}[] = [
  {
    icon: <Wallet />,
    title: "Earn from your printer",
    body: `You set one price for each order. ${brand.name} keeps 5% of it, and the rest reaches your bank 2 working days after the customer collects.`,
  },
  {
    icon: <Package />,
    title: "Check each job before you accept",
    body: "Each request links to the model and lists the material, colour and quantity. Check it fits your printer, then accept or decline.",
  },
  {
    icon: <Hand />,
    title: "You choose what to take",
    body: "Accept or decline whole orders, never single items. If plans change after accepting, release the order with a reason. You confirm the price before you print.",
  },
  {
    icon: <MonitorSmartphone />,
    title: "Set up on the web in minutes",
    body: "Add your printer and build volume, the filament you stock, and the postal code where people collect.",
  },
  {
    icon: <Bell />,
    title: "Alerts where you already look",
    body: "New requests arrive by email, on by default. Browser notifications are there if you want them.",
  },
];

const FAQS: { q: string; a: string }[] = [
  {
    q: "Do I need to know anything about 3D printing?",
    a: "No. Pick a model you like and choose a material, colour and quantity. Your Maker does the printing, and you can message them with text and photos if you have a question.",
  },
  {
    q: "What if no Maker accepts my request?",
    a: "A request expires after 24 hours if no Maker accepts it. You can then send it again and choose up to 5 Makers this time.",
  },
  {
    q: "How much will a print cost?",
    a: "Pricing isn't set yet. Your Maker will always confirm the price before printing starts, and nothing is paid to join the waitlist.",
  },
  {
    q: "How do I get my print?",
    a: "You collect it from your Maker. Once they accept, you'll see their postal code, and at handover they check your 4-digit collection code. Delivery isn't offered yet.",
  },
  // On hold until printer verification (the connector) returns; Makers fill
  // in a form for now. Reword before restoring: the connector will also start
  // jobs a Maker has claimed, so "never sends it commands" is no longer true.
  // {
  //   q: "What does Verified mean?",
  //   a: `Verified means ${brand.name} has seen that maker’s printer working. Makers whose printer can’t be checked yet can still take requests, and show Not verified. Before you pick one, the app tells you what that means. Verified isn’t a promise about print quality.`,
  // },
  // {
  //   q: "As a maker, do I need to verify my printer?",
  //   a: `No. You can take requests without it. If your printer is supported, connect it to get the Verified badge. ${brand.name} only reads your printer’s status and never sends it commands, and your printer password stays at home.`,
  // },
  {
    q: "How do Makers get paid?",
    a: `You set one total when you accept an order. The customer pays it up front, plus a S$ 0.50 service fee. ${brand.name} keeps 5% of your total, and the rest is paid to your bank 2 working days after pickup.`,
  },
  {
    q: "As a Maker, who comes to collect, and what do they see?",
    a: "The customer whose order you accepted. Before you accept, they see only your area and rough distance. After you accept, they see your pickup postal code, never your street or unit number, and you see their first name. At handover, you check their 4-digit collection code.",
  },
  {
    q: "What if a print fails or isn't right?",
    a: "You can message your Maker in the app with text and photos. If the print looks different from the model, include a photo so they can see the issue.",
  },
  {
    q: `Where will ${brand.name} be available?`,
    a: "It starts in Singapore and is built to open in more places. Join the waitlist and we'll email you when it opens in your area.",
  },
];

export default function MarketingPage() {
  return (
    <DeviceTheme light>
      <div
        data-theme="marketing"
        className="flex min-h-full flex-col bg-background font-[-apple-system,BlinkMacSystemFont,system-ui,sans-serif] text-[1.0625rem] leading-[1.45] text-foreground"
      >
        <a
          href="#main"
          className={`${buttonVariants()} sr-only focus:not-sr-only focus:absolute focus:top-3 focus:left-4 focus:z-50`}
        >
          Skip to content
        </a>
        <SiteHeader />
        <main id="main" tabIndex={-1} className="outline-none">
          {/* Hero */}
          <section aria-labelledby="hero-h" className="pt-16 pb-16 md:pb-24">
            <div
              className={`${WRAP} grid items-center gap-12 lg:grid-cols-[minmax(0,1fr)_520px]`}
            >
              <div className="flex flex-col gap-6">
                <span className="mg-rise flex items-center gap-2 text-[15px] text-muted">
                  <MapPin aria-hidden="true" className="size-[18px]" />
                  Starting in Singapore
                </span>
                <h1
                  id="hero-h"
                  className="text-[clamp(2.5rem,4.2vw,3.5rem)] leading-[1.05] font-extrabold tracking-[-0.03em] text-balance"
                >
                  {HERO_WORDS.map((word, i) => (
                    <Fragment key={word}>
                      <span
                        className="mg-word"
                        style={{ "--d": `${60 + i * 60}ms` } as CSSProperties}
                      >
                        {word}
                      </span>{" "}
                    </Fragment>
                  ))}
                  <span
                    className="mg-word"
                    style={{ "--d": "420ms" } as CSSProperties}
                  >
                    <span
                      className="mg-underline text-link"
                      style={{ "--d": "800ms" } as CSSProperties}
                    >
                      near you
                    </span>
                  </span>
                </h1>
                <p className={`${INTRO} mg-rise max-w-[32em] [--d:500ms]`}>
                  Save a model from Printables, MakerWorld or Thingiverse to the
                  app. Send it to up to three Makers nearby. Collect the
                  finished part with a 4-digit code. You don't need a printer,
                  or to know how one works.
                </p>
                <div className="mg-rise flex flex-wrap items-center gap-x-8 gap-y-4 [--d:580ms]">
                  <a
                    href="#waitlist"
                    className={`${buttonVariants({ size: "lg" })} h-13 px-8 text-[1.0625rem] font-semibold md:h-13`}
                  >
                    Join the waitlist
                  </a>
                  <a
                    href={`#${MAKER_ANCHOR}`}
                    className="inline-flex min-h-11 items-center gap-1 font-semibold text-link underline-offset-4 hover:underline"
                  >
                    Have a 3D printer? Become a Maker
                    <ArrowRight
                      aria-hidden="true"
                      className="mg-arrow size-4"
                    />
                  </a>
                </div>
                <ul className="mg-rise flex flex-wrap gap-x-6 gap-y-2 text-[15px] text-muted [--d:660ms]">
                  {[
                    "iOS and Android app",
                    "Makers set up on the web",
                    "Nothing to pay now",
                  ].map((point) => (
                    <li key={point} className="flex items-center gap-2">
                      <Check
                        aria-hidden="true"
                        className="size-4 text-foreground"
                        strokeWidth={2.4}
                      />
                      {point}
                    </li>
                  ))}
                </ul>
              </div>
              <div className="relative h-[412px] overflow-hidden md:h-[620px]">
                <div
                  role="img"
                  aria-label={`The ${brand.name} app's Saved screen, showing models shared from Printables, surrounded by photos of printed models: a planter, a phone stand, a hex wall shelf and a headphone stand.`}
                  className="absolute top-0 left-1/2 h-[620px] w-[520px] origin-top -translate-x-1/2 scale-[0.66] md:scale-100"
                >
                  <ModelTile
                    model="planter"
                    className={`mg-settle mg-float mg-straighten absolute top-[72px] left-0 [--d:450ms] [--dur:5.2s] size-[180px] rotate-[-8deg] rounded-3xl object-cover ${TILE_SHADOW}`}
                  />
                  <ModelTile
                    model="stand"
                    className={`mg-settle mg-float mg-straighten absolute top-[352px] left-4 [--d:520ms] [--dur:4.4s] size-40 rotate-[5deg] rounded-[22px] object-cover ${TILE_SHADOW}`}
                  />
                  <ModelTile
                    model="shelf"
                    className={`mg-settle mg-float mg-straighten absolute top-6 left-[340px] [--d:600ms] [--dur:6s] size-44 rotate-[7deg] rounded-3xl object-cover ${TILE_SHADOW}`}
                  />
                  <ModelTile
                    model="headphones"
                    className={`mg-settle mg-float mg-straighten absolute top-[336px] left-[344px] [--d:680ms] [--dur:4.8s] size-[168px] rotate-[-5deg] rounded-[22px] object-cover ${TILE_SHADOW}`}
                  />
                  <div className="mg-sink absolute inset-0">
                    <div className="mg-settle absolute top-2.5 left-[110px] [--d:200ms] rotate-[-2deg]">
                      <SavedPhone />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* How it works */}
          <section
            id="how"
            aria-labelledby="how-h"
            className={`${SECTION} scroll-mt-24 border-y border-separator bg-surface`}
          >
            <div className={`${WRAP} flex flex-col gap-12`}>
              <div className="mg-reveal-kids grid items-end gap-x-12 gap-y-4 md:grid-cols-2">
                <h2 id="how-h" className={H2}>
                  From a link on your phone to a part in your hand
                </h2>
                <p className={`${INTRO} max-w-[30em]`}>
                  The model comes from a designer on a site you already browse.
                  A Maker near you prints it. {brand.name} connects the two and
                  owns no printers.
                </p>
              </div>
              <ol className="grid gap-6 md:grid-cols-3">
                {STEPS.map((step, i) => (
                  <li
                    key={step.title}
                    className="mg-reveal mg-lift flex flex-col gap-4 rounded-3xl bg-surface p-4 pb-6 shadow-[0_0_0_1px_var(--border)]"
                  >
                    <div
                      aria-hidden="true"
                      className="mg-preview flex h-56 items-center justify-center rounded-[18px] bg-default"
                    >
                      {step.preview}
                    </div>
                    <div className="flex flex-col gap-2 px-2">
                      <div className="flex items-center gap-2">
                        <span
                          aria-hidden="true"
                          className="mg-pop flex size-8 shrink-0 items-center justify-center rounded-full bg-foreground text-[15px] font-bold text-background"
                        >
                          {i + 1}
                        </span>
                        <h3 className="text-[1.1875rem] font-bold tracking-[-0.01em]">
                          <span className="sr-only">Step {i + 1}: </span>
                          {step.title}
                        </h3>
                      </div>
                      <p className={LEAD}>{step.body}</p>
                    </div>
                  </li>
                ))}
              </ol>
              <div className="mg-reveal flex flex-col gap-4">
                <h3 className="text-[1.0625rem] font-semibold">
                  Every order shows where it is
                </h3>
                <ol
                  aria-label="Order status, in order"
                  className="flex flex-wrap items-center gap-2"
                >
                  {STATUSES.map((s, i) => (
                    <li
                      key={s.label}
                      className="mg-pop flex items-center gap-2"
                      style={{ "--i": i } as CSSProperties}
                    >
                      <Chip
                        className={`mg-step px-4 py-1 text-[15px] font-semibold ${"className" in s ? s.className : ""}`}
                        color={s.color}
                        variant="soft"
                      >
                        {s.label}
                      </Chip>
                      {i < STATUSES.length - 1 ? (
                        <ChevronRight
                          aria-hidden="true"
                          className="mg-nudge size-4 text-muted"
                        />
                      ) : null}
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          </section>

          {/* Makers */}
          <section
            id="makers"
            aria-labelledby="makers-h"
            className={`${SECTION} scroll-mt-24`}
          >
            <div
              className={`${WRAP} grid items-start gap-x-16 gap-y-12 md:grid-cols-2`}
            >
              <div className="mg-reveal-kids flex flex-col gap-6">
                <h2 id="makers-h" className={H2}>
                  Your printer, printing for people down the road
                </h2>
                <p className={`${INTRO} max-w-[30em]`}>
                  Makers are people near you with a 3D printer. If you have one,
                  you can print orders for people in your area, on your terms.
                  Set up on the website, then switch on Accept new requests when
                  you're ready.
                </p>
                <div
                  aria-hidden="true"
                  className="relative h-[300px] overflow-hidden md:h-[392px]"
                >
                  <div className="absolute top-0 left-1/2 h-[392px] w-[480px] origin-top -translate-x-1/2 scale-[0.7] md:scale-100">
                    <ModelTile
                      model="vase"
                      className="mg-parallax mg-straighten absolute top-4 left-[136px] [--px:32px] size-[216px] rotate-[4deg] rounded-3xl object-cover shadow-[0_18px_40px_rgba(28,25,23,0.22)]"
                    />
                    <ModelTile
                      model="planter"
                      className={`mg-parallax mg-straighten absolute top-[72px] left-2 [--px:18px] size-40 rotate-[-9deg] rounded-[22px] object-cover ${TILE_SHADOW}`}
                    />
                    <ModelTile
                      model="label"
                      className={`mg-parallax mg-straighten absolute top-[104px] left-[320px] [--px:12px] size-[152px] rotate-[9deg] rounded-[22px] object-cover ${TILE_SHADOW}`}
                    />
                    <ModelTile
                      model="stand"
                      className={`mg-parallax mg-straighten absolute top-[232px] left-20 [--px:26px] size-36 rotate-[-4deg] rounded-[20px] object-cover ${TILE_SHADOW}`}
                    />
                    <ModelTile
                      model="organiser"
                      className={`mg-parallax mg-straighten absolute top-[240px] left-[248px] [--px:-14px] size-[136px] rotate-[6deg] rounded-[20px] object-cover ${TILE_SHADOW}`}
                    />
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
                  <a
                    href={`#${MAKER_ANCHOR}`}
                    className={`${buttonVariants({ size: "lg" })} h-13 px-8 text-[1.0625rem] font-semibold md:h-13`}
                  >
                    Join as a Maker
                  </a>
                  <span className="text-[15px] text-muted">
                    One account: Makers can order prints too
                  </span>
                </div>
              </div>
              <ul className="flex flex-col gap-6">
                {MAKER_POINTS.map((p) => (
                  <li key={p.title} className="mg-slide flex items-start gap-4">
                    <span
                      aria-hidden="true"
                      className="mg-pop flex size-10 shrink-0 items-center justify-center rounded-xl bg-surface shadow-[0_0_0_1px_var(--border)] [&>svg]:size-[22px] [&>svg]:stroke-[1.9]"
                    >
                      {p.icon}
                    </span>
                    <div className="flex flex-col gap-1">
                      <h3 className="text-[1.1875rem] font-bold tracking-[-0.01em]">
                        {p.title}
                      </h3>
                      <p className={LEAD}>{p.body}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </section>

          {/* Privacy */}
          <section
            id="privacy"
            aria-labelledby="privacy-h"
            className={`${SECTION} scroll-mt-24 border-y border-separator bg-surface`}
          >
            <div className={`${WRAP} flex flex-col gap-12`}>
              <div className="mg-reveal-kids flex max-w-[760px] flex-col gap-4">
                <h2 id="privacy-h" className={H2}>
                  No street addresses. Ever.
                </h2>
                <p className={INTRO}>
                  Makers get your first name. You get their postal code once
                  they accept. Each side sees what the job needs, when it needs
                  it.
                </p>
              </div>
              <div className="mg-card mg-lift overflow-hidden rounded-3xl bg-surface shadow-[0_0_0_1px_var(--border)]">
                <table className="w-full border-collapse text-left">
                  <caption className="sr-only">
                    What each person can see, before and after a Maker accepts
                  </caption>
                  <thead className="bg-default max-md:sr-only">
                    <tr className="text-[15px] text-default-soft-foreground">
                      <th
                        scope="col"
                        className="w-[26%] px-6 py-4 font-semibold"
                      >
                        Who sees what
                      </th>
                      <th scope="col" className="px-6 py-4 font-semibold">
                        <span className="inline-flex items-center gap-2">
                          <EyeOff
                            aria-hidden="true"
                            className="mg-pop size-[18px]"
                          />
                          Before a Maker accepts
                        </span>
                      </th>
                      <th scope="col" className="px-6 py-4 font-semibold">
                        <span className="inline-flex items-center gap-2">
                          <Eye
                            aria-hidden="true"
                            className="mg-pop size-[18px]"
                            style={{ "--i": 2 } as CSSProperties}
                          />
                          After a Maker accepts
                        </span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    <PrivacyRow
                      who="You see the Maker's"
                      before="Area and rough distance, while you choose"
                      after={
                        <>
                          <strong className="mg-mark font-semibold text-foreground">
                            Pickup postal code.
                          </strong>{" "}
                          Never a street or unit number.
                        </>
                      }
                    />
                    <PrivacyRow
                      who="The Maker sees your"
                      before="Area and rough distance"
                      after={
                        <strong className="mg-mark font-semibold text-foreground">
                          First name
                        </strong>
                      }
                    />
                  </tbody>
                </table>
              </div>
              <ul className="mg-reveal grid gap-x-8 gap-y-4 md:grid-cols-2">
                <li className="flex items-start gap-2">
                  <Tag
                    aria-hidden="true"
                    className="mg-pop size-[22px] shrink-0"
                    strokeWidth={1.9}
                  />
                  <span className={LEAD}>
                    <strong className="font-semibold text-foreground">
                      Price.
                    </strong>{" "}
                    Your Maker confirms it before printing. Nothing is paid now.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <MessageCircle
                    aria-hidden="true"
                    className="mg-pop size-[22px] shrink-0"
                    strokeWidth={1.9}
                  />
                  <span className={LEAD}>
                    <strong className="font-semibold text-foreground">
                      Chat and photos.
                    </strong>{" "}
                    Deleted 7 days after the handover is complete.
                  </span>
                </li>
              </ul>
            </div>
          </section>

          {/* FAQ */}
          <section
            id="faq"
            aria-labelledby="faq-h"
            className={`${SECTION} scroll-mt-24`}
          >
            <div
              className={`${WRAP} grid items-start gap-x-16 gap-y-8 md:grid-cols-[minmax(0,4fr)_minmax(0,7fr)]`}
            >
              <h2 id="faq-h" className={`${H2} mg-reveal`}>
                Questions, answered plainly
              </h2>
              <div className="rounded-3xl bg-surface px-6 shadow-[0_0_0_1px_var(--border)]">
                {FAQS.map((f) => (
                  <details
                    key={f.q}
                    className="group border-b border-separator last:border-b-0"
                  >
                    <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-4 py-4 text-[1.0625rem] font-semibold [&::-webkit-details-marker]:hidden">
                      <span className="underline-offset-4 group-hover:underline">
                        {f.q}
                      </span>
                      <Plus
                        aria-hidden="true"
                        className="size-5 flex-none transition-transform duration-150 group-open:rotate-45 motion-reduce:transition-none"
                        strokeWidth={2}
                      />
                    </summary>
                    <p className={`${LEAD} mb-6 max-w-[40em]`}>{f.a}</p>
                  </details>
                ))}
              </div>
            </div>
          </section>

          {/* Waitlist */}
          <section
            id="waitlist"
            aria-labelledby="waitlist-h"
            className={`${SECTION} scroll-mt-24 bg-surface-secondary`}
          >
            <span id={MAKER_ANCHOR} className="block scroll-mt-24" />
            <div
              className={`${WRAP} grid items-start gap-x-16 gap-y-12 md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]`}
            >
              <div className="mg-reveal-kids flex flex-col gap-6">
                <h2 id="waitlist-h" className={H2}>
                  Get in before it opens near you
                </h2>
                <p className={`${INTRO} max-w-[28em]`}>
                  Tell us which side you're on and where to reach you. It opens
                  in Singapore first.
                </p>
                <div className="flex flex-col gap-4">
                  <h3 className="text-[1.0625rem] font-semibold">
                    After you join
                  </h3>
                  <ol className="flex flex-col gap-4">
                    {[
                      `We email you when ${brand.name} opens near you.`,
                      "Customers get a link to the app for iOS or Android.",
                      "Makers get a link to the Maker website to add a printer, filament and pickup postal code.",
                    ].map((text, i) => (
                      <li key={text} className="flex items-start gap-2">
                        <span
                          aria-hidden="true"
                          className="mg-pop flex size-7 shrink-0 items-center justify-center rounded-full bg-foreground text-[15px] font-bold text-background"
                        >
                          {i + 1}
                        </span>
                        <span className="pt-1">{text}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              </div>
              <Waitlist />
            </div>
          </section>
        </main>

        <footer className="border-t border-separator bg-surface">
          <div
            className={`${WRAP} mg-reveal-kids flex flex-wrap items-start justify-between gap-8 py-12`}
          >
            <div className="flex flex-col gap-2">
              <BrandLogo />
              <span className="text-[15px] text-muted">
                Made around the corner. Starting in Singapore.
              </span>
            </div>
            <nav
              aria-label="Legal"
              className="flex flex-wrap gap-x-6 text-[15px] font-medium"
            >
              <Link
                href="/privacy"
                className="inline-flex min-h-11 items-center text-link underline"
              >
                Privacy notice
              </Link>
              <Link
                href="/terms"
                className="inline-flex min-h-11 items-center text-link underline"
              >
                Terms
              </Link>
            </nav>
          </div>
        </footer>
      </div>
    </DeviceTheme>
  );
}

function PrivacyRow({
  who,
  before,
  after,
}: {
  who: string;
  before: ReactNode;
  after: ReactNode;
}) {
  return (
    <tr className="mg-reveal border-t border-separator max-md:block max-md:border-t-0 max-md:py-4">
      <th
        scope="row"
        className="p-6 align-top font-bold max-md:block max-md:px-6 max-md:py-2"
      >
        {who}
      </th>
      <td className="p-6 align-top text-muted max-md:block max-md:px-6 max-md:py-2">
        <span
          aria-hidden="true"
          className="mb-1 block text-[13px] font-semibold md:hidden"
        >
          Before a Maker accepts
        </span>
        {before}
      </td>
      <td className="p-6 align-top text-muted max-md:block max-md:px-6 max-md:py-2">
        <span
          aria-hidden="true"
          className="mb-1 block text-[13px] font-semibold md:hidden"
        >
          After a Maker accepts
        </span>
        {after}
      </td>
    </tr>
  );
}
