import type { SavedModel } from "@web/lib/data/types";

/**
 * The app bundles this file, so no server imports.
 *
 * Reads a model link from Printables, MakerWorld or Thingiverse. Links are
 * saved as they are: nothing is fetched from the model sites.
 */
export type ModelLink = {
  /** Stable id for Saved, e.g. "printables:3161", so a link is saved once. */
  id: string;
  site: "Printables" | "MakerWorld" | "Thingiverse";
  /** Clean link to the model page, without tracking or locale. */
  url: string;
  /** Name guessed from the link's slug, e.g. "3d-benchy" → "3d benchy". Empty when none. */
  suggestedName: string;
};

const sites = [
  {
    site: "Printables",
    // printables.com/model/3161-3d-benchy, /cs/model/…, old prusaprinters.org/prints/…
    host: /^(?:www\.)?(?:printables\.com|prusaprinters\.org)$/,
    path: /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(?:model|prints)\/(\d+)(?:-([^/]+))?/i,
    url: (id: string) => `https://www.printables.com/model/${id}`,
  },
  {
    site: "MakerWorld",
    // makerworld.com/en/models/3758988-spiral-hammer#profileId-…
    host: /^(?:www\.)?makerworld\.com$/,
    path: /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?models\/(\d+)(?:-([^/]+))?/i,
    url: (id: string) => `https://makerworld.com/en/models/${id}`,
  },
  {
    site: "Thingiverse",
    // thingiverse.com/thing:763622 (no slug in the link)
    host: /^(?:www\.)?thingiverse\.com$/,
    path: /^\/thing:(\d+)(?:\/|$)/i,
    url: (id: string) => `https://www.thingiverse.com/thing:${id}`,
  },
] as const;

/** First web link in shared text such as "Check out this model https://…". */
function firstLink(text: string) {
  const match = text.match(/(?:https?:\/\/|www\.)[^\s<>"']+/i);
  if (match) return match[0].replace(/[).,!?]+$/, "");
  // A bare "printables.com/model/…" without a scheme.
  return text.trim().split(/\s+/)[0] ?? "";
}

function nameFromSlug(slug: string | undefined) {
  if (!slug) return "";
  let text = slug;
  try {
    text = decodeURIComponent(slug);
  } catch {}
  const words = text.replace(/[-_]+/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** Returns null when the text has no link to a model on a supported site. */
export function parseModelLink(text: string): ModelLink | null {
  const raw = firstLink(text);
  if (!raw) return null;

  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return null;
  }

  const host = url.hostname.toLowerCase();
  for (const site of sites) {
    if (!site.host.test(host)) continue;
    const match = url.pathname.match(site.path);
    if (!match) return null;
    const [, id, slug] = match;
    return {
      id: `${site.site.toLowerCase()}:${id}`,
      site: site.site,
      url: site.url(id),
      suggestedName: nameFromSlug(slug),
    };
  }
  return null;
}

/** A Saved entry for a link: the customer's name for it, the site and the link. */
export function linkedModel(link: ModelLink, name: string): SavedModel {
  return {
    id: link.id,
    name,
    source: link.site,
    url: link.url,
    // Neutral tile colour (data, not a theme colour). Matches no filament
    // colour, so the colour picker starts on the first one.
    hex: "#d4d4d8",
  };
}
