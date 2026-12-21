ALTER TABLE "customer_cart_lines" ADD COLUMN "measure_state" text;--> statement-breakpoint
ALTER TABLE "customer_cart_lines" ADD COLUMN "grams_each" real;--> statement-breakpoint
ALTER TABLE "customer_cart_lines" ADD COLUMN "minutes_each" real;--> statement-breakpoint
ALTER TABLE "order_candidates" ADD COLUMN "estimate" jsonb;