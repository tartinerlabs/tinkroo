-- Live updates: every committed change to what a user sees sends a NOTIFY on
-- the "changes" channel with that user's id. app/api/events passes it on to
-- their open screens, which fetch again. Postgres sends one notice per user per
-- transaction, however many rows it touched.

-- Order tables: everyone on the order (customer, Maker, candidate Makers), plus
-- any user named on the row itself, before and after the change.
CREATE OR REPLACE FUNCTION notify_order_change() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  changed jsonb := CASE WHEN TG_OP = 'DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;
  previous jsonb := CASE WHEN TG_OP = 'UPDATE' THEN to_jsonb(OLD) ELSE '{}'::jsonb END;
  v_order text := CASE WHEN TG_TABLE_NAME = 'orders' THEN changed->>'id' ELSE changed->>'order_id' END;
BEGIN
  PERFORM pg_notify('changes', u) FROM (
    SELECT o.customer_user_id AS u FROM orders o WHERE o.id = v_order
    UNION SELECT o.maker_user_id FROM orders o WHERE o.id = v_order
    UNION SELECT c.maker_user_id FROM order_candidates c WHERE c.order_id = v_order
    UNION SELECT changed->>'customer_user_id'
    UNION SELECT changed->>'maker_user_id'
    UNION SELECT previous->>'maker_user_id'
  ) AS users WHERE u IS NOT NULL;
  RETURN NULL;
END $$;
--> statement-breakpoint

-- A user's own tables: the user named on the row.
CREATE OR REPLACE FUNCTION notify_user_change() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  changed jsonb := CASE WHEN TG_OP = 'DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;
BEGIN
  PERFORM pg_notify('changes', COALESCE(changed->>'user_id', changed->>'maker_user_id'));
  RETURN NULL;
END $$;
--> statement-breakpoint

CREATE TRIGGER notify_change AFTER INSERT OR UPDATE OR DELETE ON orders FOR EACH ROW EXECUTE FUNCTION notify_order_change();
--> statement-breakpoint
CREATE TRIGGER notify_change AFTER INSERT OR UPDATE OR DELETE ON order_lines FOR EACH ROW EXECUTE FUNCTION notify_order_change();
--> statement-breakpoint
CREATE TRIGGER notify_change AFTER INSERT OR UPDATE OR DELETE ON order_candidates FOR EACH ROW EXECUTE FUNCTION notify_order_change();
--> statement-breakpoint
CREATE TRIGGER notify_change AFTER INSERT OR UPDATE OR DELETE ON order_releases FOR EACH ROW EXECUTE FUNCTION notify_order_change();
--> statement-breakpoint
CREATE TRIGGER notify_change AFTER INSERT OR UPDATE OR DELETE ON order_events FOR EACH ROW EXECUTE FUNCTION notify_order_change();
--> statement-breakpoint
CREATE TRIGGER notify_change AFTER INSERT OR UPDATE OR DELETE ON order_chats FOR EACH ROW EXECUTE FUNCTION notify_order_change();
--> statement-breakpoint
CREATE TRIGGER notify_change AFTER INSERT OR UPDATE OR DELETE ON order_chat_messages FOR EACH ROW EXECUTE FUNCTION notify_order_change();
--> statement-breakpoint
CREATE TRIGGER notify_change AFTER INSERT OR UPDATE OR DELETE ON order_payments FOR EACH ROW EXECUTE FUNCTION notify_order_change();
--> statement-breakpoint
CREATE TRIGGER notify_change AFTER INSERT OR UPDATE OR DELETE ON customer_profiles FOR EACH ROW EXECUTE FUNCTION notify_user_change();
--> statement-breakpoint
CREATE TRIGGER notify_change AFTER INSERT OR UPDATE OR DELETE ON customer_saved_models FOR EACH ROW EXECUTE FUNCTION notify_user_change();
--> statement-breakpoint
CREATE TRIGGER notify_change AFTER INSERT OR UPDATE OR DELETE ON customer_cart_lines FOR EACH ROW EXECUTE FUNCTION notify_user_change();
--> statement-breakpoint
CREATE TRIGGER notify_change AFTER INSERT OR UPDATE OR DELETE ON maker_profiles FOR EACH ROW EXECUTE FUNCTION notify_user_change();
--> statement-breakpoint
CREATE TRIGGER notify_change AFTER INSERT OR UPDATE OR DELETE ON maker_printers FOR EACH ROW EXECUTE FUNCTION notify_user_change();
--> statement-breakpoint
CREATE TRIGGER notify_change AFTER INSERT OR UPDATE OR DELETE ON maker_stock FOR EACH ROW EXECUTE FUNCTION notify_user_change();
