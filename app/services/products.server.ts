import { getShopSession } from "../lib/api-auth.server";
import { apiVersion } from "../shopify.server";

const PRODUCTS_QUERY = `#graphql
  query getProducts($first: Int!, $after: String, $query: String) {
    products(first: $first, after: $after, query: $query) {
      edges {
        node {
          id
          title
          handle
          description
          descriptionHtml
          productType
          vendor
          status
          tags
          createdAt
          updatedAt
          publishedAt
          onlineStoreUrl
          totalInventory
          tracksInventory
          priceRange {
            minVariantPrice {
              amount
              currencyCode
            }
            maxVariantPrice {
              amount
              currencyCode
            }
          }
          images(first: 10) {
            edges {
              node {
                id
                url
                altText
                width
                height
              }
            }
          }
          variants(first: 100) {
            edges {
              node {
                id
                title
                sku
                price
                compareAtPrice
                barcode
                inventoryQuantity
                availableForSale
                createdAt
                updatedAt
                selectedOptions {
                  name
                  value
                }
                image {
                  id
                  url
                  altText
                }
                inventoryItem {
                  measurement {
                    weight {
                      unit
                      value
                    }
                  }
                }
              }
            }
          }
          options {
            id
            name
            position
            values
          }
          collections(first: 10) {
            edges {
              node {
                id
                title
                handle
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

const PRODUCT_BY_ID_QUERY = `#graphql
  query getProduct($id: ID!) {
    product(id: $id) {
      id
      title
      handle
      description
      descriptionHtml
      productType
      vendor
      status
      tags
      createdAt
      updatedAt
      publishedAt
      onlineStoreUrl
      totalInventory
      tracksInventory
      priceRange {
        minVariantPrice {
          amount
          currencyCode
        }
        maxVariantPrice {
          amount
          currencyCode
        }
      }
      images(first: 50) {
        edges {
          node {
            id
            url
            altText
            width
            height
          }
        }
      }
      variants(first: 100) {
        edges {
          node {
            id
            title
            sku
            price
            compareAtPrice
            barcode
            inventoryQuantity
            availableForSale
            createdAt
            updatedAt
            selectedOptions {
              name
              value
            }
            image {
              id
              url
              altText
            }
            inventoryItem {
              measurement {
                weight {
                  unit
                  value
                }
              }
            }
          }
        }
      }
      options {
        id
        name
        position
        values
      }
      collections(first: 20) {
        edges {
          node {
            id
            title
            handle
          }
        }
      }
      seo {
        title
        description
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
 * Flatten a variant node: extract weight from inventoryItem.measurement
 */
function flattenVariant(node: any) {
  const { inventoryItem, ...rest } = node;
  const measurement = inventoryItem?.measurement?.weight;
  return {
    ...rest,
    weight: measurement?.value ?? null,
    weightUnit: measurement?.unit ?? null,
  };
}

export async function fetchProducts({ shop, limit = 50, cursor, query }: FetchParams) {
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
        query: PRODUCTS_QUERY,
        variables: { first, after: cursor || null, query: query || null },
      }),
    }
  );

  const json = await response.json();

  if (json.errors) {
    throw new Error(json.errors.map((e: any) => e.message).join(", "));
  }

  const { edges, pageInfo } = json.data.products;

  return {
    data: edges.map((edge: any) => ({
      ...edge.node,
      images: edge.node.images.edges.map((e: any) => e.node),
      variants: edge.node.variants.edges.map((e: any) => flattenVariant(e.node)),
      collections: edge.node.collections.edges.map((e: any) => e.node),
    })),
    pagination: {
      hasNextPage: pageInfo.hasNextPage,
      hasPreviousPage: pageInfo.hasPreviousPage,
      startCursor: pageInfo.startCursor,
      endCursor: pageInfo.endCursor,
    },
    meta: { limit: first },
  };
}

export async function fetchProductById({ shop, id }: { shop: string; id: string }) {
  const session = await getShopSession(shop);
  const shopDomain = session.shop;
  const accessToken = session.accessToken;

  const gid = id.startsWith("gid://") ? id : `gid://shopify/Product/${id}`;

  const response = await fetch(
    `https://${shopDomain}/admin/api/${apiVersion}/graphql.json`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Shopify-Access-Token": accessToken,
      },
      body: JSON.stringify({
        query: PRODUCT_BY_ID_QUERY,
        variables: { id: gid },
      }),
    }
  );

  const json = await response.json();

  if (json.errors) {
    throw new Error(json.errors.map((e: any) => e.message).join(", "));
  }

  if (!json.data.product) {
    return null;
  }

  const product = json.data.product;
  return {
    data: {
      ...product,
      images: product.images.edges.map((e: any) => e.node),
      variants: product.variants.edges.map((e: any) => flattenVariant(e.node)),
      collections: product.collections.edges.map((e: any) => e.node),
    },
  };
}
