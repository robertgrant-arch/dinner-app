import { env } from '@/lib/env';

export interface EstimateIngredientInput {
  name: string;
  quantity: number | null;
  unit: string | null;
}

export interface MacroEstimate {
  calories: number | null;
  protein_g: number | null;
  carbs_g: number | null;
  fat_g: number | null;
  // Ingredients the server couldn't confidently estimate (no USDA match, or
  // an unrecognized/missing unit) — show these so the estimate doesn't read
  // as more complete than it is.
  skippedIngredients: string[];
}

/**
 * Calls the Vercel API's USDA-backed macro estimator (build guide step 7).
 * Returns a *per-serving* estimate — the caller still owns saving it via
 * `upsertMacros`, this only fetches the numbers to pre-fill the form.
 */
export async function estimateMacros(
  ingredients: EstimateIngredientInput[],
  servings: number
): Promise<MacroEstimate> {
  const response = await fetch(`${env.apiBaseUrl}/api/macros/estimate`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-app-secret': env.appSharedSecret,
    },
    body: JSON.stringify({ ingredients, servings }),
  });

  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const message =
      body && typeof body === 'object' && 'error' in body
        ? String((body as { error: unknown }).error)
        : `Estimate request failed (${response.status}).`;
    throw new Error(message);
  }

  return (await response.json()) as MacroEstimate;
}
