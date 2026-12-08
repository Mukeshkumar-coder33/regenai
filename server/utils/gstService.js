const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
const CHARSET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';

export function normalizeGstin(raw) {
  return String(raw || '').trim().toUpperCase();
}

export function validateGstinFormat(raw) {
  const gstin = normalizeGstin(raw);
  if (!GSTIN_REGEX.test(gstin)) {
    return { valid: false, gstin, reason: 'Invalid GSTIN format. Expected 15-character GSTIN (e.g., 29ABCDE1234F1Z5).' };
  }

  // Mod-36 check digit verification on first 14 characters
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const codePoint = CHARSET.indexOf(gstin[i]);
    if (codePoint === -1) {
      return { valid: false, gstin, reason: 'Invalid character in GSTIN.' };
    }
    const factor = i % 2 === 0 ? 1 : 2;
    const product = codePoint * factor;
    sum += Math.floor(product / 36) + (product % 36);
  }
  const checkCode = (36 - (sum % 36)) % 36;
  const expectedChar = CHARSET[checkCode];
  if (gstin[14] !== expectedChar) {
    return { valid: false, gstin, reason: 'Invalid GSTIN check digit. Please double-check the GST number.' };
  }

  return { valid: true, gstin };
}

export async function verifyGstinLive(raw) {
  const format = validateGstinFormat(raw);
  if (!format.valid) {
    const err = new Error(format.reason);
    err.statusCode = 400;
    throw err;
  }

  const apiUrlTemplate = String(process.env.GST_VERIFICATION_API_URL || '').trim();
  const apiKey = String(process.env.GST_VERIFICATION_API_KEY || '').trim();
  if (!apiUrlTemplate || !apiKey) {
    const err = new Error(
      'GST verification provider is not configured on the server (missing GST_VERIFICATION_API_URL / GST_VERIFICATION_API_KEY). Leave GST blank if not applicable.'
    );
    err.statusCode = 503;
    err.code = 'GST_PROVIDER_NOT_CONFIGURED';
    throw err;
  }

  const method = String(process.env.GST_VERIFICATION_METHOD || 'GET').trim().toUpperCase();
  const endpoint = apiUrlTemplate.includes('{gstin}')
    ? apiUrlTemplate.replace('{gstin}', encodeURIComponent(format.gstin))
    : `${apiUrlTemplate.replace(/\/+$/, '')}/${encodeURIComponent(format.gstin)}`;

  const headers = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
    Authorization: `Bearer ${apiKey}`,
    'x-api-key': apiKey,
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(endpoint, {
      method,
      headers,
      ...(method === 'POST' ? { body: JSON.stringify({ gstin: format.gstin, gstNumber: format.gstin }) } : {}),
      signal: controller.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data?.message || data?.error || `GST verification failed (${res.status})`);
      err.statusCode = res.status >= 400 && res.status < 500 ? 400 : 502;
      throw err;
    }

    const payload = data?.data || data?.result || data?.taxpayerInfo || data;
    const legalName = String(
      payload?.lgnm ||
      payload?.legalName ||
      payload?.legal_name ||
      payload?.tradeNam ||
      payload?.tradeName ||
      payload?.companyName ||
      ''
    ).trim();
    const status = String(payload?.sts || payload?.status || '').trim();

    if (!legalName) {
      const err = new Error('GSTIN could not be verified: legal company name not returned by provider.');
      err.statusCode = 400;
      throw err;
    }
    if (status && ['cancelled', 'suspended', 'inactive'].includes(status.toLowerCase())) {
      const err = new Error(`GSTIN status is "${status}" and cannot be used.`);
      err.statusCode = 400;
      throw err;
    }

    return {
      verified: true,
      gstNumber: format.gstin,
      legalName,
      tradeName: String(payload?.tradeNam || payload?.tradeName || legalName).trim(),
      status: status || 'Active',
    };
  } catch (err) {
    if (err.name === 'AbortError') {
      const timeoutErr = new Error('GST verification service timed out. Please try again.');
      timeoutErr.statusCode = 504;
      throw timeoutErr;
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}
