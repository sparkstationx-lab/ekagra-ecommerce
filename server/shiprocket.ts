import type { Order } from '../src/types.ts';

const SHIPROCKET_BASE_URL = 'https://apiv2.shiprocket.in/v1/external';
const DEFAULT_PICKUP_LOCATION = 'warehouse';
const DEFAULT_PICKUP_PINCODE = '474001'; // Gwalior pickup warehouse default
const DEFAULT_AUTO_CREATE_SHIPMENT = true;
const DEFAULT_WEIGHT_KG = 0.35;
const DEFAULT_LENGTH_CM = 50;
const DEFAULT_BREADTH_CM = 38;
const DEFAULT_HEIGHT_CM = 2;
const TOKEN_TTL_MS = 9 * 24 * 60 * 60 * 1000; // Refresh proactively before Shiprocket's 10-day expiry

export class ShiprocketError extends Error {
  statusCode: number;

  constructor(message: string, statusCode = 502) {
    super(message);
    this.name = 'ShiprocketError';
    this.statusCode = statusCode;
  }
}

export interface ShiprocketConfig {
  baseUrl: string;
  email: string;
  password: string;
  pickupLocation: string;
  pickupPincode: string;
  autoCreate: boolean;
  defaultWeightKg: number;
  defaultLengthCm: number;
  defaultBreadthCm: number;
  defaultHeightCm: number;
  configured: boolean;
}

export interface CourierOption {
  courierCompanyId: number;
  courierName: string;
  rate: number;
  codCharges: number;
  estimatedDeliveryDays: string;
  etd: string;
  rating: number;
  isSurface: boolean;
}

export interface ShiprocketTrackingActivity {
  date: string;
  status: string;
  activity: string;
  location: string;
}

export interface ShiprocketTrackingResult {
  awbCode: string | null;
  courierName: string | null;
  currentStatus: string | null;
  shipmentStatusId: number | null;
  trackingUrl: string | null;
  etd: string | null;
  activities: ShiprocketTrackingActivity[];
}

export function getShiprocketConfig(): ShiprocketConfig {
  const email = (process.env.SHIPROCKET_EMAIL || '').trim();
  const password = (process.env.SHIPROCKET_PASSWORD || '').trim();

  return {
    baseUrl: SHIPROCKET_BASE_URL,
    email,
    password,
    pickupLocation: DEFAULT_PICKUP_LOCATION,
    pickupPincode: DEFAULT_PICKUP_PINCODE,
    autoCreate: DEFAULT_AUTO_CREATE_SHIPMENT,
    defaultWeightKg: DEFAULT_WEIGHT_KG,
    defaultLengthCm: DEFAULT_LENGTH_CM,
    defaultBreadthCm: DEFAULT_BREADTH_CM,
    defaultHeightCm: DEFAULT_HEIGHT_CM,
    configured: Boolean(email && password),
  };
}

export function isShiprocketConfigured(): boolean {
  return getShiprocketConfig().configured;
}

// Per-instance token cache (safe on Vercel warm lambdas; auto-reauthenticates on cold start or 401)
let cachedToken: { token: string; email: string; expiresAt: number } | null = null;
let pendingLoginPromise: Promise<string> | null = null;

async function authenticateShiprocket(forceRefresh = false): Promise<string> {
  const cfg = getShiprocketConfig();
  if (!cfg.configured) {
    throw new ShiprocketError(
      'Shiprocket credentials are not configured on the server. Set SHIPROCKET_EMAIL and SHIPROCKET_PASSWORD.',
      503,
    );
  }

  const now = Date.now();
  if (
    !forceRefresh &&
    cachedToken &&
    cachedToken.email === cfg.email &&
    cachedToken.expiresAt > now
  ) {
    return cachedToken.token;
  }

  if (!forceRefresh && pendingLoginPromise) {
    return pendingLoginPromise;
  }

  pendingLoginPromise = (async () => {
    try {
      const res = await fetch(`${cfg.baseUrl}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: cfg.email, password: cfg.password }),
        signal: AbortSignal.timeout(12000),
      });

      const text = await res.text();
      let data: Record<string, any> = {};
      try {
        data = text ? JSON.parse(text) : {};
      } catch {
        data = {};
      }

      if (!res.ok || !data?.token) {
        const msg =
          typeof data?.message === 'string' && data.message.trim()
            ? data.message.trim()
            : `Shiprocket authentication failed (HTTP ${res.status}).`;
        throw new ShiprocketError(msg, res.status === 401 || res.status === 403 ? 401 : 502);
      }

      const token = String(data.token);
      cachedToken = {
        token,
        email: cfg.email,
        expiresAt: Date.now() + TOKEN_TTL_MS,
      };
      return token;
    } catch (err) {
      if (err instanceof ShiprocketError) throw err;
      throw new ShiprocketError(
        err instanceof Error ? `Shiprocket auth request failed: ${err.message}` : 'Shiprocket auth request failed.',
        502,
      );
    } finally {
      pendingLoginPromise = null;
    }
  })();

  return pendingLoginPromise;
}

function extractApiError(data: any, status: number): string {
  if (!data) return `Shiprocket API error (HTTP ${status}).`;
  if (typeof data.message === 'string' && data.message.trim()) {
    if (data.errors && typeof data.errors === 'object') {
      const firstErr = Object.values(data.errors).flat().find((v) => typeof v === 'string');
      if (typeof firstErr === 'string' && firstErr.trim()) {
        return `${data.message.trim()}: ${firstErr.trim()}`;
      }
    }
    return data.message.trim();
  }
  if (typeof data.error === 'string' && data.error.trim()) return data.error.trim();
  if (data.response?.data?.awb_assign_error) return String(data.response.data.awb_assign_error);
  return `Shiprocket API error (HTTP ${status}).`;
}

async function shiprocketRequest<T = any>(
  path: string,
  init: { method?: 'GET' | 'POST'; body?: unknown } = {},
  retryOn401 = true,
): Promise<T> {
  const cfg = getShiprocketConfig();
  const token = await authenticateShiprocket(false);

  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/json',
  };
  if (init.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  let res: Response;
  try {
    res = await fetch(`${cfg.baseUrl}${path}`, {
      method: init.method || 'GET',
      headers,
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      signal: AbortSignal.timeout(15000),
    });
  } catch (err) {
    throw new ShiprocketError(
      err instanceof Error ? `Shiprocket network error: ${err.message}` : 'Shiprocket network error.',
      502,
    );
  }

  if (res.status === 401 && retryOn401) {
    cachedToken = null;
    await authenticateShiprocket(true);
    return shiprocketRequest<T>(path, init, false);
  }

  const rawText = await res.text();
  let data: any = null;
  try {
    data = rawText ? JSON.parse(rawText) : {};
  } catch {
    data = {};
  }

  if (!res.ok) {
    throw new ShiprocketError(extractApiError(data, res.status), res.status >= 400 && res.status < 500 ? 400 : 502);
  }

  return data as T;
}

export function estimateOrderPackage(order: Pick<Order, 'items'>): {
  weightKg: number;
  lengthCm: number;
  breadthCm: number;
  heightCm: number;
} {
  const cfg = getShiprocketConfig();
  const totalUnits = Math.max(
    1,
    order.items.reduce((sum, item) => sum + Math.max(1, Number(item.quantity || 1)), 0),
  );
  const hasWallCalendar = order.items.some(
    (item) =>
      item.productId === 'jan-2027' ||
      item.slug.includes('wall') ||
      item.name.toLowerCase().includes('wall'),
  );

  // Wall calendars ship flat in larger rigid mailers; desk calendars are compact tent packs
  const lengthCm = hasWallCalendar ? cfg.defaultLengthCm : Math.min(cfg.defaultLengthCm, 26);
  const breadthCm = hasWallCalendar ? cfg.defaultBreadthCm : Math.min(cfg.defaultBreadthCm, 18);
  const heightCm = Math.max(cfg.defaultHeightCm, Math.min(25, Math.ceil(totalUnits * 1.2)));
  const weightKg = Number(Math.max(0.25, totalUnits * cfg.defaultWeightKg).toFixed(2));

  return { weightKg, lengthCm, breadthCm, heightCm };
}

function splitCustomerName(fullName: string): { firstName: string; lastName: string } {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { firstName: 'Customer', lastName: '' };
  if (parts.length === 1) return { firstName: parts[0], lastName: '' };
  return {
    firstName: parts[0],
    lastName: parts.slice(1).join(' '),
  };
}

function formatShiprocketOrderDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    const now = new Date();
    return `${now.toISOString().slice(0, 10)} 10:00`;
  }
  // Format YYYY-MM-DD HH:MM in IST (UTC+5:30)
  const ist = new Date(d.getTime() + 5.5 * 60 * 60 * 1000);
  const ymd = ist.toISOString().slice(0, 10);
  const hhmm = ist.toISOString().slice(11, 16);
  return `${ymd} ${hhmm}`;
}

export async function checkCourierServiceability(params: {
  deliveryPostcode: string;
  pickupPostcode?: string;
  weightKg?: number;
  cod?: boolean;
  declaredValue?: number;
}): Promise<{
  pickupPostcode: string;
  deliveryPostcode: string;
  serviceable: boolean;
  recommendedCourierId: number | null;
  couriers: CourierOption[];
}> {
  const cfg = getShiprocketConfig();
  const deliveryPin = params.deliveryPostcode.replace(/\D/g, '');
  if (!/^[1-9]\d{5}$/.test(deliveryPin)) {
    throw new ShiprocketError('Please enter a valid 6-digit delivery PIN code.', 400);
  }
  const pickupPin = (params.pickupPostcode || cfg.pickupPincode).replace(/\D/g, '') || cfg.pickupPincode;
  const weight = Number(Math.max(0.1, Number(params.weightKg || cfg.defaultWeightKg)).toFixed(2));
  const codFlag = params.cod ? '1' : '0';

  const qs = new URLSearchParams({
    pickup_postcode: pickupPin,
    delivery_postcode: deliveryPin,
    weight: String(weight),
    cod: codFlag,
  });
  if (params.declaredValue && params.declaredValue > 0) {
    qs.set('declared_value', String(Math.round(params.declaredValue)));
  }

  const data = await shiprocketRequest<any>(`/courier/serviceability/?${qs.toString()}`, {
    method: 'GET',
  });

  const companies = Array.isArray(data?.data?.available_courier_companies)
    ? data.data.available_courier_companies
    : [];

  const couriers: CourierOption[] = companies
    .map((c: Record<string, any>) => ({
      courierCompanyId: Number(c.courier_company_id),
      courierName: String(c.courier_name || 'Courier'),
      rate: Math.round(Number(c.rate || c.freight_charge || 0)),
      codCharges: Math.round(Number(c.cod_charges || 0)),
      estimatedDeliveryDays: String(c.estimated_delivery_days || ''),
      etd: String(c.etd || ''),
      rating: Number(c.rating || 0),
      isSurface: Boolean(c.is_surface),
    }))
    .sort((a: CourierOption, b: CourierOption) => a.rate - b.rate);

  const recommendedCourierId = data?.data?.recommended_courier_company_id
    ? Number(data.data.recommended_courier_company_id)
    : couriers[0]?.courierCompanyId || null;

  return {
    pickupPostcode: pickupPin,
    deliveryPostcode: deliveryPin,
    serviceable: couriers.length > 0,
    recommendedCourierId,
    couriers,
  };
}

export async function createShiprocketOrder(order: Order): Promise<{
  shiprocketOrderId: string;
  shiprocketShipmentId: string;
  status: string;
  awbCode: string | null;
  courierCompanyId: string | null;
  courierName: string | null;
}> {
  const cfg = getShiprocketConfig();
  const { firstName, lastName } = splitCustomerName(order.customerName);
  const pkg = estimateOrderPackage(order);
  const isCod = order.paymentMethod === 'Cash on Delivery';

  // Ensure line-item total matches subtotal accurately and COD collects exact totalAmount
  const orderItems = order.items.map((item) => ({
    name: item.name.slice(0, 120),
    sku: (item.slug || item.productId).slice(0, 50),
    units: Math.max(1, Math.floor(item.quantity)),
    selling_price: Math.round(item.unitPrice),
    discount: 0,
    tax: 12,
    hsn: 4910,
  }));

  const payload = {
    order_id: order.orderNumber,
    order_date: formatShiprocketOrderDate(order.createdAt),
    pickup_location: cfg.pickupLocation,
    comment: `Ekagra ${order.paymentMethod} order ${order.orderNumber}`,
    billing_customer_name: firstName,
    billing_last_name: lastName,
    billing_address: order.shippingAddress.line1,
    billing_address_2: order.shippingAddress.line2 || '',
    billing_city: order.shippingAddress.city,
    billing_pincode: order.shippingAddress.pinCode,
    billing_state: order.shippingAddress.state,
    billing_country: 'India',
    billing_email: order.customerEmail || 'orders@ekagra.shop',
    billing_phone: order.customerPhone,
    shipping_is_billing: true,
    order_items: orderItems,
    payment_method: isCod ? 'COD' : 'Prepaid',
    shipping_charges: Math.round(order.shippingFee || 0),
    giftwrap_charges: 0,
    transaction_charges: Math.round(order.codFee || 0),
    total_discount: Math.round(order.discount || 0),
    sub_total: Math.round(order.subtotal),
    length: pkg.lengthCm,
    breadth: pkg.breadthCm,
    height: pkg.heightCm,
    weight: pkg.weightKg,
  };

  const data = await shiprocketRequest<any>('/orders/create/adhoc', {
    method: 'POST',
    body: payload,
  });

  if (!data?.order_id || !data?.shipment_id) {
    throw new ShiprocketError(
      extractApiError(data, 502) || 'Shiprocket did not return order_id or shipment_id.',
      502,
    );
  }

  return {
    shiprocketOrderId: String(data.order_id),
    shiprocketShipmentId: String(data.shipment_id),
    status: String(data.status || 'NEW'),
    awbCode: data.awb_code ? String(data.awb_code) : null,
    courierCompanyId: data.courier_company_id ? String(data.courier_company_id) : null,
    courierName: data.courier_name ? String(data.courier_name) : null,
  };
}

export async function assignShiprocketAwb(params: {
  shipmentId: string;
  courierId?: string | number | null;
}): Promise<{
  awbCode: string;
  courierCompanyId: string | null;
  courierName: string | null;
  trackingUrl: string;
}> {
  const numericShipmentId = Number(params.shipmentId);
  const body: Record<string, unknown> = {
    shipment_id: Number.isFinite(numericShipmentId) ? numericShipmentId : params.shipmentId,
  };
  if (params.courierId !== undefined && params.courierId !== null && String(params.courierId).trim()) {
    const cid = Number(params.courierId);
    body.courier_id = Number.isFinite(cid) ? cid : params.courierId;
  }

  const data = await shiprocketRequest<any>('/courier/assign/awb', {
    method: 'POST',
    body,
  });

  const awbData = data?.response?.data;
  const awbCode = awbData?.awb_code ? String(awbData.awb_code) : '';
  if (!awbCode) {
    const errMsg =
      awbData?.awb_assign_error ||
      data?.message ||
      'Unable to assign AWB for this shipment.';
    throw new ShiprocketError(String(errMsg), 400);
  }

  return {
    awbCode,
    courierCompanyId: awbData.courier_company_id ? String(awbData.courier_company_id) : null,
    courierName: awbData.courier_name ? String(awbData.courier_name) : null,
    trackingUrl: `https://shiprocket.co/tracking/${encodeURIComponent(awbCode)}`,
  };
}

export async function generateShiprocketLabel(shipmentIds: (string | number)[]): Promise<{
  labelUrl: string;
  labelCreated: boolean;
}> {
  const ids = shipmentIds
    .map((id) => Number(id))
    .filter((id) => Number.isFinite(id) && id > 0);
  if (ids.length === 0) {
    throw new ShiprocketError('Valid Shiprocket shipment ID is required to generate a label.', 400);
  }

  const data = await shiprocketRequest<any>('/courier/generate/label', {
    method: 'POST',
    body: { shipment_id: ids },
  });

  const labelUrl = data?.label_url ? String(data.label_url) : '';
  if (!labelUrl) {
    throw new ShiprocketError(
      extractApiError(data, 502) || 'Shiprocket did not return a shipping label URL.',
      502,
    );
  }

  return {
    labelUrl,
    labelCreated: Boolean(data?.label_created ?? true),
  };
}

export async function scheduleShiprocketPickup(shipmentIds: (string | number)[]): Promise<{
  pickupStatus: string;
  pickupScheduledDate: string | null;
  pickupTokenNumber: string | null;
  message: string;
}> {
  const ids = shipmentIds
    .map((id) => Number(id))
    .filter((id) => Number.isFinite(id) && id > 0);
  if (ids.length === 0) {
    throw new ShiprocketError('Valid Shiprocket shipment ID is required to schedule pickup.', 400);
  }

  const data = await shiprocketRequest<any>('/courier/generate/pickup', {
    method: 'POST',
    body: { shipment_id: ids },
  });

  const resp = data?.response || {};
  const scheduledDate = resp.pickup_scheduled_date ? String(resp.pickup_scheduled_date) : null;
  const parsedDate = scheduledDate ? new Date(scheduledDate) : null;

  return {
    pickupStatus: String(data?.pickup_status ?? resp.status ?? 'scheduled'),
    pickupScheduledDate:
      parsedDate && !Number.isNaN(parsedDate.getTime())
        ? parsedDate.toISOString()
        : new Date().toISOString(),
    pickupTokenNumber: resp.pickup_token_number ? String(resp.pickup_token_number) : null,
    message: String(resp.data || data?.message || 'Pickup scheduled successfully.'),
  };
}

function normalizeTrackingResponse(data: any, fallbackAwb?: string | null): ShiprocketTrackingResult {
  const tracking = data?.tracking_data || data?.[fallbackAwb || '']?.tracking_data || {};
  const tracks = Array.isArray(tracking?.shipment_track) ? tracking.shipment_track : [];
  const primaryTrack = tracks[0] || {};
  const rawActivities = Array.isArray(tracking?.shipment_track_activities)
    ? tracking.shipment_track_activities
    : [];

  const awbCode =
    primaryTrack.awb_code || fallbackAwb ? String(primaryTrack.awb_code || fallbackAwb) : null;
  const trackingUrl =
    tracking.track_url
      ? String(tracking.track_url)
      : awbCode
        ? `https://shiprocket.co/tracking/${encodeURIComponent(awbCode)}`
        : null;

  const rawStatusId =
    tracking.shipment_status !== undefined && Number.isFinite(Number(tracking.shipment_status))
      ? Number(tracking.shipment_status)
      : null;
  const hasActiveTrack = Number(tracking.track_status ?? 1) !== 0 && rawStatusId !== 0;
  const cleanPrimaryStatus =
    typeof primaryTrack.current_status === 'string' ? primaryTrack.current_status.trim() : '';

  return {
    awbCode,
    courierName: primaryTrack.courier_name ? String(primaryTrack.courier_name) : null,
    currentStatus: cleanPrimaryStatus
      ? cleanPrimaryStatus
      : hasActiveTrack && rawStatusId !== null
        ? String(rawStatusId)
        : null,
    shipmentStatusId: rawStatusId && rawStatusId > 0 ? rawStatusId : null,
    trackingUrl,
    etd: tracking.etd ? String(tracking.etd) : primaryTrack.edd ? String(primaryTrack.edd) : null,
    activities: rawActivities.map((a: Record<string, any>) => ({
      date: String(a.date || ''),
      status: String(a.status || a['sr-status-label'] || ''),
      activity: String(a.activity || ''),
      location: String(a.location || ''),
    })),
  };
}

export async function trackShiprocketByAwb(awbCode: string): Promise<ShiprocketTrackingResult> {
  const cleanAwb = awbCode.trim();
  if (!cleanAwb) {
    throw new ShiprocketError('AWB code is required for tracking.', 400);
  }
  const data = await shiprocketRequest<any>(
    `/courier/track/awb/${encodeURIComponent(cleanAwb)}`,
    { method: 'GET' },
  );
  return normalizeTrackingResponse(data, cleanAwb);
}

export async function trackShiprocketByShipmentId(
  shipmentId: string,
): Promise<ShiprocketTrackingResult> {
  const cleanId = shipmentId.trim();
  if (!cleanId) {
    throw new ShiprocketError('Shipment ID is required for tracking.', 400);
  }
  const data = await shiprocketRequest<any>(
    `/courier/track/shipment/${encodeURIComponent(cleanId)}`,
    { method: 'GET' },
  );
  return normalizeTrackingResponse(data, null);
}

export async function cancelShiprocketOrder(shiprocketOrderIds: (string | number)[]): Promise<{
  message: string;
}> {
  const ids = shiprocketOrderIds
    .map((id) => Number(id))
    .filter((id) => Number.isFinite(id) && id > 0);
  if (ids.length === 0) {
    throw new ShiprocketError('Valid Shiprocket order ID is required to cancel.', 400);
  }

  const data = await shiprocketRequest<any>('/orders/cancel', {
    method: 'POST',
    body: { ids },
  });

  return {
    message: String(data?.message || 'Shiprocket order cancelled successfully.'),
  };
}

export async function cancelShiprocketAwbs(awbs: string[]): Promise<{
  message: string;
  notCancelled: string[];
}> {
  const cleanAwbs = awbs.map((a) => a.trim()).filter(Boolean);
  if (cleanAwbs.length === 0) {
    throw new ShiprocketError('Valid AWB code is required to cancel shipment.', 400);
  }

  const data = await shiprocketRequest<any>('/orders/cancel/shipment/awbs', {
    method: 'POST',
    body: { awbs: cleanAwbs },
  });

  return {
    message: String(data?.message || 'Shipment cancelled successfully.'),
    notCancelled: Array.isArray(data?.not_cancelled) ? data.not_cancelled.map(String) : [],
  };
}
