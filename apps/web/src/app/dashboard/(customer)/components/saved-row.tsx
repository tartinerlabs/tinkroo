"use client";

import Link from "next/link";
import { useCustomerStore } from "./customer-store";
import { ModelCard } from "./model-card";

const SHOWN = 4;

/** One row of Saved on Home, when anything is saved; See all opens the rest. */
export function SavedRow() {
  const { isLoaded, saved } = useCustomerStore();
  if (!isLoaded || saved.length === 0) return null;

  return (
    <section aria-labelledby="home-saved" className="flex flex-col gap-4">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="home-saved" className="font-semibold text-lg">
          Saved
        </h2>
        {saved.length > SHOWN ? (
          <Link
            href="/dashboard/saved"
            className="text-link text-sm"
            aria-label={`See all ${saved.length} saved models`}
          >
            See all {saved.length}
          </Link>
        ) : null}
      </div>
      <ul className="grid grid-cols-2 gap-x-2 gap-y-6 sm:grid-cols-4">
        {saved.slice(0, SHOWN).map((model) => (
          <li key={model.id}>
            <ModelCard model={model} />
          </li>
        ))}
      </ul>
    </section>
  );
}
