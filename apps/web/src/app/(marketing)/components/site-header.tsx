import { buttonVariants } from "@heroui/react";
import { BrandLogo } from "@web/components/brand-logo";

const SECTIONS = [
  { href: "#how", label: "How it works" },
  { href: "#makers", label: "For Makers" },
  { href: "#privacy", label: "Privacy" },
  { href: "#faq", label: "FAQ" },
];

/** Marketing header: section links, wrapping onto their own row on small screens. */
export function SiteHeader() {
  return (
    <header className="mg-header sticky top-0 z-40 bg-surface shadow-[0_1px_0_var(--separator)]">
      <div className="mx-auto flex min-h-[72px] w-full max-w-[1184px] flex-wrap items-center justify-between gap-x-8 gap-y-2 px-6 py-4 md:px-8">
        <a href="#main" className="block">
          <BrandLogo />
        </a>
        <nav
          aria-label="Page sections"
          className="order-3 flex basis-full flex-wrap items-center gap-x-6 text-[15px] font-medium md:order-none md:basis-auto md:flex-1 md:gap-x-8"
        >
          {SECTIONS.map((s) => (
            <a
              key={s.href}
              href={s.href}
              className="inline-flex min-h-11 items-center text-default-soft-foreground underline-offset-4 hover:text-foreground hover:underline"
            >
              {s.label}
            </a>
          ))}
        </nav>
        <a
          href="#waitlist"
          className={`${buttonVariants({ variant: "outline" })} h-11 bg-surface px-6 text-[15px] font-semibold whitespace-nowrap md:h-11`}
        >
          Join the waitlist
        </a>
      </div>
    </header>
  );
}
