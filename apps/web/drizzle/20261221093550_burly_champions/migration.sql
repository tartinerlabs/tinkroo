ALTER TABLE "customer_cart_lines" ADD COLUMN "file_key" text;--> statement-breakpoint
ALTER TABLE "customer_cart_lines" ADD COLUMN "file_name" text;--> statement-breakpoint
ALTER TABLE "customer_cart_lines" ADD COLUMN "file_size_bytes" integer;