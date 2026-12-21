"use client";

import { ListView } from "@heroui-pro/react";
import { ChevronRight, FilePlus, Lightbulb, Link } from "lucide-react";
import { useState } from "react";
import { AddModelModal } from "../saved/components/add-model-modal";

const WAYS = [
  {
    id: "link",
    icon: Link,
    title: "Paste a link",
    description: "From a model website",
  },
  {
    id: "file",
    icon: FilePlus,
    title: "Upload a file",
    description: "A model file from your computer",
  },
  {
    id: "browse",
    icon: Lightbulb,
    title: "Browse ideas",
    description: "Things Makers like to print",
  },
] as const;

/** The three ways to add a model, as in the app's Home. */
export function WaysToAdd() {
  const [adding, setAdding] = useState(false);
  const [tab, setTab] = useState<"link" | "file">("link");

  return (
    <>
      <ListView
        aria-label="Ways to add a model"
        onAction={(key) => {
          if (key !== "link" && key !== "file") return;
          setTab(key);
          setAdding(true);
        }}
      >
        {WAYS.map((way) => (
          <ListView.Item
            key={way.id}
            id={way.id}
            textValue={way.title}
            href={way.id === "browse" ? "/dashboard/browse" : undefined}
          >
            <way.icon className="size-5 shrink-0" aria-hidden="true" />
            <ListView.ItemContent>
              <ListView.Title>{way.title}</ListView.Title>
              <ListView.Description>{way.description}</ListView.Description>
            </ListView.ItemContent>
            <ListView.ItemAction>
              <ChevronRight className="size-4 text-muted" aria-hidden="true" />
            </ListView.ItemAction>
          </ListView.Item>
        ))}
      </ListView>
      {/* Keyed by tab, so it opens on the way that was picked. */}
      <AddModelModal
        key={tab}
        defaultTab={tab}
        isOpen={adding}
        onOpenChange={setAdding}
      />
    </>
  );
}
