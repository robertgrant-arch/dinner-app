import type { VercelRequest, VercelResponse } from '@vercel/node';

import { requireAppSecret } from '../../lib/auth';
import { lookupNutrientsPer100g } from '../../lib/usda';
import { toGrams } from '../../lib/units';

interface IngredientInput {
  name: string;
  quantity: number | null;
  unit: string | null;
}

interface EstimateRequestBody {
  ingredients: IngredientInput[];
  servings: number;
}

interface EstimateResponseBody {
  calories: number | null;
  protein_g: number | null;
  carbs_g: number | null;
  fat_g: number | null;
  // Ingredients we couldn't confidently estimate (no USDA match, or an
  // unrecognized/missing unit) — surfaced so the app can tell the user
  // "we skipped X, Y" instead of silently under-counting.
  skippedIngredients: string[];
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  if (!requireAppSecret(req, res)) return;

  const apiKey = process.env.USDA_API_KEY;
  if (!apiKey) {
    res.status(500).json({ error: 'Server misconfigured: USDA_API_KEY is not set.' });
    return;
  }

  const body = req.body as EstimateRequestBody | undefined;
  if (!body || !Array.isArray(body.ingredients) || body.ingredients.length === 0) {
    res.status(400).json({ error: 'Request must include a non-empty ingredients array.' });
    return;
  }
  // Per-item shape validation — the client is trusted, but this endpoint is
  // reachable by anyone with the shared secret, and a malformed/missing
  // `name` would otherwise reach the USDA fetch URL or throw deep inside
  // Promise.all below.
  const invalidIngredient = body.ingredients.find(
    (ingredient) =>
      !ingredient || typeof ingredient.name !== 'string' || ingredient.name.trim().length === 0
  );
  if (invalidIngredient) {
    res.status(400).json({ error: 'Each ingredient must include a non-empty name.' });
    return;
  }
  const servings = Number.isFinite(body.servings) && body.servings > 0 ? body.servings : 1;

  const totals = { calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0 };
  const skippedIngredients: string[] = [];

  try {
    // One USDA lookup per ingredient, run concurrently — a typical meal has
    // maybe 5-10 ingredients, well within USDA's free-tier rate limit even if
    // several household members hit "Estimate" around the same time.
    const results = await Promise.all(
      body.ingredients.map(async (ingredient) => {
        const grams = toGrams(ingredient.quantity, ingredient.unit);
        if (grams === null) {
          return { ingredient, grams: null, nutrients: null };
        }
        const nutrients = await lookupNutrientsPer100g(ingredient.name, apiKey);
        return { ingredient, grams, nutrients };
      })
    );

    for (const { ingredient, grams, nutrients } of results) {
      if (grams === null || !nutrients) {
        skippedIngredients.push(ingredient.name);
        continue;
      }
      const scale = grams / 100;
      totals.calories += nutrients.calories * scale;
      totals.protein_g += nutrients.protein_g * scale;
      totals.carbs_g += nutrients.carbs_g * scale;
      totals.fat_g += nutrients.fat_g * scale;
    }

    const estimatedCount = body.ingredients.length - skippedIngredients.length;
    const response: EstimateResponseBody = {
      calories: estimatedCount > 0 ? Math.round(totals.calories / servings) : null,
      protein_g: estimatedCount > 0 ? Math.round(totals.protein_g / servings) : null,
      carbs_g: estimatedCount > 0 ? Math.round(totals.carbs_g / servings) : null,
      fat_g: estimatedCount > 0 ? Math.round(totals.fat_g / servings) : null,
      skippedIngredients,
    };

    res.status(200).json(response);
  } catch (err) {
    // toGrams/lookupNutrientsPer100g are defensive already, but this is a
    // last-resort guard so an unexpected error never leaks a stack trace to
    // the client — just a generic 500.
    console.error('[api/macros/estimate] unexpected error', err);
    res.status(500).json({ error: 'Could not estimate macros right now.' });
  }
}
