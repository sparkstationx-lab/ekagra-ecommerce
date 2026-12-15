-- ============================================================================
-- Migration 002: Missing eCommerce Tables, RLS Policies, Triggers & Atomic RPCs
-- STRICT: Does NOT duplicate or rename any table from 001_ecommerce_schema.sql.
-- Existing tables preserved as-is:
--   profiles, addresses, categories, products, inventory_logs, coupons,
--   shipping_zones, shipping_methods, gst_settings, cart_items, orders,
--   order_items, order_notes, payment_transactions, webhook_events,
--   reviews, contact_messages, newsletter_subscribers
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. PRODUCT VARIANTS (Size / Paper / Design SKU & Stock Overrides)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.product_variants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id TEXT NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  sku TEXT NOT NULL UNIQUE,
  size_label TEXT NOT NULL DEFAULT '',
  paper_quality TEXT NOT NULL DEFAULT '',
  design_name TEXT NOT NULL DEFAULT '',
  price_override INTEGER CHECK (price_override IS NULL OR price_override >= 0),
  compare_at_price_override INTEGER CHECK (compare_at_price_override IS NULL OR compare_at_price_override >= 0),
  stock INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
  image_url TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (product_id, size_label, paper_quality, design_name)
);

CREATE INDEX IF NOT EXISTS idx_product_variants_product_id ON public.product_variants(product_id);
CREATE INDEX IF NOT EXISTS idx_product_variants_sku ON public.product_variants(sku);

-- ----------------------------------------------------------------------------
-- 2. COUPON REDEMPTIONS (Per-User & Per-Order Coupon Usage Tracking)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.coupon_redemptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  coupon_id TEXT NOT NULL REFERENCES public.coupons(id) ON DELETE CASCADE,
  order_id TEXT NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  customer_email TEXT NOT NULL,
  discount_amount INTEGER NOT NULL CHECK (discount_amount >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (coupon_id, order_id)
);

CREATE INDEX IF NOT EXISTS idx_coupon_redemptions_coupon_id ON public.coupon_redemptions(coupon_id);
CREATE INDEX IF NOT EXISTS idx_coupon_redemptions_user_id ON public.coupon_redemptions(user_id);
CREATE INDEX IF NOT EXISTS idx_coupon_redemptions_email ON public.coupon_redemptions(LOWER(customer_email));

-- ----------------------------------------------------------------------------
-- 3. REFUNDS LEDGER (Supports Multiple Partial or Full Razorpay Refunds)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.refunds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id TEXT NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  payment_transaction_id UUID REFERENCES public.payment_transactions(id) ON DELETE SET NULL,
  razorpay_refund_id TEXT NOT NULL UNIQUE,
  razorpay_payment_id TEXT NOT NULL,
  amount INTEGER NOT NULL CHECK (amount > 0),
  currency TEXT NOT NULL DEFAULT 'INR',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processed', 'failed')),
  reason TEXT NOT NULL DEFAULT '',
  initiated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  initiated_by_email TEXT NOT NULL DEFAULT 'system',
  raw_payload JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_refunds_order_id ON public.refunds(order_id);
CREATE INDEX IF NOT EXISTS idx_refunds_rzp_payment_id ON public.refunds(razorpay_payment_id);

-- ----------------------------------------------------------------------------
-- 4. ORDER STATUS HISTORY (Immutable Fulfillment & Payment Transition Audit)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.order_status_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id TEXT NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  previous_status TEXT,
  new_status TEXT NOT NULL,
  tracking_number TEXT,
  note TEXT NOT NULL DEFAULT '',
  changed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  changed_by_email TEXT NOT NULL DEFAULT 'system',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_order_status_history_order_id ON public.order_status_history(order_id);

-- ----------------------------------------------------------------------------
-- 5. ADMIN AUDIT LOGS (Privileged Store Mutations Audit Trail)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.admin_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_email TEXT NOT NULL,
  actor_role TEXT NOT NULL DEFAULT 'admin',
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  changes JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_entity ON public.admin_audit_logs(entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_created_at ON public.admin_audit_logs(created_at DESC);

-- ----------------------------------------------------------------------------
-- 6. MISSING UPDATED_AT TRIGGERS (Uses handle_updated_at from 001)
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'profiles',
    'addresses',
    'categories',
    'products',
    'product_variants',
    'coupons',
    'shipping_zones',
    'shipping_methods',
    'gst_settings',
    'orders',
    'payment_transactions',
    'refunds'
  ]
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON public.%I', tbl, tbl);
    EXECUTE format(
      'CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at()',
      tbl,
      tbl
    );
  END LOOP;
END
$$;

-- ----------------------------------------------------------------------------
-- 7. ROW LEVEL SECURITY (RLS) FOR NEW TABLES + MISSING STORAGE UPDATE POLICY
-- ----------------------------------------------------------------------------
ALTER TABLE public.product_variants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coupon_redemptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.refunds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_status_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_audit_logs ENABLE ROW LEVEL SECURITY;

-- Product Variants: public reads active variants of published products; admins manage all
DROP POLICY IF EXISTS "product_variants_public_read" ON public.product_variants;
CREATE POLICY "product_variants_public_read" ON public.product_variants
  FOR SELECT USING (
    public.is_admin() OR (
      is_active = TRUE AND EXISTS (
        SELECT 1 FROM public.products p WHERE p.id = product_id AND p.status = 'published'
      )
    )
  );

DROP POLICY IF EXISTS "product_variants_admin_write" ON public.product_variants;
CREATE POLICY "product_variants_admin_write" ON public.product_variants
  FOR ALL USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- Coupon Redemptions: customers read own redemptions; admins read/manage all
DROP POLICY IF EXISTS "coupon_redemptions_select_own_or_admin" ON public.coupon_redemptions;
CREATE POLICY "coupon_redemptions_select_own_or_admin" ON public.coupon_redemptions
  FOR SELECT USING (auth.uid() = user_id OR public.is_admin());

DROP POLICY IF EXISTS "coupon_redemptions_admin_all" ON public.coupon_redemptions;
CREATE POLICY "coupon_redemptions_admin_all" ON public.coupon_redemptions
  FOR ALL USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- Refunds: customers read refunds for their own orders; admins manage all
DROP POLICY IF EXISTS "refunds_select_own_or_admin" ON public.refunds;
CREATE POLICY "refunds_select_own_or_admin" ON public.refunds
  FOR SELECT USING (
    public.is_admin() OR EXISTS (
      SELECT 1 FROM public.orders o WHERE o.id = order_id AND o.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "refunds_admin_all" ON public.refunds;
CREATE POLICY "refunds_admin_all" ON public.refunds
  FOR ALL USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- Order Status History: customers read history for their own orders; admins manage all
DROP POLICY IF EXISTS "order_status_history_select_own_or_admin" ON public.order_status_history;
CREATE POLICY "order_status_history_select_own_or_admin" ON public.order_status_history
  FOR SELECT USING (
    public.is_admin() OR EXISTS (
      SELECT 1 FROM public.orders o WHERE o.id = order_id AND o.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "order_status_history_admin_all" ON public.order_status_history;
CREATE POLICY "order_status_history_admin_all" ON public.order_status_history
  FOR ALL USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- Admin Audit Logs: strictly admin-only read/insert (no public access)
DROP POLICY IF EXISTS "admin_audit_logs_admin_select" ON public.admin_audit_logs;
CREATE POLICY "admin_audit_logs_admin_select" ON public.admin_audit_logs
  FOR SELECT USING (public.is_admin());

DROP POLICY IF EXISTS "admin_audit_logs_admin_insert" ON public.admin_audit_logs;
CREATE POLICY "admin_audit_logs_admin_insert" ON public.admin_audit_logs
  FOR INSERT WITH CHECK (public.is_admin());

-- Missing Supabase Storage UPDATE policy for admin image overwrite/upsert
DROP POLICY IF EXISTS "product_images_admin_update" ON storage.objects;
CREATE POLICY "product_images_admin_update" ON storage.objects
  FOR UPDATE USING (bucket_id = 'product-images' AND public.is_admin())
  WITH CHECK (bucket_id = 'product-images' AND public.is_admin());

-- ----------------------------------------------------------------------------
-- 8. ATOMIC DATABASE RPC FUNCTIONS (STOCK & COUPON CONSISTENCY)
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
SET search_path = public
AS $$
DECLARE
  v_prev INTEGER;
  v_next INTEGER;
  v_sku TEXT;
  v_name TEXT;
BEGIN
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
    RAISE EXCEPTION 'Insufficient stock for % (available: %, requested: %)', v_name, v_prev, ABS(p_delta);
  END IF;

  UPDATE public.products
  SET stock = v_next, updated_at = NOW()
  WHERE id = p_product_id;

  INSERT INTO public.inventory_logs (
    product_id,
    sku,
    product_name,
    change_qty,
    previous_stock,
    new_stock,
    reason,
    reference_id,
    note,
    actor_email
  ) VALUES (
    p_product_id,
    v_sku,
    v_name,
    p_delta,
    v_prev,
    v_next,
    p_reason,
    p_reference_id,
    COALESCE(p_note, ''),
    COALESCE(NULLIF(p_actor_email, ''), 'system')
  );

  RETURN QUERY SELECT p_product_id, v_prev, v_next;
END;
$$;

CREATE OR REPLACE FUNCTION public.increment_coupon_usage(
  p_coupon_id TEXT,
  p_order_id TEXT,
  p_user_id UUID DEFAULT NULL,
  p_customer_email TEXT DEFAULT '',
  p_discount_amount INTEGER DEFAULT 0
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_limit INTEGER;
  v_count INTEGER;
  v_active BOOLEAN;
  v_expires DATE;
BEGIN
  SELECT usage_limit, usage_count, active, expires_at
  INTO v_limit, v_count, v_active, v_expires
  FROM public.coupons
  WHERE id = p_coupon_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Coupon not found: %', p_coupon_id;
  END IF;

  IF NOT v_active THEN
    RAISE EXCEPTION 'Coupon is no longer active.';
  END IF;

  IF v_expires IS NOT NULL AND v_expires < CURRENT_DATE THEN
    RAISE EXCEPTION 'Coupon has expired.';
  END IF;

  IF v_limit IS NOT NULL AND v_count >= v_limit THEN
    RAISE EXCEPTION 'Coupon usage limit reached.';
  END IF;

  INSERT INTO public.coupon_redemptions (
    coupon_id,
    order_id,
    user_id,
    customer_email,
    discount_amount
  ) VALUES (
    p_coupon_id,
    p_order_id,
    p_user_id,
    LOWER(COALESCE(p_customer_email, '')),
    GREATEST(0, COALESCE(p_discount_amount, 0))
  )
  ON CONFLICT (coupon_id, order_id) DO NOTHING;

  IF FOUND THEN
    UPDATE public.coupons
    SET usage_count = usage_count + 1, updated_at = NOW()
    WHERE id = p_coupon_id
    RETURNING usage_count INTO v_count;
  END IF;

  RETURN v_count;
END;
$$;

-- Restrict RPC execution to service_role and authenticated admins only
REVOKE ALL ON FUNCTION public.adjust_product_stock(TEXT, INTEGER, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.increment_coupon_usage(TEXT, TEXT, UUID, TEXT, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.adjust_product_stock(TEXT, INTEGER, TEXT, TEXT, TEXT, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.increment_coupon_usage(TEXT, TEXT, UUID, TEXT, INTEGER) TO service_role;
