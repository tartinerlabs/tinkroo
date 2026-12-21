import { parseAsString, parseAsStringLiteral } from "nuqs/server";
import { IDEA_CATEGORIES } from "../components/ideas";

export const BROWSE_CATEGORIES = ["All", ...IDEA_CATEGORIES] as const;

export const browseSearchParams = {
  category: parseAsStringLiteral(BROWSE_CATEGORIES).withDefault("All"),
  search: parseAsString.withDefault(""),
};
