// USDA FoodData Central nutrient IDs for the four macros we care about.
// Reference: https://fdc.nal.usda.gov/api-guide.html
const NUTRIENT_ID = {
  calories: 1008, // Energy (kcal)
  protein_g: 1003, // Protein
  fat_g: 1004, // Total lipid (fat)
  carbs_g: 1005, // Carbohydrate, by difference
};

export interface NutrientsPer100g {
  calories: number;
  protein_g: number;
  fat_g: number;
  carbs_g: number;
}

interface UsdaFoodNutrient {
  nutrientId: number;
  value: number;
}

interface UsdaSearchResponse {
  foods?: { foodNutrients: UsdaFoodNutrient[] }[];
}

/**
 * Looks up an ingredient by free-text name against USDA's Foundation and SR
 * Legacy datasets (raw/whole-food data, not branded products — better
 * matches for recipe ingredients like "chicken breast" or "brown rice" than
 * a specific branded product would be) and returns per-100g macros for the
 * best match. Returns null if nothing matched or the API call failed —
 * callers should skip that ingredient's contribution to the total rather
 * than guess.
 */
export async function lookupNutrientsPer100g(
  ingredientName: string,
  apiKey: string
): Promise<NutrientsPer100g | null> {
  const url = new URL('https://api.nal.usda.gov/fdc/v1/foods/search');
  url.searchParams.set('api_key', apiKey);
  url.searchParams.set('query', ingredientName);
  url.searchParams.set('dataType', 'Foundation,SR Legacy');
  url.searchParams.set('pageSize', '1');

  // Everything below — including response.json() and reading foodNutrients —
  // stays inside this try/catch. A non-JSON response, a food record missing
  // foodNutrients, or any other unexpected shape should skip this one
  // ingredient (return null), not throw and take down the whole /estimate
  // request over a single bad USDA match.
  try {
    const response = await fetch(url.toString());
    if (!response.ok) return null;

    const data = (await response.json()) as UsdaSearchResponse;
    const food = data.foods?.[0];
    if (!food || !Array.isArray(food.foodNutrients)) return null;

    const byId = new Map(food.foodNutrients.map((n) => [n.nutrientId, n.value]));
    // If none of the four macros we care about are present, this match is
    // useless — treat it the same as "no match" rather than returning all
    // zeros, which would silently understate the estimate.
    if (
      !byId.has(NUTRIENT_ID.calories) &&
      !byId.has(NUTRIENT_ID.protein_g) &&
      !byId.has(NUTRIENT_ID.fat_g) &&
      !byId.has(NUTRIENT_ID.carbs_g)
    ) {
      return null;
    }

    return {
      calories: byId.get(NUTRIENT_ID.calories) ?? 0,
      protein_g: byId.get(NUTRIENT_ID.protein_g) ?? 0,
      fat_g: byId.get(NUTRIENT_ID.fat_g) ?? 0,
      carbs_g: byId.get(NUTRIENT_ID.carbs_g) ?? 0,
    };
  } catch {
    // Network error, JSON parse error, or unexpected response shape — skip
    // this ingredient, don't fail the whole estimate.
    return null;
  }
}
