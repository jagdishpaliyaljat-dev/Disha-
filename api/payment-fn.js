const SUPABASE_URL = process.env.VITE_SUPABASE_URL || 'https://eaidivceejkdqsshlraj.supabase.co';
const ALLOWED_FUNCTIONS = new Set([
  'create-cashfree-order',
  'verify-cashfree-order',
  'cashfree-subscription',
]);

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'authorization, x-client-info, apikey, content-type');

  if (req.method === 'OPTIONS') {
    return res.status(200).send('ok');
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const fnName = String(req.query?.fn || '').trim();
  if (!ALLOWED_FUNCTIONS.has(fnName)) {
    return res.status(400).json({ error: 'Unsupported payment function' });
  }

  try {
    const targetUrl = `${SUPABASE_URL}/functions/v1/${fnName}`;
    const headers = {
      'Content-Type': 'application/json',
    };
    if (req.headers.authorization) headers.Authorization = req.headers.authorization;
    if (req.headers.apikey) headers.apikey = req.headers.apikey;

    const upstream = await fetch(targetUrl, {
      method: 'POST',
      headers,
      body: typeof req.body === 'string' ? req.body : JSON.stringify(req.body || {}),
    });

    const text = await upstream.text();
    res.status(upstream.status);
    try {
      return res.json(JSON.parse(text));
    } catch {
      return res.send(text);
    }
  } catch (err) {
    return res.status(502).json({
      error: err?.message || 'Payment proxy failed to reach Supabase Edge Function',
    });
  }
}
