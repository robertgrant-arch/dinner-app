// Instacart Developer Platform (IDP) — "Create shopping list page" endpoint.
// Docs: https://docs.instacart.com/developer_platform_api/api/products/create_shopping_list_page
// Confirmed request/response shape as of the build guide's research pass;
// re-check the docs link above if Instacart changes this API, since there's
// no generated SDK/types package to catch a breaking change at build time.

const BASE_URL = {
  development: 'https://connect.dev.instacart.tools',
  production: 'https://connect.instacart.com',
} as const;

export interface InstacartLineItemInput {
  name: string;
  quantity: number | null;
  unit: string | null;
}

export interface CreateShoppingListInput {
  title: string;
  items: InstacartLineItemInput[];
  // Shown on the Instacart-hosted page as a "back to <partner>" link — not
  // required, but a nice touch once the app has a real public URL/deep link.
  partnerLinkbackUrl?: string;
}

interface ProductsLinkResponse {
  products_link_url: string;
}

/**
 * Carries the upstream HTTP status so callers (create-list.ts) can return a
 * more useful response than a single generic "something went wrong" for
 * every failure mode — a bad/expired API key (401/403) is a server
 * misconfiguration the app owner needs to fix, while a rate limit (429) is
 * transient and worth telling the user to just try again shortly.
 */
export class InstacartApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'InstacartApiError';
    this.status = status;
  }
}

/**
 * Creates an Instacart-hosted "shopping list" page pre-filled with the
 * given items and returns its URL. The user opens that URL (in-app browser
 * or system browser), picks a store, Instacart auto-matches each line item
 * to that store's catalog, and the user reviews/adjusts before checking
 * out — Instacart handles all matching, substitution, pricing, and
 * checkout; this API only gets the user to that pre-filled starting point.
 */
export async function createShoppingListLink(
  input: CreateShoppingListInput,
  apiKey: string,
  environment: 'development' | 'production'
): Promise<string> {
  const url = `${BASE_URL[environment]}/idp/v1/products/products_link`;

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      title: input.title,
      link_type: 'shopping_list',
      line_items: input.items.map((item) => ({
        name: item.name,
        // Instacart defaults quantity to 1.0 and unit to "each" when
        // omitted — matches this app's own "no quantity logged" case
        // (an ingredient added with no amount, e.g. "salt to taste").
        ...(item.quantity !== null ? { quantity: item.quantity } : {}),
        ...(item.unit ? { unit: item.unit } : {}),
      })),
      ...(input.partnerLinkbackUrl
        ? { landing_page_configuration: { partner_linkback_url: input.partnerLinkbackUrl } }
        : {}),
    }),
  });

  if (!response.ok) {
    const bodyText = await response.text().catch(() => '');
    throw new InstacartApiError(
      response.status,
      `Instacart API error (${response.status}): ${bodyText || response.statusText}`
    );
  }

  const data = (await response.json()) as ProductsLinkResponse;
  if (!data.products_link_url) {
    throw new InstacartApiError(502, 'Instacart API response was missing products_link_url.');
  }
  return data.products_link_url;
}
