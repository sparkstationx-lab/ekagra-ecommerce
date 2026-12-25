-- ============================================================================
-- Ekagra Complete eCommerce PostgreSQL Schema for Supabase
-- Unified schema: Profiles & RBAC, Addresses, Categories, Products,
-- Product Variants, Inventory Logs, Coupons & Redemptions, Shipping Zones &
-- Methods, GST Settings, Cart Items, Orders, Order Items, Order Notes,
-- Payment Transactions, Webhook Events, Refunds, Reviews, Contact Messages,
-- Newsletter Subscribers, Admin Audit Logs, Storage Policies, Triggers,
-- Atomic RPCs & Idempotent Store Seed Data.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ----------------------------------------------------------------------------
-- 1. PROFILES, ROLE-BASED ACCESS CONTROL (RBAC) & SECURITY HELPERS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT 'customer' CHECK (role IN ('customer', 'manager', 'admin')),
  wishlist TEXT[] NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_profiles_role ON public.profiles(role);

-- Non-recursive RBAC helper: evaluates caller role via SECURITY DEFINER
-- without triggering RLS recursion on public.profiles.
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid()
      AND role IN ('admin', 'manager')
  );
$$;

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_admin() TO anon, authenticated, service_role;

-- Non-recursive helper for RLS WITH CHECK on public.profiles so users cannot
-- escalate their own role without querying public.profiles directly in policy SQL.
CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS TEXT
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT CASE
    WHEN auth.uid() IS NULL THEN 'anon'
    ELSE COALESCE((SELECT p.role FROM public.profiles p WHERE p.id = auth.uid()), 'customer')
  END;
$$;

REVOKE ALL ON FUNCTION public.current_user_role() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.current_user_role() TO authenticated, service_role;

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

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, phone, role)
  VALUES (
    NEW.id,
    LOWER(TRIM(NEW.email)),
    COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name', ''),
    COALESCE(NEW.raw_user_meta_data->>'phone', ''),
    'customer'
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.handle_new_user() TO service_role;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'supabase_auth_admin') THEN
    GRANT EXECUTE ON FUNCTION public.handle_new_user() TO supabase_auth_admin;
  END IF;
END
$$;

-- Trigger-level safeguard preventing non-admin callers from altering id or role
CREATE OR REPLACE FUNCTION public.protect_profile_role_and_id()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF current_user NOT IN ('postgres', 'supabase_admin', 'service_role')
     AND COALESCE(auth.role(), '') <> 'service_role'
     AND NOT public.is_admin() THEN
    IF NEW.id IS DISTINCT FROM OLD.id THEN
      RAISE EXCEPTION 'Profile ID cannot be modified';
    END IF;
    IF NEW.role IS DISTINCT FROM OLD.role THEN
      RAISE EXCEPTION 'Insufficient privileges to modify profile role';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.protect_profile_role_and_id() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.protect_profile_role_and_id() TO service_role;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

DROP TRIGGER IF EXISTS trg_profiles_protect_role ON public.profiles;
CREATE TRIGGER trg_profiles_protect_role
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.protect_profile_role_and_id();

-- ----------------------------------------------------------------------------
-- 2. CUSTOMER ADDRESSES (BILLING & SHIPPING)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.addresses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  label TEXT NOT NULL DEFAULT 'Home',
  address_type TEXT NOT NULL DEFAULT 'shipping' CHECK (address_type IN ('shipping', 'billing', 'both')),
  full_name TEXT NOT NULL CHECK (LENGTH(TRIM(full_name)) >= 2),
  phone TEXT NOT NULL,
  line1 TEXT NOT NULL CHECK (LENGTH(TRIM(line1)) >= 4),
  line2 TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL CHECK (LENGTH(TRIM(city)) >= 2),
  state TEXT NOT NULL,
  pin_code TEXT NOT NULL CHECK (pin_code ~ '^[1-9][0-9]{5}$'),
  gstin TEXT,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_addresses_user_id ON public.addresses(user_id);
CREATE INDEX IF NOT EXISTS idx_addresses_user_default ON public.addresses(user_id, is_default);

-- ----------------------------------------------------------------------------
-- 3. CATEGORIES, PRODUCTS & VARIANTS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.categories (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  tagline TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  image_url TEXT,
  artwork_variant TEXT,
  display_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_categories_display_order ON public.categories(display_order ASC);

CREATE TABLE IF NOT EXISTS public.products (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  sku TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category_slug TEXT NOT NULL REFERENCES public.categories(slug) ON UPDATE CASCADE,
  category_name TEXT NOT NULL,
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
  rating NUMERIC(3,2) NOT NULL DEFAULT 5.00 CHECK (rating >= 0 AND rating <= 5),
  review_count INTEGER NOT NULL DEFAULT 0 CHECK (review_count >= 0),
  stock INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
  low_stock_threshold INTEGER NOT NULL DEFAULT 15 CHECK (low_stock_threshold >= 0),
  status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('published', 'draft', 'archived')),
  is_featured BOOLEAN NOT NULL DEFAULT FALSE,
  is_best_seller BOOLEAN NOT NULL DEFAULT FALSE,
  is_new_arrival BOOLEAN NOT NULL DEFAULT FALSE,
  is_seasonal_offer BOOLEAN NOT NULL DEFAULT FALSE,
  delivery_days_min INTEGER NOT NULL DEFAULT 5 CHECK (delivery_days_min > 0),
  delivery_days_max INTEGER NOT NULL DEFAULT 10 CHECK (delivery_days_max >= delivery_days_min),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_products_category_slug ON public.products(category_slug);
CREATE INDEX IF NOT EXISTS idx_products_sku ON public.products(sku);
CREATE INDEX IF NOT EXISTS idx_products_status ON public.products(status);
CREATE INDEX IF NOT EXISTS idx_products_status_created_at ON public.products(status, created_at DESC);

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

-- ----------------------------------------------------------------------------
-- 4. INVENTORY AUDIT LOGS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.inventory_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id TEXT NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  sku TEXT NOT NULL,
  product_name TEXT NOT NULL,
  change_qty INTEGER NOT NULL,
  previous_stock INTEGER NOT NULL CHECK (previous_stock >= 0),
  new_stock INTEGER NOT NULL CHECK (new_stock >= 0),
  reason TEXT NOT NULL CHECK (reason IN ('order_placed', 'order_cancelled', 'order_refunded', 'manual_adjustment', 'restock')),
  reference_id TEXT,
  note TEXT NOT NULL DEFAULT '',
  actor_email TEXT NOT NULL DEFAULT 'system',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_inventory_logs_product_id ON public.inventory_logs(product_id);
CREATE INDEX IF NOT EXISTS idx_inventory_logs_created_at ON public.inventory_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_inventory_logs_reference_id ON public.inventory_logs(reference_id) WHERE reference_id IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 5. COUPONS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.coupons (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  type TEXT NOT NULL CHECK (type IN ('percent', 'flat')),
  value INTEGER NOT NULL CHECK (value > 0 AND (type <> 'percent' OR value <= 100)),
  min_order_amount INTEGER NOT NULL DEFAULT 0 CHECK (min_order_amount >= 0),
  max_discount INTEGER NOT NULL DEFAULT 0 CHECK (max_discount >= 0),
  usage_limit INTEGER CHECK (usage_limit IS NULL OR usage_limit > 0),
  usage_count INTEGER NOT NULL DEFAULT 0 CHECK (usage_count >= 0),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  expires_at DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_coupons_code ON public.coupons(UPPER(code));
CREATE INDEX IF NOT EXISTS idx_coupons_active_expires ON public.coupons(active, expires_at);

-- ----------------------------------------------------------------------------
-- 6. SHIPPING ZONES & METHODS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.shipping_zones (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  states TEXT[] NOT NULL DEFAULT '{}',
  pin_prefixes TEXT[] NOT NULL DEFAULT '{}',
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  priority INTEGER NOT NULL DEFAULT 10,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_shipping_zones_active_priority ON public.shipping_zones(active, priority ASC);

CREATE TABLE IF NOT EXISTS public.shipping_methods (
  id TEXT PRIMARY KEY,
  zone_id TEXT NOT NULL REFERENCES public.shipping_zones(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  method_type TEXT NOT NULL CHECK (method_type IN ('flat_rate', 'free_shipping', 'express')),
  rate INTEGER NOT NULL DEFAULT 0 CHECK (rate >= 0),
  free_shipping_min_order INTEGER CHECK (free_shipping_min_order IS NULL OR free_shipping_min_order >= 0),
  cod_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  cod_fee INTEGER NOT NULL DEFAULT 49 CHECK (cod_fee >= 0),
  estimated_days_min INTEGER NOT NULL DEFAULT 5 CHECK (estimated_days_min > 0),
  estimated_days_max INTEGER NOT NULL DEFAULT 10 CHECK (estimated_days_max >= estimated_days_min),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_shipping_methods_zone ON public.shipping_methods(zone_id);

-- ----------------------------------------------------------------------------
-- 7. GST SETTINGS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.gst_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  store_state TEXT NOT NULL DEFAULT 'Madhya Pradesh',
  store_gstin TEXT NOT NULL DEFAULT '',
  legal_name TEXT NOT NULL DEFAULT 'Ekagra Print & Publishing',
  default_gst_rate NUMERIC(5,2) NOT NULL DEFAULT 12.00 CHECK (default_gst_rate >= 0 AND default_gst_rate <= 28),
  default_hsn_code TEXT NOT NULL DEFAULT '4910',
  prices_include_gst BOOLEAN NOT NULL DEFAULT TRUE,
  gst_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 8. PERSISTENT USER CART
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cart_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  item_key TEXT NOT NULL,
  payload JSONB NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0 AND quantity <= 100),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, item_key)
);

CREATE INDEX IF NOT EXISTS idx_cart_items_user_id ON public.cart_items(user_id);

-- ----------------------------------------------------------------------------
-- 9. ORDERS, ORDER ITEMS, ORDER NOTES & COUPON REDEMPTIONS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.orders (
  id TEXT PRIMARY KEY,
  order_number TEXT NOT NULL UNIQUE,
  user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  customer_name TEXT NOT NULL,
  customer_email TEXT NOT NULL,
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
  payment_method TEXT NOT NULL,
  payment_status TEXT NOT NULL CHECK (payment_status IN ('Pending', 'Paid', 'Pending COD', 'Failed', 'Partially Refunded', 'Refunded')),
  payment_reference TEXT NOT NULL,
  gateway_order_id TEXT,
  gateway_payment_id TEXT,
  status TEXT NOT NULL DEFAULT 'Confirmed' CHECK (status IN ('Pending Payment', 'Confirmed', 'In Production', 'Quality Check', 'Shipped', 'Out for Delivery', 'Delivered', 'Cancelled', 'Refunded')),
  tracking_number TEXT NOT NULL,
  estimated_delivery TEXT NOT NULL,
  refund_amount INTEGER NOT NULL DEFAULT 0 CHECK (refund_amount >= 0),
  refund_status TEXT NOT NULL DEFAULT 'None' CHECK (refund_status IN ('None', 'Partial', 'Full')),
  stock_deducted BOOLEAN NOT NULL DEFAULT TRUE,
  coupon_counted BOOLEAN NOT NULL DEFAULT FALSE,
  timeline JSONB NOT NULL DEFAULT '[]'::jsonb,
  email_confirmation_sent BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_orders_user_id ON public.orders(user_id);
CREATE INDEX IF NOT EXISTS idx_orders_customer_email ON public.orders(LOWER(customer_email));
CREATE INDEX IF NOT EXISTS idx_orders_status ON public.orders(status);
CREATE INDEX IF NOT EXISTS idx_orders_gateway_order_id ON public.orders(gateway_order_id) WHERE gateway_order_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_orders_gateway_payment_id ON public.orders(gateway_payment_id) WHERE gateway_payment_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_orders_created_at ON public.orders(created_at DESC);

CREATE TABLE IF NOT EXISTS public.order_items (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL,
  slug TEXT NOT NULL,
  sku TEXT,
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

CREATE TABLE IF NOT EXISTS public.order_notes (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  author_name TEXT NOT NULL,
  author_role TEXT NOT NULL DEFAULT 'admin',
  note TEXT NOT NULL,
  is_customer_visible BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_order_notes_order_id ON public.order_notes(order_id);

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

CREATE INDEX IF NOT EXISTS idx_coupon_redemptions_order_id ON public.coupon_redemptions(order_id);
CREATE INDEX IF NOT EXISTS idx_coupon_redemptions_user_id ON public.coupon_redemptions(user_id);

-- ----------------------------------------------------------------------------
-- 10. PAYMENT TRANSACTIONS, WEBHOOK IDEMPOTENCY & REFUNDS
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
  method TEXT,
  refund_id TEXT,
  refund_amount INTEGER NOT NULL DEFAULT 0 CHECK (refund_amount >= 0),
  error_reason TEXT,
  raw_payload JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payment_tx_order_id ON public.payment_transactions(order_id);
CREATE INDEX IF NOT EXISTS idx_payment_tx_gateway_order_id ON public.payment_transactions(gateway_order_id);
CREATE INDEX IF NOT EXISTS idx_payment_tx_created_at ON public.payment_transactions(created_at DESC);

CREATE TABLE IF NOT EXISTS public.webhook_events (
  event_id TEXT PRIMARY KEY,
  provider TEXT NOT NULL DEFAULT 'razorpay',
  event_type TEXT NOT NULL,
  payload JSONB NOT NULL,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_webhook_events_processed_at ON public.webhook_events(processed_at DESC);

CREATE TABLE IF NOT EXISTS public.refunds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id TEXT NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  payment_transaction_id TEXT REFERENCES public.payment_transactions(id) ON DELETE SET NULL,
  gateway_refund_id TEXT NOT NULL UNIQUE,
  gateway_payment_id TEXT NOT NULL,
  amount INTEGER NOT NULL CHECK (amount > 0),
  currency TEXT NOT NULL DEFAULT 'INR',
  status TEXT NOT NULL DEFAULT 'processed' CHECK (status IN ('pending', 'processed', 'failed')),
  reason TEXT NOT NULL DEFAULT '',
  initiated_by_email TEXT NOT NULL DEFAULT 'system',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_refunds_order_id ON public.refunds(order_id);

-- ----------------------------------------------------------------------------
-- 11. REVIEWS, CONTACT MESSAGES, NEWSLETTER & ADMIN AUDIT LOGS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.reviews (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  product_name TEXT NOT NULL,
  user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  user_name TEXT NOT NULL CHECK (LENGTH(TRIM(user_name)) >= 2),
  user_city TEXT NOT NULL DEFAULT 'India',
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  title TEXT NOT NULL CHECK (LENGTH(TRIM(title)) >= 1),
  comment TEXT NOT NULL CHECK (LENGTH(TRIM(comment)) >= 8),
  verified_purchase BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'approved' CHECK (status IN ('approved', 'pending', 'hidden')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_reviews_product_status ON public.reviews(product_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reviews_user_id ON public.reviews(user_id) WHERE user_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_reviews_unique_user_product
  ON public.reviews(product_id, user_id)
  WHERE user_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.contact_messages (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL CHECK (LENGTH(TRIM(name)) >= 2),
  email TEXT NOT NULL,
  phone TEXT DEFAULT '',
  subject TEXT NOT NULL CHECK (LENGTH(TRIM(subject)) >= 2),
  message TEXT NOT NULL CHECK (LENGTH(TRIM(message)) >= 5),
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'resolved')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_contact_messages_status_created ON public.contact_messages(status, created_at DESC);

CREATE TABLE IF NOT EXISTS public.newsletter_subscribers (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.admin_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_email TEXT NOT NULL,
  actor_role TEXT NOT NULL DEFAULT 'admin',
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  changes JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_created_at ON public.admin_audit_logs(created_at DESC);

-- ----------------------------------------------------------------------------
-- 12. UPDATED_AT TRIGGERS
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
    'cart_items',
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
-- 13. ROW LEVEL SECURITY (RLS) POLICIES (MIGRATION-SAFE & NON-RECURSIVE)
-- ----------------------------------------------------------------------------
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.addresses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_variants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coupons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coupon_redemptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shipping_zones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shipping_methods ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gst_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cart_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.refunds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contact_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.newsletter_subscribers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_audit_logs ENABLE ROW LEVEL SECURITY;

-- Profiles (non-recursive: uses public.is_admin() & public.current_user_role())
DROP POLICY IF EXISTS "profiles_select_own_or_admin" ON public.profiles;
DROP POLICY IF EXISTS "profiles_update_own_non_role" ON public.profiles;
DROP POLICY IF EXISTS "profiles_admin_all" ON public.profiles;
DROP POLICY IF EXISTS "profiles_admin_insert" ON public.profiles;
DROP POLICY IF EXISTS "profiles_admin_update" ON public.profiles;
DROP POLICY IF EXISTS "profiles_admin_delete" ON public.profiles;

CREATE POLICY "profiles_select_own_or_admin" ON public.profiles
  FOR SELECT TO authenticated
  USING (auth.uid() = id OR public.is_admin());

CREATE POLICY "profiles_update_own_non_role" ON public.profiles
  FOR UPDATE TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id AND role = public.current_user_role());

CREATE POLICY "profiles_admin_insert" ON public.profiles
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin());

CREATE POLICY "profiles_admin_update" ON public.profiles
  FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY "profiles_admin_delete" ON public.profiles
  FOR DELETE TO authenticated
  USING (public.is_admin());

-- Addresses
DROP POLICY IF EXISTS "addresses_own_all" ON public.addresses;
DROP POLICY IF EXISTS "addresses_select_own_or_admin" ON public.addresses;
DROP POLICY IF EXISTS "addresses_insert_own_or_admin" ON public.addresses;
DROP POLICY IF EXISTS "addresses_update_own_or_admin" ON public.addresses;
DROP POLICY IF EXISTS "addresses_delete_own_or_admin" ON public.addresses;

CREATE POLICY "addresses_select_own_or_admin" ON public.addresses
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id OR public.is_admin());

CREATE POLICY "addresses_insert_own_or_admin" ON public.addresses
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id OR public.is_admin());

CREATE POLICY "addresses_update_own_or_admin" ON public.addresses
  FOR UPDATE TO authenticated
  USING (auth.uid() = user_id OR public.is_admin())
  WITH CHECK (auth.uid() = user_id OR public.is_admin());

CREATE POLICY "addresses_delete_own_or_admin" ON public.addresses
  FOR DELETE TO authenticated
  USING (auth.uid() = user_id OR public.is_admin());

-- Categories
DROP POLICY IF EXISTS "categories_public_read" ON public.categories;
DROP POLICY IF EXISTS "categories_admin_write" ON public.categories;
DROP POLICY IF EXISTS "categories_admin_insert" ON public.categories;
DROP POLICY IF EXISTS "categories_admin_update" ON public.categories;
DROP POLICY IF EXISTS "categories_admin_delete" ON public.categories;

CREATE POLICY "categories_public_read" ON public.categories
  FOR SELECT USING (TRUE);

CREATE POLICY "categories_admin_insert" ON public.categories
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin());

CREATE POLICY "categories_admin_update" ON public.categories
  FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY "categories_admin_delete" ON public.categories
  FOR DELETE TO authenticated
  USING (public.is_admin());

-- Products
DROP POLICY IF EXISTS "products_public_read" ON public.products;
DROP POLICY IF EXISTS "products_admin_write" ON public.products;
DROP POLICY IF EXISTS "products_admin_insert" ON public.products;
DROP POLICY IF EXISTS "products_admin_update" ON public.products;
DROP POLICY IF EXISTS "products_admin_delete" ON public.products;

CREATE POLICY "products_public_read" ON public.products
  FOR SELECT USING (status = 'published' OR public.is_admin());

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

-- Product Variants
DROP POLICY IF EXISTS "product_variants_public_read" ON public.product_variants;
DROP POLICY IF EXISTS "product_variants_admin_write" ON public.product_variants;
DROP POLICY IF EXISTS "product_variants_admin_insert" ON public.product_variants;
DROP POLICY IF EXISTS "product_variants_admin_update" ON public.product_variants;
DROP POLICY IF EXISTS "product_variants_admin_delete" ON public.product_variants;

CREATE POLICY "product_variants_public_read" ON public.product_variants
  FOR SELECT USING (
    public.is_admin() OR (
      is_active = TRUE AND EXISTS (
        SELECT 1 FROM public.products p WHERE p.id = product_id AND p.status = 'published'
      )
    )
  );

CREATE POLICY "product_variants_admin_insert" ON public.product_variants
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin());

CREATE POLICY "product_variants_admin_update" ON public.product_variants
  FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY "product_variants_admin_delete" ON public.product_variants
  FOR DELETE TO authenticated
  USING (public.is_admin());

-- Internal Audit & Webhook Tables (Admin / Service Role Only)
DROP POLICY IF EXISTS "inventory_logs_admin_all" ON public.inventory_logs;
CREATE POLICY "inventory_logs_admin_all" ON public.inventory_logs
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "webhook_events_admin_all" ON public.webhook_events;
CREATE POLICY "webhook_events_admin_all" ON public.webhook_events
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "admin_audit_logs_admin_all" ON public.admin_audit_logs;
CREATE POLICY "admin_audit_logs_admin_all" ON public.admin_audit_logs
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- Contact Messages & Newsletter
DROP POLICY IF EXISTS "contact_messages_insert_public" ON public.contact_messages;
DROP POLICY IF EXISTS "contact_messages_admin_all" ON public.contact_messages;
DROP POLICY IF EXISTS "contact_messages_admin_select" ON public.contact_messages;
DROP POLICY IF EXISTS "contact_messages_admin_update" ON public.contact_messages;
DROP POLICY IF EXISTS "contact_messages_admin_delete" ON public.contact_messages;

CREATE POLICY "contact_messages_insert_public" ON public.contact_messages
  FOR INSERT
  WITH CHECK (
    status = 'new'
    AND LENGTH(TRIM(name)) >= 2
    AND email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'
    AND LENGTH(TRIM(subject)) >= 2
    AND LENGTH(TRIM(message)) >= 5
  );

CREATE POLICY "contact_messages_admin_select" ON public.contact_messages
  FOR SELECT TO authenticated
  USING (public.is_admin());

CREATE POLICY "contact_messages_admin_update" ON public.contact_messages
  FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY "contact_messages_admin_delete" ON public.contact_messages
  FOR DELETE TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS "newsletter_insert_public" ON public.newsletter_subscribers;
DROP POLICY IF EXISTS "newsletter_admin_all" ON public.newsletter_subscribers;
DROP POLICY IF EXISTS "newsletter_admin_select" ON public.newsletter_subscribers;
DROP POLICY IF EXISTS "newsletter_admin_update" ON public.newsletter_subscribers;
DROP POLICY IF EXISTS "newsletter_admin_delete" ON public.newsletter_subscribers;

CREATE POLICY "newsletter_insert_public" ON public.newsletter_subscribers
  FOR INSERT
  WITH CHECK (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$');

CREATE POLICY "newsletter_admin_select" ON public.newsletter_subscribers
  FOR SELECT TO authenticated
  USING (public.is_admin());

CREATE POLICY "newsletter_admin_update" ON public.newsletter_subscribers
  FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY "newsletter_admin_delete" ON public.newsletter_subscribers
  FOR DELETE TO authenticated
  USING (public.is_admin());

-- Coupons & Redemptions
DROP POLICY IF EXISTS "coupons_public_read_active" ON public.coupons;
DROP POLICY IF EXISTS "coupons_admin_write" ON public.coupons;
DROP POLICY IF EXISTS "coupons_admin_insert" ON public.coupons;
DROP POLICY IF EXISTS "coupons_admin_update" ON public.coupons;
DROP POLICY IF EXISTS "coupons_admin_delete" ON public.coupons;

CREATE POLICY "coupons_public_read_active" ON public.coupons
  FOR SELECT USING (
    public.is_admin() OR (
      active = TRUE
      AND (expires_at IS NULL OR expires_at >= CURRENT_DATE)
      AND (usage_limit IS NULL OR usage_count < usage_limit)
    )
  );

CREATE POLICY "coupons_admin_insert" ON public.coupons
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin());

CREATE POLICY "coupons_admin_update" ON public.coupons
  FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY "coupons_admin_delete" ON public.coupons
  FOR DELETE TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS "coupon_redemptions_select_own_or_admin" ON public.coupon_redemptions;
DROP POLICY IF EXISTS "coupon_redemptions_admin_all" ON public.coupon_redemptions;
DROP POLICY IF EXISTS "coupon_redemptions_admin_insert" ON public.coupon_redemptions;
DROP POLICY IF EXISTS "coupon_redemptions_admin_update" ON public.coupon_redemptions;
DROP POLICY IF EXISTS "coupon_redemptions_admin_delete" ON public.coupon_redemptions;

CREATE POLICY "coupon_redemptions_select_own_or_admin" ON public.coupon_redemptions
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id OR public.is_admin());

CREATE POLICY "coupon_redemptions_admin_insert" ON public.coupon_redemptions
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin());

CREATE POLICY "coupon_redemptions_admin_update" ON public.coupon_redemptions
  FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY "coupon_redemptions_admin_delete" ON public.coupon_redemptions
  FOR DELETE TO authenticated
  USING (public.is_admin());

-- Shipping Zones & Methods
DROP POLICY IF EXISTS "shipping_zones_public_read" ON public.shipping_zones;
DROP POLICY IF EXISTS "shipping_zones_admin_write" ON public.shipping_zones;
DROP POLICY IF EXISTS "shipping_zones_admin_insert" ON public.shipping_zones;
DROP POLICY IF EXISTS "shipping_zones_admin_update" ON public.shipping_zones;
DROP POLICY IF EXISTS "shipping_zones_admin_delete" ON public.shipping_zones;

CREATE POLICY "shipping_zones_public_read" ON public.shipping_zones
  FOR SELECT USING (active = TRUE OR public.is_admin());

CREATE POLICY "shipping_zones_admin_insert" ON public.shipping_zones
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin());

CREATE POLICY "shipping_zones_admin_update" ON public.shipping_zones
  FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY "shipping_zones_admin_delete" ON public.shipping_zones
  FOR DELETE TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS "shipping_methods_public_read" ON public.shipping_methods;
DROP POLICY IF EXISTS "shipping_methods_admin_write" ON public.shipping_methods;
DROP POLICY IF EXISTS "shipping_methods_admin_insert" ON public.shipping_methods;
DROP POLICY IF EXISTS "shipping_methods_admin_update" ON public.shipping_methods;
DROP POLICY IF EXISTS "shipping_methods_admin_delete" ON public.shipping_methods;

CREATE POLICY "shipping_methods_public_read" ON public.shipping_methods
  FOR SELECT USING (
    public.is_admin() OR (
      active = TRUE AND EXISTS (
        SELECT 1 FROM public.shipping_zones z WHERE z.id = zone_id AND z.active = TRUE
      )
    )
  );

CREATE POLICY "shipping_methods_admin_insert" ON public.shipping_methods
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin());

CREATE POLICY "shipping_methods_admin_update" ON public.shipping_methods
  FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY "shipping_methods_admin_delete" ON public.shipping_methods
  FOR DELETE TO authenticated
  USING (public.is_admin());

-- GST Settings
DROP POLICY IF EXISTS "gst_settings_public_read" ON public.gst_settings;
DROP POLICY IF EXISTS "gst_settings_admin_write" ON public.gst_settings;
DROP POLICY IF EXISTS "gst_settings_admin_insert" ON public.gst_settings;
DROP POLICY IF EXISTS "gst_settings_admin_update" ON public.gst_settings;
DROP POLICY IF EXISTS "gst_settings_admin_delete" ON public.gst_settings;

CREATE POLICY "gst_settings_public_read" ON public.gst_settings
  FOR SELECT USING (TRUE);

CREATE POLICY "gst_settings_admin_insert" ON public.gst_settings
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin());

CREATE POLICY "gst_settings_admin_update" ON public.gst_settings
  FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY "gst_settings_admin_delete" ON public.gst_settings
  FOR DELETE TO authenticated
  USING (public.is_admin());

-- Persistent Cart Items
DROP POLICY IF EXISTS "cart_items_own_all" ON public.cart_items;
DROP POLICY IF EXISTS "cart_items_select_own_or_admin" ON public.cart_items;
DROP POLICY IF EXISTS "cart_items_insert_own_or_admin" ON public.cart_items;
DROP POLICY IF EXISTS "cart_items_update_own_or_admin" ON public.cart_items;
DROP POLICY IF EXISTS "cart_items_delete_own_or_admin" ON public.cart_items;

CREATE POLICY "cart_items_select_own_or_admin" ON public.cart_items
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id OR public.is_admin());

CREATE POLICY "cart_items_insert_own_or_admin" ON public.cart_items
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id OR public.is_admin());

CREATE POLICY "cart_items_update_own_or_admin" ON public.cart_items
  FOR UPDATE TO authenticated
  USING (auth.uid() = user_id OR public.is_admin())
  WITH CHECK (auth.uid() = user_id OR public.is_admin());

CREATE POLICY "cart_items_delete_own_or_admin" ON public.cart_items
  FOR DELETE TO authenticated
  USING (auth.uid() = user_id OR public.is_admin());

-- Orders, Order Items & Order Notes (Server creates orders via service_role)
DROP POLICY IF EXISTS "orders_select_own_or_admin" ON public.orders;
DROP POLICY IF EXISTS "orders_admin_all" ON public.orders;
DROP POLICY IF EXISTS "orders_admin_insert" ON public.orders;
DROP POLICY IF EXISTS "orders_admin_update" ON public.orders;
DROP POLICY IF EXISTS "orders_admin_delete" ON public.orders;

CREATE POLICY "orders_select_own_or_admin" ON public.orders
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id OR public.is_admin());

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

DROP POLICY IF EXISTS "order_items_select_own_or_admin" ON public.order_items;
DROP POLICY IF EXISTS "order_items_admin_all" ON public.order_items;
DROP POLICY IF EXISTS "order_items_admin_insert" ON public.order_items;
DROP POLICY IF EXISTS "order_items_admin_update" ON public.order_items;
DROP POLICY IF EXISTS "order_items_admin_delete" ON public.order_items;

CREATE POLICY "order_items_select_own_or_admin" ON public.order_items
  FOR SELECT TO authenticated
  USING (
    public.is_admin() OR EXISTS (
      SELECT 1 FROM public.orders o WHERE o.id = order_id AND o.user_id = auth.uid()
    )
  );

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

DROP POLICY IF EXISTS "order_notes_select_visible_or_admin" ON public.order_notes;
DROP POLICY IF EXISTS "order_notes_admin_all" ON public.order_notes;
DROP POLICY IF EXISTS "order_notes_admin_insert" ON public.order_notes;
DROP POLICY IF EXISTS "order_notes_admin_update" ON public.order_notes;
DROP POLICY IF EXISTS "order_notes_admin_delete" ON public.order_notes;

CREATE POLICY "order_notes_select_visible_or_admin" ON public.order_notes
  FOR SELECT TO authenticated
  USING (
    public.is_admin() OR (
      is_customer_visible = TRUE AND EXISTS (
        SELECT 1 FROM public.orders o WHERE o.id = order_id AND o.user_id = auth.uid()
      )
    )
  );

CREATE POLICY "order_notes_admin_insert" ON public.order_notes
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin());

CREATE POLICY "order_notes_admin_update" ON public.order_notes
  FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY "order_notes_admin_delete" ON public.order_notes
  FOR DELETE TO authenticated
  USING (public.is_admin());

-- Payment Transactions & Refunds
DROP POLICY IF EXISTS "payment_tx_select_own_or_admin" ON public.payment_transactions;
DROP POLICY IF EXISTS "payment_tx_admin_all" ON public.payment_transactions;
DROP POLICY IF EXISTS "payment_tx_admin_insert" ON public.payment_transactions;
DROP POLICY IF EXISTS "payment_tx_admin_update" ON public.payment_transactions;
DROP POLICY IF EXISTS "payment_tx_admin_delete" ON public.payment_transactions;

CREATE POLICY "payment_tx_select_own_or_admin" ON public.payment_transactions
  FOR SELECT TO authenticated
  USING (
    public.is_admin() OR EXISTS (
      SELECT 1 FROM public.orders o WHERE o.id = order_id AND o.user_id = auth.uid()
    )
  );

CREATE POLICY "payment_tx_admin_insert" ON public.payment_transactions
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin());

CREATE POLICY "payment_tx_admin_update" ON public.payment_transactions
  FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY "payment_tx_admin_delete" ON public.payment_transactions
  FOR DELETE TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS "refunds_select_own_or_admin" ON public.refunds;
DROP POLICY IF EXISTS "refunds_admin_all" ON public.refunds;
DROP POLICY IF EXISTS "refunds_admin_insert" ON public.refunds;
DROP POLICY IF EXISTS "refunds_admin_update" ON public.refunds;
DROP POLICY IF EXISTS "refunds_admin_delete" ON public.refunds;

CREATE POLICY "refunds_select_own_or_admin" ON public.refunds
  FOR SELECT TO authenticated
  USING (
    public.is_admin() OR EXISTS (
      SELECT 1 FROM public.orders o WHERE o.id = order_id AND o.user_id = auth.uid()
    )
  );

CREATE POLICY "refunds_admin_insert" ON public.refunds
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin());

CREATE POLICY "refunds_admin_update" ON public.refunds
  FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY "refunds_admin_delete" ON public.refunds
  FOR DELETE TO authenticated
  USING (public.is_admin());

-- Reviews: prevent fake/anonymous direct inserts, enforce verified buyer + pending moderation
DROP POLICY IF EXISTS "reviews_public_read" ON public.reviews;
DROP POLICY IF EXISTS "reviews_public_insert" ON public.reviews;
DROP POLICY IF EXISTS "reviews_authenticated_verified_insert" ON public.reviews;
DROP POLICY IF EXISTS "reviews_own_delete" ON public.reviews;
DROP POLICY IF EXISTS "reviews_admin_all" ON public.reviews;
DROP POLICY IF EXISTS "reviews_admin_insert" ON public.reviews;
DROP POLICY IF EXISTS "reviews_admin_update" ON public.reviews;
DROP POLICY IF EXISTS "reviews_admin_delete" ON public.reviews;

CREATE POLICY "reviews_public_read" ON public.reviews
  FOR SELECT USING (
    status = 'approved'
    OR (auth.uid() IS NOT NULL AND auth.uid() = user_id)
    OR public.is_admin()
  );

CREATE POLICY "reviews_authenticated_verified_insert" ON public.reviews
  FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND status = 'pending'
    AND verified_purchase = TRUE
    AND EXISTS (
      SELECT 1
      FROM public.orders o
      JOIN public.order_items oi ON oi.order_id = o.id
      WHERE o.user_id = auth.uid()
        AND oi.product_id = reviews.product_id
        AND o.status IN ('Confirmed', 'In Production', 'Quality Check', 'Shipped', 'Out for Delivery', 'Delivered')
        AND o.payment_status IN ('Paid', 'Pending COD')
    )
  );

CREATE POLICY "reviews_own_delete" ON public.reviews
  FOR DELETE TO authenticated
  USING (auth.uid() = user_id OR public.is_admin());

CREATE POLICY "reviews_admin_insert" ON public.reviews
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin());

CREATE POLICY "reviews_admin_update" ON public.reviews
  FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY "reviews_admin_delete" ON public.reviews
  FOR DELETE TO authenticated
  USING (public.is_admin());

-- ----------------------------------------------------------------------------
-- 14. ATOMIC STOCK RPC (BACKEND SERVICE ROLE ONLY)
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
  IF current_user NOT IN ('postgres', 'supabase_admin', 'service_role')
     AND COALESCE(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'Unauthorized: adjust_product_stock is restricted to authorized backend roles';
  END IF;

  IF p_product_id IS NULL OR LENGTH(TRIM(p_product_id)) = 0 THEN
    RAISE EXCEPTION 'Product ID is required';
  END IF;

  IF p_delta IS NULL THEN
    RAISE EXCEPTION 'Stock adjustment delta cannot be NULL';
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
    product_id, sku, product_name, change_qty, previous_stock, new_stock, reason, reference_id, note, actor_email
  )
  VALUES (
    p_product_id, v_sku, v_name, p_delta, v_prev, v_next, p_reason, p_reference_id, COALESCE(p_note, ''), COALESCE(NULLIF(TRIM(p_actor_email), ''), 'system')
  );

  RETURN QUERY SELECT p_product_id, v_prev, v_next;
END;
$$;

REVOKE ALL ON FUNCTION public.adjust_product_stock(TEXT, INTEGER, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.adjust_product_stock(TEXT, INTEGER, TEXT, TEXT, TEXT, TEXT) TO service_role;

-- ----------------------------------------------------------------------------
-- 15. STORAGE BUCKET & HARDENED POLICIES
-- ----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'product-images',
  'product-images',
  TRUE,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "product_images_public_read" ON storage.objects;
DROP POLICY IF EXISTS "product_images_admin_upload" ON storage.objects;
DROP POLICY IF EXISTS "product_images_admin_update" ON storage.objects;
DROP POLICY IF EXISTS "product_images_admin_delete" ON storage.objects;

CREATE POLICY "product_images_public_read" ON storage.objects
  FOR SELECT
  USING (bucket_id = 'product-images');

CREATE POLICY "product_images_admin_upload" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'product-images'
    AND public.is_admin()
    AND name !~ '(^|/)\.\.(/|$)'
    AND LOWER(storage.extension(name)) = ANY (ARRAY['jpg', 'jpeg', 'png', 'webp', 'gif'])
  );

CREATE POLICY "product_images_admin_update" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'product-images' AND public.is_admin())
  WITH CHECK (
    bucket_id = 'product-images'
    AND public.is_admin()
    AND name !~ '(^|/)\.\.(/|$)'
    AND LOWER(storage.extension(name)) = ANY (ARRAY['jpg', 'jpeg', 'png', 'webp', 'gif'])
  );

CREATE POLICY "product_images_admin_delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'product-images' AND public.is_admin());

-- ----------------------------------------------------------------------------
-- 16. IDEMPOTENT EKAGRA STORE SEED DATA (SAFE ON RE-RUNS)
-- ----------------------------------------------------------------------------
INSERT INTO public.gst_settings (
  id, store_state, store_gstin, legal_name, default_gst_rate, default_hsn_code, prices_include_gst, gst_enabled
)
VALUES (
  1, 'Madhya Pradesh', '', 'Ekagra Print & Publishing', 12.00, '4910', TRUE, TRUE
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.categories (
  id, slug, name, tagline, description, image_url, display_order
)
VALUES (
  'cat-devotional-2027',
  'devotional-2027',
  '2027 Devotional Calendar',
  '14-page front & back heavy glossy devotional edition from Gwalior.',
  'Sacred 2027 calendar edition featuring the January 2027 Radha Naam plate and Vikram Samvat 2083 Panchang highlights.',
  '/assets/aistudio/WhatsApp_Image_2026-12-11_at_22.46.32__1__7397d802.jpeg',
  1
)
ON CONFLICT DO NOTHING;

INSERT INTO public.products (
  id, slug, sku, name, category_slug, category_name, short_description, description,
  price, compare_at_price, dimensions, sizes, paper_qualities, page_count, designs,
  images, hsn_code, gst_rate, rating, review_count, stock, low_stock_threshold,
  status, is_featured, is_best_seller, is_new_arrival, is_seasonal_offer,
  delivery_days_min, delivery_days_max, created_at
)
SELECT
  v.id, v.slug, v.sku, v.name, v.category_slug, v.category_name, v.short_description, v.description,
  v.price, v.compare_at_price, v.dimensions, v.sizes, v.paper_qualities, v.page_count, v.designs,
  v.images, v.hsn_code, v.gst_rate, v.rating, v.review_count, v.stock, v.low_stock_threshold,
  v.status, v.is_featured, v.is_best_seller, v.is_new_arrival, v.is_seasonal_offer,
  v.delivery_days_min, v.delivery_days_max, v.created_at
FROM (
  VALUES
    (
      'jan-2027',
      'january-2027-radha-naam-edition',
      'EKG-2027-002',
      'जनवरी 2027 · Radha Naam Edition Calendar',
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
      '4910',
      12.00,
      4.90,
      0,
      180,
      20,
      'published',
      TRUE,
      TRUE,
      TRUE,
      FALSE,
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
      '4910',
      12.00,
      4.90,
      18,
      200,
      20,
      'published',
      TRUE,
      TRUE,
      TRUE,
      FALSE,
      5,
      10,
      TIMESTAMPTZ '2026-12-25T02:00:00Z'
    )
) AS v(
  id, slug, sku, name, category_slug, category_name, short_description, description,
  price, compare_at_price, dimensions, sizes, paper_qualities, page_count, designs,
  images, hsn_code, gst_rate, rating, review_count, stock, low_stock_threshold,
  status, is_featured, is_best_seller, is_new_arrival, is_seasonal_offer,
  delivery_days_min, delivery_days_max, created_at
)
WHERE EXISTS (
  SELECT 1 FROM public.categories c WHERE c.slug = v.category_slug
)
ON CONFLICT DO NOTHING;

INSERT INTO public.coupons (
  id, code, description, type, value, min_order_amount, max_discount, usage_limit, usage_count, active, expires_at
)
VALUES
  ('cpn-1', 'WELCOME15', '15% off on orders above ₹299 (up to ₹250)', 'percent', 15, 299, 250, 500, 0, TRUE, DATE '2027-12-31'),
  ('cpn-2', 'FESTIVE20', '20% off on orders above ₹599 (up to ₹400)', 'percent', 20, 599, 400, 500, 0, TRUE, DATE '2027-12-31'),
  ('cpn-3', 'EKAGRA50', 'Flat ₹50 off on any order above ₹199', 'flat', 50, 199, 50, 1000, 0, TRUE, DATE '2027-12-31')
ON CONFLICT DO NOTHING;

INSERT INTO public.shipping_zones (
  id, name, states, pin_prefixes, is_default, priority, active
)
VALUES
  ('zone-mp', 'Madhya Pradesh (Gwalior Hub)', ARRAY['Madhya Pradesh'], ARRAY['45', '46', '47', '48'], FALSE, 1, TRUE),
  ('zone-metro', 'Metro Express Corridors', ARRAY['Delhi', 'Maharashtra', 'Karnataka', 'Tamil Nadu', 'Telangana', 'West Bengal', 'Gujarat', 'Uttar Pradesh', 'Rajasthan'], ARRAY['11', '40', '56', '60', '50', '70', '38', '20', '30'], FALSE, 2, TRUE),
  ('zone-pan-india', 'Rest of India (Pan-India)', ARRAY[]::TEXT[], ARRAY[]::TEXT[], TRUE, 99, TRUE)
ON CONFLICT DO NOTHING;

INSERT INTO public.shipping_methods (
  id, zone_id, name, description, method_type, rate, free_shipping_min_order, cod_enabled, cod_fee, estimated_days_min, estimated_days_max, active
)
SELECT
  v.id, v.zone_id, v.name, v.description, v.method_type, v.rate, v.free_shipping_min_order, v.cod_enabled, v.cod_fee, v.estimated_days_min, v.estimated_days_max, v.active
FROM (
  VALUES
    ('meth-mp-std', 'zone-mp', 'MP Standard Tracked Delivery', 'Direct dispatch from Sikandar Kampoo, Gwalior press', 'flat_rate', 49, 499, TRUE, 30, 5, 10, TRUE),
    ('meth-mp-exp', 'zone-mp', 'MP Priority Tracked Courier', 'Insured flat-mailer courier across MP', 'express', 99, 1499, TRUE, 30, 5, 10, TRUE),
    ('meth-metro-std', 'zone-metro', 'Metro Tracked Surface Delivery', 'Free delivery on orders ₹999 and above', 'flat_rate', 69, 999, TRUE, 49, 5, 10, TRUE),
    ('meth-metro-exp', 'zone-metro', 'Metro Express Air Courier', 'Priority air parcel with SMS tracking updates', 'express', 139, 1999, TRUE, 49, 5, 10, TRUE),
    ('meth-roi-std', 'zone-pan-india', 'Pan-India Tracked Delivery', 'Free delivery on orders ₹999 and above', 'flat_rate', 79, 999, TRUE, 49, 5, 10, TRUE),
    ('meth-roi-exp', 'zone-pan-india', 'Priority Air Mailer', 'Expedited courier service across India', 'express', 169, 2499, TRUE, 49, 5, 10, TRUE)
) AS v(id, zone_id, name, description, method_type, rate, free_shipping_min_order, cod_enabled, cod_fee, estimated_days_min, estimated_days_max, active)
WHERE EXISTS (
  SELECT 1 FROM public.shipping_zones z WHERE z.id = v.zone_id
)
ON CONFLICT DO NOTHING;
