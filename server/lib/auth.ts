import type { VercelRequest, VercelResponse } from '@vercel/node';

/**
 * Checks the x-app-secret header against APP_SHARED_SECRET. See the note in
 * .env.example: this is a speed bump against casual abuse of the USDA/
 * Instacart API keys this server proxies, not real security — an
 * EXPO_PUBLIC_* value (or anything else bundled into the mobile app) can be
 * extracted by a determined attacker. Returns true if the check passes;
 * otherwise sends the appropriate error response and returns false, so
 * callers can just `if (!requireAppSecret(req, res)) return;`.
 */
export function requireAppSecret(req: VercelRequest, res: VercelResponse): boolean {
  const expected = process.env.APP_SHARED_SECRET;
  if (!expected) {
    // Fail closed: an unset secret on the server should never be treated as
    // "no auth required" in production.
    res.status(500).json({ error: 'Server misconfigured: APP_SHARED_SECRET is not set.' });
    return false;
  }
  const provided = req.headers['x-app-secret'];
  if (provided !== expected) {
    res.status(401).json({ error: 'Unauthorized' });
    return false;
  }
  return true;
}
