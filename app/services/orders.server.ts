import { getShopSession } from "../lib/api-auth.server";
import { apiVersion } from "../shopify.server";

const ORDERS_QUERY = `#graphql
  query getOrders($first: Int!, $after: String, $query: String) {
    orders(first: $first, after: $after, query: $query) {
      edges {
        node {
          id
          name
          email
          phone
          createdAt
          updatedAt
          cancelledAt
          closedAt
          processedAt
          displayFinancialStatus
          displayFulfillmentStatus
          confirmed
          test
          tags
          note
          currencyCode
          totalPriceSet {
            shopMoney {
              amount
              currencyCode
            }
          }
          subtotalPriceSet {
            shopMoney {
              amount
              currencyCode
            }
          }
          totalShippingPriceSet {
            shopMoney {
              amount
              currencyCode
            }
          }
          totalTaxSet {
            shopMoney {
              amount
              currencyCode
            }
          }
          totalDiscountsSet {
            shopMoney {
              amount
              currencyCode
            }
          }
          totalRefundedSet {
            shopMoney {
              amount
              currencyCode
            }
          }
          customer {
            id
            firstName
            lastName
            email
          }
          shippingAddress {
            address1
            address2
            city
            province
            provinceCode
            country
            countryCode
            zip
            phone
            company
            firstName
            lastName
          }
          billingAddress {
            address1
            address2
            city
            province
            provinceCode
            country
            countryCode
            zip
            phone
            company
            firstName
            lastName
          }
          lineItems(first: 50) {
            edges {
              node {
                id
                title
                quantity
                sku
                variantTitle
                vendor
                originalTotalSet {
                  shopMoney {
                    amount
                    currencyCode
                  }
                }
                discountedTotalSet {
                  shopMoney {
                    amount
                    currencyCode
                  }
                }
                variant {
                  id
                  title
                  sku
                  price
                }
                product {
                  id
                  title
                  handle
                }
              }
            }
          }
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
`;

const ORDER_BY_ID_QUERY = `#graphql
  query getOrder($id: ID!) {
    order(id: $id) {
      id
      name
      email
      phone
      createdAt
      updatedAt
      cancelledAt
      closedAt
      processedAt
      displayFinancialStatus
      displayFulfillmentStatus
      confirmed
      test
      tags
      note
      currencyCode
      totalPriceSet {
        shopMoney {
          amount
          currencyCode
        }
      }
      subtotalPriceSet {
        shopMoney {
          amount
          currencyCode
        }
      }
      totalShippingPriceSet {
        shopMoney {
          amount
          currencyCode
        }
      }
      totalTaxSet {
        shopMoney {
          amount
          currencyCode
        }
      }
      totalDiscountsSet {
        shopMoney {
          amount
          currencyCode
        }
      }
      totalRefundedSet {
        shopMoney {
          amount
          currencyCode
        }
      }
      customer {
        id
        firstName
        lastName
        email
        phone
      }
      shippingAddress {
        address1
        address2
        city
        province
        provinceCode
        country
        countryCode
        zip
        phone
        company
        firstName
        lastName
      }
      billingAddress {
        address1
        address2
        city
        province
        provinceCode
        country
        countryCode
        zip
        phone
        company
        firstName
        lastName
      }
      lineItems(first: 100) {
        edges {
          node {
            id
            title
            quantity
            sku
            variantTitle
            vendor
            originalTotalSet {
              shopMoney {
                amount
                currencyCode
              }
            }
            discountedTotalSet {
              shopMoney {
                amount
                currencyCode
              }
            }
            variant {
              id
              title
              sku
              price
            }
            product {
              id
              title
              handle
            }
          }
        }
      }
      fulfillments {
        id
        status
        createdAt
        updatedAt
        trackingInfo {
          number
          url
          company
        }
      }
      refunds {
        id
        createdAt
        note
        totalRefundedSet {
          shopMoney {
            amount
            currencyCode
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
  query?: string;
}

export async function fetchOrders({ shop, limit = 50, cursor, query }: FetchParams) {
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
        query: ORDERS_QUERY,
        variables: { first, after: cursor || null, query: query || null },
      }),
    }
  );

  const json = await response.json();

  if (json.errors) {
    throw new Error(json.errors.map((e: any) => e.message).join(", "));
  }

  const { edges, pageInfo } = json.data.orders;

  return {
    data: edges.map((edge: any) => edge.node),
    pagination: {
      hasNextPage: pageInfo.hasNextPage,
      hasPreviousPage: pageInfo.hasPreviousPage,
      startCursor: pageInfo.startCursor,
      endCursor: pageInfo.endCursor,
    },
    meta: { limit: first },
  };
}

export async function fetchOrderById({ shop, id }: { shop: string; id: string }) {
  const session = await getShopSession(shop);
  const shopDomain = session.shop;
  const accessToken = session.accessToken;

  const gid = id.startsWith("gid://") ? id : `gid://shopify/Order/${id}`;

  const response = await fetch(
    `https://${shopDomain}/admin/api/${apiVersion}/graphql.json`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Shopify-Access-Token": accessToken,
      },
      body: JSON.stringify({
        query: ORDER_BY_ID_QUERY,
        variables: { id: gid },
      }),
    }
  );

  const json = await response.json();

  if (json.errors) {
    throw new Error(json.errors.map((e: any) => e.message).join(", "));
  }

  if (!json.data.order) {
    return null;
  }

  return { data: json.data.order };
}
