import type { VercelRequest, VercelResponse } from '@vercel/node';

import { requireAppSecret } from '../../lib/auth';
import {
  createShoppingListLink,
  InstacartApiError,
  type InstacartLineItemInput,
} from '../../lib/instacart';

interface CreateListRequestBody {
  title: string;
  items: InstacartLineItemInput[];
  partnerLinkbackUrl?: string;
}

interface CreateListResponseBody {
  url: string;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  if (!requireAppSecret(req, res)) return;

  const apiKey = process.env.INSTACART_API_KEY;
  if (!apiKey) {
    res.status(500).json({ error: 'Server misconfigured: INSTACART_API_KEY is not set.' });
    return;
  }
  // Defaults to development on purpose (see server/.env.example) — an unset
  // or typo'd env var should never silently fall through to production.
  const environment =
    process.env.INSTACART_ENVIRONMENT === 'production' ? 'production' : 'development';

  const body = req.body as CreateListRequestBody | undefined;
  if (!body || typeof body.title !== 'string' || !body.title.trim()) {
    res.status(400).json({ error: 'Request must include a non-empty title.' });
    return;
  }
  if (!Array.isArray(body.items) || body.items.length === 0) {
    res.status(400).json({ error: 'Request must include a non-empty items array.' });
    return;
  }
  const invalidItem = body.items.find(
    (item) => !item || typeof item.name !== 'string' || item.name.trim().length === 0
  );
  if (invalidItem) {
    res.status(400).json({ error: 'Each item must include a non-empty name.' });
    return;
  }

  try {
    const url = await createShoppingListLink(
      {
        title: body.title.trim(),
        items: body.items,
        partnerLinkbackUrl:
          typeof body.partnerLinkbackUrl === 'string' ? body.partnerLinkbackUrl : undefined,
      },
      apiKey,
      environment
    );
    const response: CreateListResponseBody = { url };
    res.status(200).json(response);
  } catch (err) {
    console.error('[api/instacart/create-list] unexpected error', err);
    if (err instanceof InstacartApiError) {
      if (err.status === 401 || err.status === 403) {
        // The app's own INSTACART_API_KEY is invalid/expired — a server
        // misconfiguration to fix in Vercel env vars, not something the
        // user did wrong or can retry their way out of.
        res.status(500).json({ error: 'Server misconfigured: Instacart credentials rejected.' });
        return;
      }
      if (err.status === 429) {
        res
          .status(503)
          .json({ error: 'Instacart is temporarily rate-limiting requests — try again shortly.' });
        return;
      }
    }
    res.status(502).json({ error: 'Could not create the Instacart list right now.' });
  }
}
