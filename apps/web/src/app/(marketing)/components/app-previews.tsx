import { Chip } from "@heroui/react";
import { Check, List, Plus, ShoppingCart, Star } from "lucide-react";
import Image from "next/image";
import type { CSSProperties } from "react";
import cup from "../models/cup.webp";
import headphones from "../models/headphones.webp";
import label from "../models/label.webp";
import octopus from "../models/octopus.webp";
import organiser from "../models/organiser.webp";
import planter from "../models/planter.webp";
import shelf from "../models/shelf.webp";
import stand from "../models/stand.webp";
import vase from "../models/vase.webp";

const models = {
  organiser,
  shelf,
  label,
  headphones,
  planter,
  octopus,
  stand,
  vase,
  cup,
};
type Model = keyof typeof models;

export function ModelTile({
  model,
  className,
}: {
  model: Model;
  className: string;
}) {
  return <Image src={models[model]} alt="" unoptimized className={className} />;
}

const SAVED: {
  model: Model;
  name: string;
  isNew?: boolean;
  inCart?: boolean;
}[] = [
  { model: "organiser", name: "Modular cable organiser", isNew: true },
  { model: "shelf", name: "Hex wall shelf", inCart: true },
  { model: "label", name: "Desk drawer label holder" },
  { model: "headphones", name: "Over-ear headphone stand" },
];

/** The app's Saved tab inside a phone frame, for the hero. */
export function SavedPhone() {
  return (
    <div className="h-[600px] w-[300px] rounded-[46px] bg-foreground p-2 shadow-[0_24px_60px_rgba(28,25,23,0.28)]">
      <div className="relative size-full overflow-hidden rounded-[36px] bg-background leading-[1.3]">
        <span className="absolute top-2.5 left-1/2 h-6 w-[84px] -translate-x-1/2 rounded-full bg-foreground" />
        <div className="flex flex-col gap-2 px-4 pt-12">
          <div className="flex items-center justify-between">
            <span className="text-2xl font-bold tracking-[-0.02em]">Saved</span>
            <span className="flex size-8 items-center justify-center rounded-full bg-[#ffedd5] text-link">
              <Plus className="size-4" strokeWidth={2.4} />
            </span>
          </div>
          <span className="text-[13px] text-muted">
            Models you shared from Printables, MakerWorld or Thingiverse.
          </span>
          <div className="mt-1 grid grid-cols-2 gap-x-2 gap-y-4">
            {SAVED.map((m) => (
              <div key={m.name} className="flex flex-col gap-1">
                <div className="relative aspect-square overflow-hidden rounded-2xl bg-border">
                  <ModelTile
                    model={m.model}
                    className="size-full object-cover"
                  />
                  {m.isNew ? (
                    <span className="mg-rise absolute top-1.5 left-1.5 rounded-full bg-foreground [--d:1200ms] px-2 py-1 text-[13px] font-semibold text-background">
                      New
                    </span>
                  ) : null}
                </div>
                <span className="text-[13px] font-semibold">{m.name}</span>
                {m.inCart ? (
                  <span className="flex items-center gap-1 text-[13px] text-muted">
                    <span className="size-1.5 rounded-full bg-success" />
                    In cart
                  </span>
                ) : null}
              </div>
            ))}
          </div>
        </div>
        <div className="absolute inset-x-3 bottom-3 grid h-[52px] grid-cols-3 rounded-full bg-white/90 text-[13px] font-semibold shadow-[0_0_0_1px_rgba(28,25,23,0.06),0_8px_24px_rgba(28,25,23,0.12)]">
          <TabItem
            icon={<Star className="size-[18px] fill-current" />}
            label="Saved"
            current
          />
          <TabItem
            icon={<ShoppingCart className="size-[18px]" />}
            label="Cart"
          />
          <TabItem icon={<List className="size-[18px]" />} label="Orders" />
        </div>
      </div>
    </div>
  );
}

function TabItem({
  icon,
  label,
  current = false,
}: {
  icon: React.ReactNode;
  label: string;
  current?: boolean;
}) {
  return (
    <span
      className={`flex flex-col items-center justify-center ${current ? "text-link" : "text-muted"}`}
    >
      {icon}
      {label}
    </span>
  );
}

/** A cart line, for step 1. */
export function CartLine() {
  return (
    <div className="flex w-[224px] rotate-[-2deg] items-center gap-2 rounded-[18px] bg-surface p-2 shadow-[0_1px_2px_rgba(28,25,23,0.08),0_8px_24px_rgba(28,25,23,0.08)]">
      <ModelTile model="shelf" className="size-[72px] shrink-0 rounded-xl" />
      <div className="flex min-w-0 flex-col gap-1">
        <span className="text-[15px] font-semibold">Hex wall shelf</span>
        <span className="text-[13px] text-muted">From Printables</span>
        <span className="flex flex-wrap gap-1">
          <Chip size="sm" variant="soft">
            PLA
          </Chip>
          <Chip size="sm" variant="soft">
            Sand
          </Chip>
          <Chip size="sm" variant="soft">
            ×<Digit value={2} />
          </Chip>
        </span>
      </div>
    </div>
  );
}

const MAKERS = [
  {
    initials: "WL",
    name: "Wei Ling",
    meta: "Tampines, about 1 km",
    verified: false,
    picked: true,
  },
  {
    initials: "AR",
    name: "Arjun",
    meta: "Bedok, about 3 km",
    verified: true,
    picked: true,
  },
  {
    initials: "MT",
    name: "Marcus",
    meta: "Simei, about 3 km",
    verified: false,
    picked: false,
  },
];

/** Choose makers, for step 2. */
export function MakerList() {
  return (
    <div className="w-[248px] rotate-[1.5deg] rounded-[18px] bg-surface px-4 py-1 shadow-[0_1px_2px_rgba(28,25,23,0.08),0_8px_24px_rgba(28,25,23,0.08)]">
      {MAKERS.map((m, i) => (
        <div
          key={m.name}
          className={`flex items-center gap-2 py-2 ${i < MAKERS.length - 1 ? "border-b border-separator" : ""}`}
        >
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-border text-[13px] font-semibold text-default-soft-foreground">
            {m.initials}
          </span>
          <span className="flex grow flex-col">
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="text-[15px] font-semibold">{m.name}</span>
              {/* On hold until printer verification returns.
              <Chip
                size="sm"
                variant={m.verified ? "primary" : "secondary"}
                color={m.verified ? "accent" : "default"}
              >
                {m.verified ? "Verified" : "Not verified"}
              </Chip>
              */}
            </span>
            <span className="text-[13px] text-muted">{m.meta}</span>
          </span>
          {m.picked ? (
            <span
              className="mg-pop flex size-6 shrink-0 items-center justify-center rounded-full bg-foreground text-background"
              style={{ "--i": i * 2 } as CSSProperties}
            >
              <Check className="mg-draw size-3.5" strokeWidth={3} />
            </span>
          ) : (
            <span className="size-6 shrink-0 rounded-full border-2 border-muted" />
          )}
        </div>
      ))}
    </div>
  );
}

/** Ready to collect with the pickup code, for step 3. */
export function ReadyCard() {
  return (
    <div className="flex w-[248px] rotate-[-1.5deg] flex-col gap-1 rounded-[22px] bg-success-soft p-4 shadow-[0_8px_24px_rgba(28,25,23,0.08)]">
      <span className="flex items-center justify-between">
        <span className="flex items-center gap-2 text-[13px] font-semibold text-success">
          <span className="mg-ping size-1.5 rounded-full bg-success" />
          Ready to collect
        </span>
        <span className="font-mono text-[13px] font-semibold text-success">
          TK-1038
        </span>
      </span>
      <span className="text-[15px] leading-snug font-bold">
        Your prints are waiting with Wei Ling
      </span>
      <div className="mt-2 flex items-center justify-between gap-2 rounded-2xl bg-surface p-4">
        <span className="text-[13px] leading-tight text-muted">
          Show this
          <br />
          pickup code
        </span>
        <span className="font-mono text-2xl font-semibold tracking-[0.08em] tabular-nums">
          <Digit value={4} />
          <Digit value={8} index={1} />
          <Digit value={1} index={2} />
          <Digit value={7} index={3} />
        </span>
      </div>
    </div>
  );
}

/** One odometer digit, 0–9 stacked; it rolls up to value as it scrolls into view. */
function Digit({ value, index = 0 }: { value: number; index?: number }) {
  return (
    <span
      className="mg-digit"
      style={{ "--v": value, "--i": index } as CSSProperties}
    >
      <span>
        {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => (
          <span key={d}>{d}</span>
        ))}
      </span>
    </span>
  );
}
