import crypto from 'node:crypto';

export function getRazorpayConfig() {
  const keyId = String(process.env.RAZORPAY_KEY_ID || '').trim();
  const keySecret = String(process.env.RAZORPAY_KEY_SECRET || '').trim();
  const webhookSecret = String(process.env.RAZORPAY_WEBHOOK_SECRET || '').trim();

  return {
    keyId,
    keySecret,
    webhookSecret,
    configured: Boolean(keyId && keySecret),
    webhookConfigured: Boolean(webhookSecret),
    mode: keyId.startsWith('rzp_live_') ? 'live' : keyId.startsWith('rzp_test_') ? 'test' : 'unconfigured',
  };
}

export function isRazorpayConfigured() {
  return getRazorpayConfig().configured;
}

/**
 * Creates an order in Razorpay via REST API using Basic Auth.
 * Never simulates a fake order when credentials are missing.
 */
export async function createRazorpayOrder({ amountInr, currency = 'INR', receipt, notes = {} }) {
  const cfg = getRazorpayConfig();
  if (!cfg.configured) {
    const err = new Error('Razorpay payment gateway is not configured yet. Please contact Super Admin.');
    err.code = 'RAZORPAY_NOT_CONFIGURED';
    err.statusCode = 503;
    throw err;
  }

  const amountPaise = Math.round(Number(amountInr) * 100);
  if (!Number.isFinite(amountPaise) || amountPaise <= 0) {
    throw new Error('Invalid order amount');
  }

  const authHeader = Buffer.from(`${cfg.keyId}:${cfg.keySecret}`).toString('base64');
  const res = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${authHeader}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      amount: amountPaise,
      currency,
      receipt: String(receipt).slice(0, 40),
      notes,
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data?.error?.description || data?.error?.reason || `Razorpay order creation failed (${res.status})`;
    const err = new Error(msg);
    err.statusCode = res.status >= 400 && res.status < 500 ? 400 : 502;
    throw err;
  }

  return data;
}

export function verifyPaymentSignature({ orderId, paymentId, signature }) {
  const cfg = getRazorpayConfig();
  if (!cfg.configured) return false;
  if (!orderId || !paymentId || !signature) return false;

  const expected = crypto
    .createHmac('sha256', cfg.keySecret)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');

  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(String(signature).trim(), 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function verifyWebhookSignature({ rawBody, signature }) {
  const cfg = getRazorpayConfig();
  if (!cfg.webhookConfigured) return false;
  if (!rawBody || !signature) return false;

  const expected = crypto
    .createHmac('sha256', cfg.webhookSecret)
    .update(rawBody)
    .digest('hex');

  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(String(signature).trim(), 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
