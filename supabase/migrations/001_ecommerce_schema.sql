-- ============================================================================
-- Ekagra Simplified Guest-Checkout eCommerce Schema for Supabase (PostgreSQL)
-- ============================================================================
-- Essential tables only (7 tables):
--   1. public.products              - Product catalog & current stock
--   2. public.inventory_logs        - Immutable stock movement ledger
--   3. public.orders                - Guest orders & customer delivery details
--   4. public.order_items           - Line items snapshot per order
--   5. public.payment_transactions  - Razorpay payment records (backend/admin only)
--   6. public.webhook_events        - Webhook deduplication log (backend/admin only)
--   7. public.refunds               - Refund records (backend/admin only)
--
-- Security model:
--   - Guest checkout, order creation, Razorpay verification, webhooks, and
--     atomic stock updates run strictly on the backend using service_role.
--   - No customer auth/profiles/addresses/coupons/reviews/shipping/GST tables.
--   - Non-recursive admin helper reads verified JWT app_metadata.role ONLY
--     (never user_metadata, never queries any table, no SECURITY DEFINER needed).
--   - Migration-safe / re-runnable: CREATE ... IF NOT EXISTS, DROP POLICY IF
--     EXISTS, DROP TRIGGER IF EXISTS, ON CONFLICT DO NOTHING, NO DROP TABLE.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ----------------------------------------------------------------------------
-- 1. SECURITY & UTILITY FUNCTIONS
-- ----------------------------------------------------------------------------

-- Non-recursive admin check reading ONLY server-controlled app_metadata.role.
-- Clients cannot modify app_metadata in Supabase Auth JWTs.
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT auth.uid() IS NOT NULL
     AND COALESCE(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'admin';
$$;

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_updated_at() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.handle_updated_at() TO service_role;

-- ----------------------------------------------------------------------------
-- 2. PRODUCTS TABLE
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.products (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  sku TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category_slug TEXT NOT NULL DEFAULT 'devotional-2027',
  category_name TEXT NOT NULL DEFAULT '2027 Devotional Calendar',
  short_description TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  price INTEGER NOT NULL CHECK (price >= 0),
  compare_at_price INTEGER NOT NULL DEFAULT 0 CHECK (compare_at_price >= 0),
  dimensions TEXT NOT NULL DEFAULT '',
  sizes TEXT[] NOT NULL DEFAULT '{}',
  paper_qualities TEXT[] NOT NULL DEFAULT '{}',
  page_count INTEGER NOT NULL DEFAULT 14 CHECK (page_count > 0),
  designs JSONB NOT NULL DEFAULT '[]'::jsonb,
  images TEXT[] NOT NULL DEFAULT '{}',
  artwork_variant TEXT,
  hsn_code TEXT NOT NULL DEFAULT '4910',
  gst_rate NUMERIC(5,2) NOT NULL DEFAULT 12.00 CHECK (gst_rate >= 0 AND gst_rate <= 28),
  stock INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
  low_stock_threshold INTEGER NOT NULL DEFAULT 20 CHECK (low_stock_threshold >= 0),
  status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('published', 'draft', 'archived')),
  delivery_days_min INTEGER NOT NULL DEFAULT 5 CHECK (delivery_days_min >= 0),
  delivery_days_max INTEGER NOT NULL DEFAULT 10 CHECK (delivery_days_max >= delivery_days_min),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Safe additive column for older databases
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS artwork_variant TEXT;

CREATE INDEX IF NOT EXISTS idx_products_status ON public.products(status);
CREATE INDEX IF NOT EXISTS idx_products_slug ON public.products(slug);

DROP TRIGGER IF EXISTS trg_products_updated_at ON public.products;
CREATE TRIGGER trg_products_updated_at
  BEFORE UPDATE ON public.products
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

-- ----------------------------------------------------------------------------
-- 3. INVENTORY LOGS TABLE
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.inventory_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id TEXT NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  sku TEXT NOT NULL DEFAULT '',
  product_name TEXT NOT NULL DEFAULT '',
  change_qty INTEGER NOT NULL CHECK (change_qty <> 0),
  previous_stock INTEGER NOT NULL CHECK (previous_stock >= 0),
  new_stock INTEGER NOT NULL CHECK (new_stock >= 0),
  reason TEXT NOT NULL CHECK (reason IN ('order_placed', 'order_cancelled', 'order_refunded', 'manual_adjustment', 'restock')),
  reference_id TEXT,
  note TEXT NOT NULL DEFAULT '',
  actor_email TEXT NOT NULL DEFAULT 'system',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_inventory_logs_product_id ON public.inventory_logs(product_id);
CREATE INDEX IF NOT EXISTS idx_inventory_logs_reference_id ON public.inventory_logs(reference_id);
CREATE INDEX IF NOT EXISTS idx_inventory_logs_created_at ON public.inventory_logs(created_at DESC);

-- ----------------------------------------------------------------------------
-- 4. ORDERS TABLE (GUEST CHECKOUT)
--    Nullable legacy compatibility columns retained so server/supabase.ts
--    upserts work unchanged without requiring removed auth/coupon/zone tables.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.orders (
  id TEXT PRIMARY KEY,
  order_number TEXT NOT NULL UNIQUE,
  user_id UUID,
  idempotency_key TEXT,
  customer_name TEXT NOT NULL,
  customer_email TEXT NOT NULL DEFAULT '',
  customer_phone TEXT NOT NULL,
  shipping_address JSONB NOT NULL,
  billing_address JSONB NOT NULL,
  customer_gstin TEXT,
  subtotal INTEGER NOT NULL CHECK (subtotal >= 0),
  discount INTEGER NOT NULL DEFAULT 0 CHECK (discount >= 0),
  coupon_code TEXT,
  shipping_zone_name TEXT,
  shipping_method_name TEXT,
  shipping_fee INTEGER NOT NULL DEFAULT 0 CHECK (shipping_fee >= 0),
  cod_fee INTEGER NOT NULL DEFAULT 0 CHECK (cod_fee >= 0),
  taxable_amount INTEGER NOT NULL DEFAULT 0 CHECK (taxable_amount >= 0),
  gst_type TEXT NOT NULL DEFAULT 'IGST' CHECK (gst_type IN ('CGST+SGST', 'IGST', 'EXEMPT')),
  gst_rate NUMERIC(5,2) NOT NULL DEFAULT 12.00 CHECK (gst_rate >= 0 AND gst_rate <= 28),
  cgst_amount INTEGER NOT NULL DEFAULT 0 CHECK (cgst_amount >= 0),
  sgst_amount INTEGER NOT NULL DEFAULT 0 CHECK (sgst_amount >= 0),
  igst_amount INTEGER NOT NULL DEFAULT 0 CHECK (igst_amount >= 0),
  gst_amount INTEGER NOT NULL DEFAULT 0 CHECK (gst_amount >= 0),
  total_amount INTEGER NOT NULL CHECK (total_amount >= 0),
  payment_method TEXT NOT NULL CHECK (payment_method IN ('Razorpay', 'Cash on Delivery')),
  payment_status TEXT NOT NULL CHECK (payment_status IN ('Pending', 'Paid', 'Pending COD', 'Failed', 'Partially Refunded', 'Refunded')),
  payment_reference TEXT NOT NULL DEFAULT '',
  gateway_order_id TEXT,
  gateway_payment_id TEXT,
  status TEXT NOT NULL DEFAULT 'Pending Payment' CHECK (status IN ('Pending Payment', 'Confirmed', 'Shipped', 'Delivered', 'Cancelled', 'Refunded')),
  tracking_number TEXT NOT NULL DEFAULT '',
  estimated_delivery TEXT NOT NULL DEFAULT '',
  refund_amount INTEGER NOT NULL DEFAULT 0 CHECK (refund_amount >= 0),
  refund_status TEXT NOT NULL DEFAULT 'None' CHECK (refund_status IN ('None', 'Partial', 'Full')),
  stock_deducted BOOLEAN NOT NULL DEFAULT FALSE,
  coupon_counted BOOLEAN NOT NULL DEFAULT FALSE,
  timeline JSONB NOT NULL DEFAULT '[]'::jsonb,
  email_confirmation_sent BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Safe additive column for older databases
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS idempotency_key TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_idempotency_key
  ON public.orders(idempotency_key)
  WHERE idempotency_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_orders_status ON public.orders(status);
CREATE INDEX IF NOT EXISTS idx_orders_payment_status ON public.orders(payment_status);
CREATE INDEX IF NOT EXISTS idx_orders_gateway_order_id ON public.orders(gateway_order_id);
CREATE INDEX IF NOT EXISTS idx_orders_gateway_payment_id ON public.orders(gateway_payment_id);
CREATE INDEX IF NOT EXISTS idx_orders_customer_phone ON public.orders(customer_phone);
CREATE INDEX IF NOT EXISTS idx_orders_created_at ON public.orders(created_at DESC);

DROP TRIGGER IF EXISTS trg_orders_updated_at ON public.orders;
CREATE TRIGGER trg_orders_updated_at
  BEFORE UPDATE ON public.orders
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

-- ----------------------------------------------------------------------------
-- 5. ORDER ITEMS TABLE
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.order_items (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  slug TEXT NOT NULL,
  name TEXT NOT NULL,
  image TEXT,
  unit_price INTEGER NOT NULL CHECK (unit_price >= 0),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  selected_size TEXT NOT NULL DEFAULT '',
  selected_paper TEXT NOT NULL DEFAULT '',
  selected_design TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON public.order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_order_items_product_id ON public.order_items(product_id);

-- ----------------------------------------------------------------------------
-- 6. PAYMENT TRANSACTIONS TABLE (BACKEND / ADMIN ONLY)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.payment_transactions (
  id TEXT PRIMARY KEY,
  order_id TEXT REFERENCES public.orders(id) ON DELETE SET NULL,
  order_number TEXT,
  gateway_order_id TEXT NOT NULL,
  gateway_payment_id TEXT UNIQUE,
  gateway_signature TEXT,
  amount INTEGER NOT NULL CHECK (amount >= 0),
  currency TEXT NOT NULL DEFAULT 'INR',
  status TEXT NOT NULL CHECK (status IN ('created', 'authorized', 'captured', 'failed', 'refunded', 'partially_refunded')),
  method TEXT NOT NULL DEFAULT 'Razorpay',
  refund_id TEXT,
  refund_amount INTEGER NOT NULL DEFAULT 0 CHECK (refund_amount >= 0),
  error_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payment_tx_order_id ON public.payment_transactions(order_id);
CREATE INDEX IF NOT EXISTS idx_payment_tx_gateway_order_id ON public.payment_transactions(gateway_order_id);
CREATE INDEX IF NOT EXISTS idx_payment_tx_status ON public.payment_transactions(status);
CREATE INDEX IF NOT EXISTS idx_payment_tx_created_at ON public.payment_transactions(created_at DESC);

DROP TRIGGER IF EXISTS trg_payment_transactions_updated_at ON public.payment_transactions;
CREATE TRIGGER trg_payment_transactions_updated_at
  BEFORE UPDATE ON public.payment_transactions
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

-- ----------------------------------------------------------------------------
-- 7. WEBHOOK EVENTS TABLE (IDEMPOTENCY LOG, BACKEND / ADMIN ONLY)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.webhook_events (
  event_id TEXT PRIMARY KEY,
  provider TEXT NOT NULL DEFAULT 'razorpay',
  event_type TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_webhook_events_processed_at ON public.webhook_events(processed_at DESC);

-- ----------------------------------------------------------------------------
-- 8. REFUNDS TABLE (BACKEND / ADMIN ONLY)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.refunds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id TEXT NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  payment_transaction_id TEXT REFERENCES public.payment_transactions(id) ON DELETE SET NULL,
  gateway_refund_id TEXT NOT NULL UNIQUE,
  gateway_payment_id TEXT NOT NULL,
  amount INTEGER NOT NULL CHECK (amount > 0),
  currency TEXT NOT NULL DEFAULT 'INR',
  status TEXT NOT NULL CHECK (status IN ('pending', 'processed', 'failed')),
  reason TEXT NOT NULL DEFAULT '',
  initiated_by_email TEXT NOT NULL DEFAULT 'admin',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_refunds_order_id ON public.refunds(order_id);
CREATE INDEX IF NOT EXISTS idx_refunds_payment_tx_id ON public.refunds(payment_transaction_id);

-- ----------------------------------------------------------------------------
-- 9. ATOMIC STOCK RPC (BACKEND SERVICE ROLE ONLY)
--    Prevents overselling via row-level FOR UPDATE lock + immutable audit log.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.adjust_product_stock(
  p_product_id TEXT,
  p_delta INTEGER,
  p_reason TEXT,
  p_reference_id TEXT DEFAULT NULL,
  p_note TEXT DEFAULT '',
  p_actor_email TEXT DEFAULT 'system'
)
RETURNS TABLE (
  product_id TEXT,
  previous_stock INTEGER,
  new_stock INTEGER
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_prev INTEGER;
  v_next INTEGER;
  v_sku TEXT;
  v_name TEXT;
BEGIN
  -- Explicit defense-in-depth role check inside SECURITY DEFINER function
  IF current_user NOT IN ('postgres', 'supabase_admin', 'service_role')
     AND COALESCE(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'Unauthorized: adjust_product_stock is restricted to backend service_role';
  END IF;

  IF p_product_id IS NULL OR LENGTH(TRIM(p_product_id)) = 0 THEN
    RAISE EXCEPTION 'Product ID is required';
  END IF;

  IF p_delta IS NULL OR p_delta = 0 THEN
    RAISE EXCEPTION 'Stock adjustment delta must be a non-zero integer';
  END IF;

  IF p_reason NOT IN ('order_placed', 'order_cancelled', 'order_refunded', 'manual_adjustment', 'restock') THEN
    RAISE EXCEPTION 'Invalid inventory adjustment reason: %', p_reason;
  END IF;

  SELECT p.stock, p.sku, p.name
  INTO v_prev, v_sku, v_name
  FROM public.products p
  WHERE p.id = p_product_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Product not found: %', p_product_id;
  END IF;

  v_next := v_prev + p_delta;
  IF v_next < 0 THEN
    RAISE EXCEPTION 'Insufficient stock for product % (available %, requested delta %)', p_product_id, v_prev, p_delta;
  END IF;

  UPDATE public.products
  SET stock = v_next, updated_at = NOW()
  WHERE id = p_product_id;

  INSERT INTO public.inventory_logs (
    product_id, sku, product_name, change_qty, previous_stock, new_stock,
    reason, reference_id, note, actor_email
  )
  VALUES (
    p_product_id, v_sku, v_name, p_delta, v_prev, v_next,
    p_reason, p_reference_id, COALESCE(p_note, ''),
    COALESCE(NULLIF(TRIM(p_actor_email), ''), 'system')
  );

  RETURN QUERY SELECT p_product_id, v_prev, v_next;
END;
$$;

REVOKE ALL ON FUNCTION public.adjust_product_stock(TEXT, INTEGER, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.adjust_product_stock(TEXT, INTEGER, TEXT, TEXT, TEXT, TEXT) TO service_role;

-- ----------------------------------------------------------------------------
-- 10. LEAST-PRIVILEGE GRANTS & ROW LEVEL SECURITY (RLS)
-- ----------------------------------------------------------------------------

-- Reset direct table privileges before granting minimum required access
REVOKE ALL ON TABLE public.products FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.inventory_logs FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.orders FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.order_items FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.payment_transactions FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.webhook_events FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.refunds FROM PUBLIC, anon, authenticated;

-- Public storefront can only read published products; backend uses service_role
GRANT SELECT ON TABLE public.products TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.products TO service_role;

-- Private tables: zero anon privileges; backend service_role has full access
GRANT SELECT ON TABLE public.inventory_logs TO authenticated;
GRANT ALL ON TABLE public.inventory_logs TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.orders TO authenticated;
GRANT ALL ON TABLE public.orders TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.order_items TO authenticated;
GRANT ALL ON TABLE public.order_items TO service_role;

GRANT SELECT ON TABLE public.payment_transactions TO authenticated;
GRANT ALL ON TABLE public.payment_transactions TO service_role;

GRANT SELECT ON TABLE public.webhook_events TO authenticated;
GRANT ALL ON TABLE public.webhook_events TO service_role;

GRANT SELECT ON TABLE public.refunds TO authenticated;
GRANT ALL ON TABLE public.refunds TO service_role;

-- Enable RLS on every table
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.refunds ENABLE ROW LEVEL SECURITY;

-- Drop legacy & current policies cleanly (safe on re-run / upgrade)
DROP POLICY IF EXISTS "products_public_read" ON public.products;
DROP POLICY IF EXISTS "products_admin_read" ON public.products;
DROP POLICY IF EXISTS "products_admin_insert" ON public.products;
DROP POLICY IF EXISTS "products_admin_update" ON public.products;
DROP POLICY IF EXISTS "products_admin_delete" ON public.products;
DROP POLICY IF EXISTS "products_service_role_all" ON public.products;

DROP POLICY IF EXISTS "inventory_logs_admin_all" ON public.inventory_logs;
DROP POLICY IF EXISTS "inventory_logs_admin_select" ON public.inventory_logs;
DROP POLICY IF EXISTS "inventory_logs_service_role_all" ON public.inventory_logs;

DROP POLICY IF EXISTS "orders_select_own_or_admin" ON public.orders;
DROP POLICY IF EXISTS "orders_admin_select" ON public.orders;
DROP POLICY IF EXISTS "orders_admin_insert" ON public.orders;
DROP POLICY IF EXISTS "orders_admin_update" ON public.orders;
DROP POLICY IF EXISTS "orders_admin_delete" ON public.orders;
DROP POLICY IF EXISTS "orders_service_role_all" ON public.orders;

DROP POLICY IF EXISTS "order_items_select_own_or_admin" ON public.order_items;
DROP POLICY IF EXISTS "order_items_admin_select" ON public.order_items;
DROP POLICY IF EXISTS "order_items_admin_insert" ON public.order_items;
DROP POLICY IF EXISTS "order_items_admin_update" ON public.order_items;
DROP POLICY IF EXISTS "order_items_admin_delete" ON public.order_items;
DROP POLICY IF EXISTS "order_items_service_role_all" ON public.order_items;

DROP POLICY IF EXISTS "payment_tx_admin_select" ON public.payment_transactions;
DROP POLICY IF EXISTS "payment_tx_admin_insert" ON public.payment_transactions;
DROP POLICY IF EXISTS "payment_tx_admin_update" ON public.payment_transactions;
DROP POLICY IF EXISTS "payment_tx_admin_delete" ON public.payment_transactions;
DROP POLICY IF EXISTS "payment_tx_service_role_all" ON public.payment_transactions;

DROP POLICY IF EXISTS "webhook_events_admin_all" ON public.webhook_events;
DROP POLICY IF EXISTS "webhook_events_admin_select" ON public.webhook_events;
DROP POLICY IF EXISTS "webhook_events_service_role_all" ON public.webhook_events;

DROP POLICY IF EXISTS "refunds_admin_select" ON public.refunds;
DROP POLICY IF EXISTS "refunds_admin_insert" ON public.refunds;
DROP POLICY IF EXISTS "refunds_admin_update" ON public.refunds;
DROP POLICY IF EXISTS "refunds_admin_delete" ON public.refunds;
DROP POLICY IF EXISTS "refunds_service_role_all" ON public.refunds;

-- PRODUCTS policies
CREATE POLICY "products_public_read" ON public.products
  FOR SELECT TO anon, authenticated
  USING (status = 'published');

CREATE POLICY "products_admin_read" ON public.products
  FOR SELECT TO authenticated
  USING (public.is_admin());

CREATE POLICY "products_admin_insert" ON public.products
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin());

CREATE POLICY "products_admin_update" ON public.products
  FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY "products_admin_delete" ON public.products
  FOR DELETE TO authenticated
  USING (public.is_admin());

CREATE POLICY "products_service_role_all" ON public.products
  FOR ALL TO service_role
  USING (TRUE)
  WITH CHECK (TRUE);

-- INVENTORY LOGS policies (admin read-only; writes strictly via backend RPC)
CREATE POLICY "inventory_logs_admin_select" ON public.inventory_logs
  FOR SELECT TO authenticated
  USING (public.is_admin());

CREATE POLICY "inventory_logs_service_role_all" ON public.inventory_logs
  FOR ALL TO service_role
  USING (TRUE)
  WITH CHECK (TRUE);

-- ORDERS policies (no anon/customer access; backend service_role & verified admins only)
CREATE POLICY "orders_admin_select" ON public.orders
  FOR SELECT TO authenticated
  USING (public.is_admin());

CREATE POLICY "orders_admin_insert" ON public.orders
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin());

CREATE POLICY "orders_admin_update" ON public.orders
  FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY "orders_admin_delete" ON public.orders
  FOR DELETE TO authenticated
  USING (public.is_admin());

CREATE POLICY "orders_service_role_all" ON public.orders
  FOR ALL TO service_role
  USING (TRUE)
  WITH CHECK (TRUE);

-- ORDER ITEMS policies (no anon/customer access; backend service_role & verified admins only)
CREATE POLICY "order_items_admin_select" ON public.order_items
  FOR SELECT TO authenticated
  USING (public.is_admin());

CREATE POLICY "order_items_admin_insert" ON public.order_items
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin());

CREATE POLICY "order_items_admin_update" ON public.order_items
  FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY "order_items_admin_delete" ON public.order_items
  FOR DELETE TO authenticated
  USING (public.is_admin());

CREATE POLICY "order_items_service_role_all" ON public.order_items
  FOR ALL TO service_role
  USING (TRUE)
  WITH CHECK (TRUE);

-- PAYMENT TRANSACTIONS policies (admin read-only; writes strictly via backend service_role)
CREATE POLICY "payment_tx_admin_select" ON public.payment_transactions
  FOR SELECT TO authenticated
  USING (public.is_admin());

CREATE POLICY "payment_tx_service_role_all" ON public.payment_transactions
  FOR ALL TO service_role
  USING (TRUE)
  WITH CHECK (TRUE);

-- WEBHOOK EVENTS policies (admin read-only; writes strictly via backend service_role)
CREATE POLICY "webhook_events_admin_select" ON public.webhook_events
  FOR SELECT TO authenticated
  USING (public.is_admin());

CREATE POLICY "webhook_events_service_role_all" ON public.webhook_events
  FOR ALL TO service_role
  USING (TRUE)
  WITH CHECK (TRUE);

-- REFUNDS policies (admin read-only; writes strictly via backend service_role)
CREATE POLICY "refunds_admin_select" ON public.refunds
  FOR SELECT TO authenticated
  USING (public.is_admin());

CREATE POLICY "refunds_service_role_all" ON public.refunds
  FOR ALL TO service_role
  USING (TRUE)
  WITH CHECK (TRUE);

-- ----------------------------------------------------------------------------
-- 11. IDEMPOTENT EKAGRA PRODUCT SEED DATA (MATCHES server/seed.ts)
-- ----------------------------------------------------------------------------
INSERT INTO public.products (
  id, slug, sku, name, category_slug, category_name, short_description, description,
  price, compare_at_price, dimensions, sizes, paper_qualities, page_count, designs,
  images, artwork_variant, hsn_code, gst_rate, stock, low_stock_threshold,
  status, delivery_days_min, delivery_days_max, created_at
)
VALUES
  (
    'jan-2027',
    'january-2027-radha-naam-edition',
    'EKG-2027-002',
    'जनवरी 2027 · Radha Naam Wall Calendar Edition',
    'devotional-2027',
    '2027 Devotional Calendar',
    'नाम ही जीवन है, नाम ही आधार है · Vikram Samvat 2083 devotional plate.',
    'Full 14-page 2027 Calendar edition highlighting the January 2027 Radha Naam plate on heavy glossy paper stock (48 × 73 cm) packed flat in protective rigid mailers.',
    199,
    299,
    'Width 48 cm · Length 73 cm',
    ARRAY['48 × 73 cm Wall Edition'],
    ARRAY['Heavy Glossy Paper (14 Pages Front & Back)'],
    14,
    '[{"name":"Radha Naam Classic","hex":"#9A3412"}]'::jsonb,
    ARRAY[
      '/assets/aistudio/1_b5246635.jpg',
      '/assets/aistudio/3_d4de1b04.jpg',
      '/assets/aistudio/5_38eb2ff3.jpg',
      '/assets/aistudio/7_9fc0e2d7.jpg',
      '/assets/aistudio/9_1f23a0ef.jpg',
      '/assets/aistudio/11_2fecae5b.jpg',
      '/assets/aistudio/14_a3914a2c.jpg',
      '/assets/aistudio/10_49d608e9.jpg',
      '/assets/aistudio/8_7661a297.jpg',
      '/assets/aistudio/6_04012f58.jpg',
      '/assets/aistudio/4_71290f09.jpg',
      '/assets/aistudio/2_037da0c2.jpg',
      '/assets/aistudio/12_f5d4f65a.jpg',
      '/assets/aistudio/13_3217500e.jpg'
    ],
    'festival-heritage',
    '4910',
    12.00,
    180,
    20,
    'published',
    5,
    10,
    TIMESTAMPTZ '2026-12-02T10:00:00Z'
  ),
  (
    'desk-2027',
    'radha-naam-spiral-desk-calendar-2027',
    'EKG-2027-DSK',
    'जनवरी 2027 · Radha Naam Spiral Desk Calendar',
    'devotional-2027',
    '2027 Devotional Calendar',
    'नाम ही जीवन है, नाम ही आधार है — Twin-loop spiral desk tent calendar with rigid white stand.',
    'Compact landscape spiral-bound 2027 Radha Naam desk calendar crafted in Gwalior for office desks, study tables, and home mandirs. Features crisp Devanagari Vikram Samvat 2083 Panchang dates, white twin-loop Wire-O spiral binding, and a rigid foldable white A-frame tabletop stand.',
    249,
    349,
    'Width 24 cm · Height 16 cm',
    ARRAY['Desk Tent (24 × 16 cm)'],
    ARRAY['300 GSM Heavy Glossy + Rigid Stand', '350 GSM Archival Matte + Rigid Stand'],
    14,
    '[{"name":"Saffron White Tent","hex":"#C2410C"}]'::jsonb,
    ARRAY[
      '/assets/aistudio/Products_ekagra_p1_0559c041.jpg',
      '/assets/aistudio/Products_ekagra_p2_38c2e806.jpg',
      '/assets/aistudio/Products_ekagra_p3_04e430b8.jpg',
      '/assets/aistudio/Products_ekagra_p4_439fa0e8.jpg',
      '/assets/aistudio/Products_ekagra_p5_9a341e1f.jpg'
    ],
    'desk-minimal',
    '4910',
    12.00,
    200,
    20,
    'published',
    5,
    10,
    TIMESTAMPTZ '2026-12-25T02:00:00Z'
  )
ON CONFLICT (id) DO NOTHING;
