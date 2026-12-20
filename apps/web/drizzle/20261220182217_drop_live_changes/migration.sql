-- Live updates are gone (the app refetches on focus and on push), so nothing
-- listens on the "changes" channel any more.
DROP TRIGGER IF EXISTS notify_change ON orders;
--> statement-breakpoint
DROP TRIGGER IF EXISTS notify_change ON order_lines;
--> statement-breakpoint
DROP TRIGGER IF EXISTS notify_change ON order_candidates;
--> statement-breakpoint
DROP TRIGGER IF EXISTS notify_change ON order_releases;
--> statement-breakpoint
DROP TRIGGER IF EXISTS notify_change ON order_events;
--> statement-breakpoint
DROP TRIGGER IF EXISTS notify_change ON order_chats;
--> statement-breakpoint
DROP TRIGGER IF EXISTS notify_change ON order_chat_messages;
--> statement-breakpoint
DROP TRIGGER IF EXISTS notify_change ON order_payments;
--> statement-breakpoint
DROP TRIGGER IF EXISTS notify_change ON customer_profiles;
--> statement-breakpoint
DROP TRIGGER IF EXISTS notify_change ON customer_saved_models;
--> statement-breakpoint
DROP TRIGGER IF EXISTS notify_change ON customer_cart_lines;
--> statement-breakpoint
DROP TRIGGER IF EXISTS notify_change ON maker_profiles;
--> statement-breakpoint
DROP TRIGGER IF EXISTS notify_change ON maker_printers;
--> statement-breakpoint
DROP TRIGGER IF EXISTS notify_change ON maker_stock;
--> statement-breakpoint
DROP FUNCTION IF EXISTS notify_order_change();
--> statement-breakpoint
DROP FUNCTION IF EXISTS notify_user_change();
