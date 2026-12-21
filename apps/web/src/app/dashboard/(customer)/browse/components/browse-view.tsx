"use client";

import { SearchField, Tag, TagGroup } from "@heroui/react";
import { formatMinutes } from "@web/lib/format";
import { useQueryStates } from "nuqs";
import { useCustomerStore } from "../../components/customer-store";
import { IDEAS } from "../../components/ideas";
import { ModelCard } from "../../components/model-card";
import { BROWSE_CATEGORIES, browseSearchParams } from "../search-params";

/** Every idea, by category and searchable. Opening one doesn't save it. */
export function BrowseView() {
  const { saved } = useCustomerStore();
  const [{ category, search }, setSearchParams] =
    useQueryStates(browseSearchParams);

  const q = search.trim().toLowerCase();
  const shown = IDEAS.filter(
    (idea) =>
      (category === "All" || idea.category === category) &&
      idea.model.name.toLowerCase().includes(q),
  );

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <TagGroup
          aria-label="Categories"
          selectionMode="single"
          selectedKeys={[category]}
          onSelectionChange={(keys) => {
            // Picking the selected category again keeps it selected.
            const [next] = keys;
            if (next)
              setSearchParams({
                category: next as (typeof BROWSE_CATEGORIES)[number],
              });
          }}
        >
          <TagGroup.List>
            {BROWSE_CATEGORIES.map((c) => (
              <Tag key={c} id={c}>
                {c}
              </Tag>
            ))}
          </TagGroup.List>
        </TagGroup>
        <SearchField
          aria-label="Search ideas"
          value={search}
          onChange={(next) => setSearchParams({ search: next })}
          className="w-full sm:w-64"
        >
          <SearchField.Group>
            <SearchField.SearchIcon />
            <SearchField.Input placeholder="Search ideas" />
            <SearchField.ClearButton />
          </SearchField.Group>
        </SearchField>
      </div>
      <p className="sr-only" aria-live="polite">
        {shown.length === 1 ? "1 idea" : `${shown.length} ideas`} shown
      </p>
      {shown.length === 0 ? (
        <p className="py-8 text-center text-muted">
          {q ? `No ideas match “${search.trim()}”.` : "No ideas here yet."}
        </p>
      ) : (
        <ul className="grid grid-cols-2 gap-x-2 gap-y-6 sm:grid-cols-3 lg:grid-cols-4">
          {shown.map(({ model, category: c }) => (
            <li key={model.id}>
              <ModelCard
                model={model}
                caption={
                  saved.some((m) => m.id === model.id)
                    ? "In Saved"
                    : `${c}, ${formatMinutes(model.minutesEach ?? 0)}`
                }
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
