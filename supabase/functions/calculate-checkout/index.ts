import { handleCorsPreflight, jsonResponse } from '../_shared/cors.ts';
import { getSupabaseServiceClient } from '../_shared/supabase.ts';
import { calculateAuthoritativeCheckout } from '../_shared/commerceCalc.ts';

Deno.serve(async (req: Request) => {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;

  if (req.method !== 'POST') {
    return jsonResponse(req, { error: 'Method not allowed.' }, 405);
  }

  try {
    const body = await req.json();
    const supa = getSupabaseServiceClient();
    const summary = await calculateAuthoritativeCheckout(supa, {
      items: body.items,
      couponCode: body.couponCode,
      state: body.state,
      pinCode: body.pinCode || body.pincode,
      shippingMethodId: body.shippingMethodId,
      paymentMethod: body.paymentMethod,
    });
    return jsonResponse(req, summary, 200);
  } catch (err) {
    const status = typeof (err as { status?: number })?.status === 'number'
      ? (err as { status: number }).status
      : 400;
    return jsonResponse(
      req,
      { error: err instanceof Error ? err.message : 'Unable to calculate checkout.' },
      status,
    );
  }
});
