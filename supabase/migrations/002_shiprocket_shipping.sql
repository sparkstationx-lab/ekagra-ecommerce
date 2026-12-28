-- ============================================================================
-- Ekagra Shiprocket Shipping Integration Migration (Additive & Idempotent)
-- ============================================================================
-- Adds Shiprocket order, shipment, AWB, courier, label, pickup, and tracking
-- columns to public.orders without modifying or dropping any existing data.
-- Existing RLS policies remain unchanged (service_role & verified admins only).
--
-- IMPORTANT: Run this migration manually in the Supabase SQL Editor.
-- ============================================================================

ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS shiprocket_order_id TEXT;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS shiprocket_shipment_id TEXT;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS awb_code TEXT;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS courier_company_id TEXT;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS courier_name TEXT;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS tracking_url TEXT;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS label_url TEXT;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS pickup_scheduled_at TIMESTAMPTZ;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS shipment_status TEXT;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS shiprocket_synced_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_orders_shiprocket_order_id
  ON public.orders(shiprocket_order_id)
  WHERE shiprocket_order_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_orders_shiprocket_shipment_id
  ON public.orders(shiprocket_shipment_id)
  WHERE shiprocket_shipment_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_orders_awb_code
  ON public.orders(awb_code)
  WHERE awb_code IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_orders_shipment_status
  ON public.orders(shipment_status)
  WHERE shipment_status IS NOT NULL;
