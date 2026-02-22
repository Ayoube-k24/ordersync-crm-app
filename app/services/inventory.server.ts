import { getShopSession } from "../lib/api-auth.server";
import { apiVersion } from "../shopify.server";

const INVENTORY_LEVELS_QUERY = `#graphql
  query getInventoryLevels($first: Int!, $after: String) {
    locations(first: 10) {
      edges {
        node {
          id
          name
          isActive
          address {
            address1
            address2
            city
            province
            provinceCode
            country
            countryCode
            zip
            phone
          }
          inventoryLevels(first: $first, after: $after) {
            edges {
              node {
                id
                quantities(names: ["available", "committed", "on_hand"]) {
                  name
                  quantity
                }
                item {
                  id
                  sku
                  tracked
                  variant {
                    id
                    title
                    sku
                    price
                    product {
                      id
                      title
                      handle
                    }
                  }
                }
                updatedAt
              }
              cursor
            }
            pageInfo {
              hasNextPage
              hasPreviousPage
              startCursor
              endCursor
            }
          }
        }
      }
    }
  }
`;

const LOCATIONS_QUERY = `#graphql
  query getLocations {
    locations(first: 50) {
      edges {
        node {
          id
          name
          isActive
          fulfillsOnlineOrders
          address {
            address1
            address2
            city
            province
            provinceCode
            country
            countryCode
            zip
            phone
          }
        }
      }
    }
  }
`;

interface FetchParams {
  shop: string;
  limit?: number;
  cursor?: string;
  locationId?: string;
}

/**
 * Flatten inventory level: extract "available" from quantities array for backward compat.
 */
function flattenInventoryLevel(node: any) {
  const { quantities, ...rest } = node;
  const availableQty = quantities?.find((q: any) => q.name === "available");
  const committedQty = quantities?.find((q: any) => q.name === "committed");
  const onHandQty = quantities?.find((q: any) => q.name === "on_hand");
  return {
    ...rest,
    available: availableQty?.quantity ?? 0,
    committed: committedQty?.quantity ?? 0,
    onHand: onHandQty?.quantity ?? 0,
    quantities: quantities ?? [],
  };
}

export async function fetchInventoryLevels({ shop, limit = 50, cursor }: FetchParams) {
  const session = await getShopSession(shop);
  const shopDomain = session.shop;
  const accessToken = session.accessToken;

  const first = Math.min(Math.max(limit, 1), 250);

  const response = await fetch(
    `https://${shopDomain}/admin/api/${apiVersion}/graphql.json`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Shopify-Access-Token": accessToken,
      },
      body: JSON.stringify({
        query: INVENTORY_LEVELS_QUERY,
        variables: { first, after: cursor || null },
      }),
    }
  );

  const json = await response.json();

  if (json.errors) {
    throw new Error(json.errors.map((e: any) => e.message).join(", "));
  }

  const locations = json.data.locations.edges.map((locEdge: any) => {
    const loc = locEdge.node;
    const levels = loc.inventoryLevels.edges.map((e: any) => flattenInventoryLevel(e.node));
    const pageInfo = loc.inventoryLevels.pageInfo;

    return {
      location: {
        id: loc.id,
        name: loc.name,
        isActive: loc.isActive,
        address: loc.address,
      },
      inventoryLevels: levels,
      pagination: {
        hasNextPage: pageInfo.hasNextPage,
        hasPreviousPage: pageInfo.hasPreviousPage,
        startCursor: pageInfo.startCursor,
        endCursor: pageInfo.endCursor,
      },
    };
  });

  return {
    data: locations,
    meta: { limit: first },
  };
}

export async function fetchLocations({ shop }: { shop: string }) {
  const session = await getShopSession(shop);
  const shopDomain = session.shop;
  const accessToken = session.accessToken;

  const response = await fetch(
    `https://${shopDomain}/admin/api/${apiVersion}/graphql.json`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Shopify-Access-Token": accessToken,
      },
      body: JSON.stringify({
        query: LOCATIONS_QUERY,
      }),
    }
  );

  const json = await response.json();

  if (json.errors) {
    throw new Error(json.errors.map((e: any) => e.message).join(", "));
  }

  return {
    data: json.data.locations.edges.map((e: any) => e.node),
  };
}
