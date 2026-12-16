import { GoogleGenAI } from '@google/genai';

export default async (req) => {
  const rawKey =
    (typeof Netlify !== 'undefined' && Netlify.env ? Netlify.env.get('GEMINI_API_KEY') : '') ||
    process.env.GEMINI_API_KEY ||
    '';
  const apiKey = rawKey.trim().replace(/^["']|["']$/g, '').trim();
  const baseUrl =
    (typeof Netlify !== 'undefined' && Netlify.env
      ? Netlify.env.get('GOOGLE_GEMINI_BASE_URL')
      : '') ||
    process.env.GOOGLE_GEMINI_BASE_URL ||
    '';

  if (req.method === 'GET') {
    return Response.json({
      configured: Boolean(apiKey),
      gateway: Boolean(baseUrl),
    });
  }

  if (req.method !== 'POST') {
    return Response.json({ error: 'Method not allowed' }, { status: 405 });
  }

  if (!apiKey) {
    return Response.json(
      { error: 'GEMINI_API_KEY environment variable not configured on Netlify.' },
      { status: 503 }
    );
  }

  let body;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: 'Invalid JSON request body' }, { status: 400 });
  }

  const model = typeof body?.model === 'string' ? body.model.trim() : '';
  const payload = body?.payload;

  if (!model || !/^[a-zA-Z0-9._-]+$/.test(model) || !payload || typeof payload !== 'object') {
    return Response.json({ error: 'Invalid model or payload' }, { status: 400 });
  }

  try {
    // Official @google/genai SDK: use Gateway defaults when GOOGLE_GEMINI_BASE_URL is set, otherwise v1beta for preview/latest models
    const genAI = new GoogleGenAI(baseUrl ? {} : { apiKey, apiVersion: 'v1beta' });
    const config = {
      ...(payload.generationConfig || {}),
      ...(payload.systemInstruction ? { systemInstruction: payload.systemInstruction } : {}),
    };

    const result = await genAI.models.generateContent({
      model,
      contents: payload.contents,
      ...(Object.keys(config).length > 0 ? { config } : {}),
    });

    const candidates =
      Array.isArray(result?.candidates) && result.candidates.length > 0
        ? result.candidates
        : [{ content: { parts: [{ text: result?.text || '' }] } }];

    return Response.json({ candidates });
  } catch (err) {
    const status = typeof err?.status === 'number' ? err.status : 502;
    const message = err instanceof Error ? err.message : 'Upstream Gemini request failed';
    return Response.json({ error: { code: status, message } }, { status });
  }
};
