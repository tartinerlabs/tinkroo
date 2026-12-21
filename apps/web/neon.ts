import { defineConfig } from "@neon/config/v1";

export default defineConfig({
  // Declare your Neon services here
  auth: false,
  buckets: {
    // Maker printer verification photos; staff-only, so private
    "printer-photos": { access: "private" },
    // Photos in order chats; only the customer and the Maker see them
    "chat-photos": { access: "private" },
    // Customers' own photos for saved models; only they see them
    "saved-photos": { access: "private" },
    // Customers' model files; only the accepted Maker can download them
    "model-files": { access: "private" },
  },
  // Branch policy: per-branch tuning
  branch: (branch) => {
    if (branch.isDefault) {
      // Default branch: no overrides, uses project defaults
      return {};
    }
    if (!branch.exists) {
      // New non-default branches: auto-expire
      // Run `neon checkout <name>` to create a new branch with these settings
      return { ttl: "7d" };
    }
    // Existing branch: no changes
    return {};
  },
});
