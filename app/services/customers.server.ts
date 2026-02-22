import { getShopSession } from "../lib/api-auth.server";
import { apiVersion } from "../shopify.server";

const CUSTOMERS_QUERY = `#graphql
  query getCustomers($first: Int!, $after: String, $query: String) {
    customers(first: $first, after: $after, query: $query) {
      edges {
        node {
          id
          firstName
          lastName
          email
          phone
          state
          note
          verifiedEmail
          taxExempt
          tags
          createdAt
          updatedAt
          numberOfOrders
          amountSpent {
            amount
            currencyCode
          }
          defaultAddress {
            id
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
          }
          addresses {
            id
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

const CUSTOMER_BY_ID_QUERY = `#graphql
  query getCustomer($id: ID!) {
    customer(id: $id) {
      id
      firstName
      lastName
      email
      phone
      state
      note
      verifiedEmail
      taxExempt
      tags
      createdAt
      updatedAt
      numberOfOrders
      amountSpent {
        amount
        currencyCode
      }
      defaultAddress {
        id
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
      }
      addresses {
        id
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
      }
      orders(first: 10) {
        edges {
          node {
            id
            name
            totalPriceSet {
              shopMoney {
                amount
                currencyCode
              }
            }
            createdAt
            displayFinancialStatus
            displayFulfillmentStatus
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

/**
 * Flatten customer node: convert amountSpent object to simple totalSpent string,
 * and numberOfOrders to ordersCount for backward compatibility.
 */
function flattenCustomer(node: any) {
  const { amountSpent, numberOfOrders, ...rest } = node;
  return {
    ...rest,
    ordersCount: numberOfOrders ?? 0,
    totalSpent: amountSpent ? `${amountSpent.amount} ${amountSpent.currencyCode}` : "0.00",
    amountSpent: amountSpent ?? null,
  };
}

export async function fetchCustomers({ shop, limit = 50, cursor, query }: FetchParams) {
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
        query: CUSTOMERS_QUERY,
        variables: { first, after: cursor || null, query: query || null },
      }),
    }
  );

  const json = await response.json();

  if (json.errors) {
    throw new Error(json.errors.map((e: any) => e.message).join(", "));
  }

  const { edges, pageInfo } = json.data.customers;

  return {
    data: edges.map((edge: any) => flattenCustomer(edge.node)),
    pagination: {
      hasNextPage: pageInfo.hasNextPage,
      hasPreviousPage: pageInfo.hasPreviousPage,
      startCursor: pageInfo.startCursor,
      endCursor: pageInfo.endCursor,
    },
    meta: { limit: first },
  };
}

export async function fetchCustomerById({ shop, id }: { shop: string; id: string }) {
  const session = await getShopSession(shop);
  const shopDomain = session.shop;
  const accessToken = session.accessToken;

  // Support both raw ID and GID format
  const gid = id.startsWith("gid://") ? id : `gid://shopify/Customer/${id}`;

  const response = await fetch(
    `https://${shopDomain}/admin/api/${apiVersion}/graphql.json`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Shopify-Access-Token": accessToken,
      },
      body: JSON.stringify({
        query: CUSTOMER_BY_ID_QUERY,
        variables: { id: gid },
      }),
    }
  );

  const json = await response.json();

  if (json.errors) {
    throw new Error(json.errors.map((e: any) => e.message).join(", "));
  }

  if (!json.data.customer) {
    return null;
  }

  return { data: flattenCustomer(json.data.customer) };
}
