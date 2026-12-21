import type { SavedModel } from "@web/lib/data/types";

/**
 * Ideas to start with: sample models Makers like to print, copied from the
 * app's catalogue (apps/mobile/src/data/mock.ts). Opening one doesn't save it;
 * the customer saves it or adds it to the cart from the model page.
 */

/** Sample photos, shown through next/image (see images in next.config.ts). */
const photo = (id: string) =>
  `https://images.unsplash.com/${id}?w=800&h=800&fit=crop&q=75`;

export const IDEA_CATEGORIES = ["Desk", "Home", "Plants", "Gaming"] as const;
export type IdeaCategory = (typeof IDEA_CATEGORIES)[number];

export type Idea = { category: IdeaCategory; model: SavedModel };

export const IDEAS: Idea[] = [
  {
    category: "Desk",
    model: {
      id: "organiser",
      name: "Modular cable organiser",
      image: photo("photo-1760348213270-7cd00b8c3405"),
      source: "printables.com",
      fileCount: 3,
      sizeMm: [118, 64, 40],
      hex: "#3a3d45",
      gramsEach: 46,
      minutesEach: 200,
    },
  },
  {
    category: "Plants",
    model: {
      id: "planter",
      name: "Planter with drip tray",
      image: photo("photo-1604762525953-2c80447cc4a6"),
      source: "thingiverse.com",
      fileCount: 2,
      sizeMm: [120, 120, 110],
      hex: "#f4f4f1",
      gramsEach: 95,
      minutesEach: 330,
    },
  },
  {
    category: "Home",
    model: {
      id: "shelf",
      name: "Hex wall shelf",
      image: photo("photo-1790009678682-c2a7f1706605"),
      source: "makerworld.com",
      fileCount: 1,
      sizeMm: [180, 156, 90],
      hex: "#d8c3a0",
      gramsEach: 88,
      minutesEach: 280,
    },
  },
  {
    category: "Desk",
    model: {
      id: "headphones",
      name: "Over-ear headphone stand",
      image: photo("photo-1646771032150-6243ff3aea4d"),
      source: "printables.com",
      fileCount: 2,
      sizeMm: [140, 110, 270],
      hex: "#9a9ea8",
      gramsEach: 120,
      minutesEach: 420,
    },
  },
  {
    category: "Gaming",
    model: {
      id: "knight",
      name: "Miniature knight",
      image: photo("photo-1586165368502-1bad197a6461"),
      source: "thingiverse.com",
      fileCount: 1,
      sizeMm: [28, 28, 40],
      hex: "#9a9ea8",
      gramsEach: 9,
      minutesEach: 45,
    },
  },
  {
    category: "Desk",
    model: {
      id: "label",
      name: "Desk drawer label holder",
      image: photo("photo-1650229068182-6931ccb389c2"),
      source: "label-holder.3mf",
      fileCount: 1,
      sizeMm: [40, 12, 18],
      hex: "#3a3d45",
      gramsEach: 6,
      minutesEach: 25,
    },
  },
  {
    category: "Gaming",
    model: {
      id: "tower",
      name: "Castle tower",
      image: photo("photo-1733395531812-de3356c63a51"),
      source: "printables.com",
      fileCount: 2,
      sizeMm: [60, 60, 120],
      hex: "#2f4a8a",
      gramsEach: 28,
      minutesEach: 110,
    },
  },
  {
    category: "Desk",
    model: {
      id: "headphone-hook",
      name: "Under-desk headphone hook",
      image: photo("photo-1644874286981-c21d8f43e2f2"),
      source: "printables.com",
      fileCount: 1,
      sizeMm: [70, 40, 55],
      hex: "#9a9ea8",
      gramsEach: 32,
      minutesEach: 110,
    },
  },
];

export const findIdea = (modelId: string) =>
  IDEAS.find((idea) => idea.model.id === modelId);

/** True for the sample photos above, which next/image may optimise. */
export const isIdeaPhoto = (src: string) =>
  src.startsWith("https://images.unsplash.com/");

/**
 * The account keeps only a model's name, source and size, so a saved idea gets
 * its photo and estimates back here, as the app does.
 */
export function withIdea<M extends SavedModel>(model: M): M {
  const idea = findIdea(model.id)?.model;
  if (!idea) return model;
  return {
    ...model,
    image: model.image ?? idea.image,
    sizeMm: model.sizeMm ?? idea.sizeMm,
    gramsEach: model.gramsEach ?? idea.gramsEach,
    minutesEach: model.minutesEach ?? idea.minutesEach,
  };
}
