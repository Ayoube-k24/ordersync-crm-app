import { getShopSession } from "../lib/api-auth.server";
import { apiVersion } from "../shopify.server";

const SHOP_QUERY = `#graphql
  query getShop {
    shop {
      id
      name
      email
      url
      myshopifyDomain
      primaryDomain {
        url
        host
      }
      plan {
        displayName
        partnerDevelopment
        shopifyPlus
      }
      currencyCode
      weightUnit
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
      }
      timezoneOffset
      ianaTimezone
      unitSystem
      currencyFormats {
        moneyFormat
        moneyWithCurrencyFormat
      }
      createdAt
      updatedAt
    }
  }
`;

export async function fetchShopInfo({ shop }: { shop: string }) {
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
        query: SHOP_QUERY,
      }),
    }
  );

  const json = await response.json();

  if (json.errors) {
    throw new Error(json.errors.map((e: any) => e.message).join(", "));
  }

  return { data: json.data.shop };
}
