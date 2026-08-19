import { env } from '@/lib/env';
import type { GroceryItem } from '@/lib/grocery-merge';

/**
 * Calls the Vercel API's Instacart handoff (build guide step 9), which
 * creates an Instacart-hosted "shopping list" page pre-filled with the
 * given items and returns its URL. Only pass items the household still
 * needs to buy — checked-off (have_at_home) items should be filtered out
 * by the caller before this is called.
 */
export async function createInstacartList(title: string, items: GroceryItem[]): Promise<string> {
  const response = await fetch(`${env.apiBaseUrl}/api/instacart/create-list`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-app-secret': env.appSharedSecret,
    },
    body: JSON.stringify({
      title,
      items: items.map((item) => ({
        name: item.name,
        quantity: item.quantity,
        unit: item.unit,
      })),
    }),
  });

  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const message =
      body && typeof body === 'object' && 'error' in body
        ? String((body as { error: unknown }).error)
        : `Instacart request failed (${response.status}).`;
    throw new Error(message);
  }

  const data = (await response.json()) as { url: string };
  return data.url;
}
