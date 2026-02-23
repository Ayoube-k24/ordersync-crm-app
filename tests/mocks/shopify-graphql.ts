/**
 * Mock Shopify GraphQL API responses for testing services.
 */

// ── Shop ───────────────────────────────────────────────────
export const MOCK_SHOP_RESPONSE = {
  data: {
    shop: {
      id: "gid://shopify/Shop/1",
      name: "Test Store",
      email: "owner@test-shop.com",
      url: "https://test-shop.myshopify.com",
      myshopifyDomain: "test-shop.myshopify.com",
      primaryDomain: { url: "https://test-shop.com", host: "test-shop.com" },
      plan: { displayName: "Development", partnerDevelopment: true, shopifyPlus: false },
      currencyCode: "USD",
      weightUnit: "KILOGRAMS",
      billingAddress: {
        address1: "123 Test St",
        address2: null,
        city: "Test City",
        province: "TC",
        provinceCode: "TC",
        country: "US",
        countryCode: "US",
        zip: "12345",
        phone: "+1234567890",
        company: "Test Corp",
      },
      timezoneOffset: "-05:00",
      ianaTimezone: "America/New_York",
      unitSystem: "METRIC_SYSTEM",
      currencyFormats: {
        moneyFormat: "${{amount}}",
        moneyWithCurrencyFormat: "${{amount}} USD",
      },
      createdAt: "2024-01-01T00:00:00Z",
      updatedAt: "2025-01-01T00:00:00Z",
    },
  },
};

// ── Customers ──────────────────────────────────────────────
export const MOCK_CUSTOMERS_RESPONSE = {
  data: {
    customers: {
      edges: [
        {
          node: {
            id: "gid://shopify/Customer/1001",
            firstName: "John",
            lastName: "Doe",
            email: "john@example.com",
            phone: "+1234567890",
            state: "ENABLED",
            note: null,
            verifiedEmail: true,
            taxExempt: false,
            tags: ["vip"],
            createdAt: "2024-06-01T00:00:00Z",
            updatedAt: "2025-01-01T00:00:00Z",
            numberOfOrders: "5",
            amountSpent: { amount: "450.00", currencyCode: "USD" },
            defaultAddress: {
              id: "gid://shopify/MailingAddress/100",
              address1: "123 Main St",
              address2: null,
              city: "New York",
              province: "NY",
              provinceCode: "NY",
              country: "United States",
              countryCode: "US",
              zip: "10001",
              phone: "+1234567890",
              company: null,
            },
            addresses: [],
          },
          cursor: "cursor_c1",
        },
      ],
      pageInfo: {
        hasNextPage: false,
        hasPreviousPage: false,
        startCursor: "cursor_c1",
        endCursor: "cursor_c1",
      },
    },
  },
};

export const MOCK_CUSTOMER_BY_ID_RESPONSE = {
  data: {
    customer: {
      ...MOCK_CUSTOMERS_RESPONSE.data.customers.edges[0].node,
      orders: {
        edges: [
          {
            node: {
              id: "gid://shopify/Order/2001",
              name: "#1001",
              totalPriceSet: { shopMoney: { amount: "99.00", currencyCode: "USD" } },
              createdAt: "2025-01-15T00:00:00Z",
              displayFinancialStatus: "PAID",
              displayFulfillmentStatus: "FULFILLED",
            },
          },
        ],
      },
    },
  },
};

// ── Orders ─────────────────────────────────────────────────
export const MOCK_ORDERS_RESPONSE = {
  data: {
    orders: {
      edges: [
        {
          node: {
            id: "gid://shopify/Order/2001",
            name: "#1001",
            email: "john@example.com",
            phone: "+1234567890",
            createdAt: "2025-01-15T00:00:00Z",
            updatedAt: "2025-01-16T00:00:00Z",
            cancelledAt: null,
            closedAt: null,
            processedAt: "2025-01-15T00:00:01Z",
            displayFinancialStatus: "PAID",
            displayFulfillmentStatus: "FULFILLED",
            confirmed: true,
            test: false,
            tags: [],
            note: null,
            currencyCode: "USD",
            totalPriceSet: { shopMoney: { amount: "99.00", currencyCode: "USD" } },
            subtotalPriceSet: { shopMoney: { amount: "89.00", currencyCode: "USD" } },
            totalShippingPriceSet: { shopMoney: { amount: "10.00", currencyCode: "USD" } },
            totalTaxSet: { shopMoney: { amount: "0.00", currencyCode: "USD" } },
            totalDiscountsSet: { shopMoney: { amount: "0.00", currencyCode: "USD" } },
            totalRefundedSet: { shopMoney: { amount: "0.00", currencyCode: "USD" } },
            customer: { id: "gid://shopify/Customer/1001", firstName: "John", lastName: "Doe", email: "john@example.com" },
            shippingAddress: {
              address1: "123 Main St", address2: null, city: "New York", province: "NY",
              provinceCode: "NY", country: "United States", countryCode: "US",
              zip: "10001", phone: "+1234567890", company: null, firstName: "John", lastName: "Doe",
            },
            billingAddress: {
              address1: "123 Main St", address2: null, city: "New York", province: "NY",
              provinceCode: "NY", country: "United States", countryCode: "US",
              zip: "10001", phone: "+1234567890", company: null, firstName: "John", lastName: "Doe",
            },
            lineItems: {
              edges: [
                {
                  node: {
                    id: "gid://shopify/LineItem/3001",
                    title: "T-Shirt",
                    quantity: 1,
                    sku: "TSH-001",
                    variantTitle: "Medium / Blue",
                    vendor: "TestVendor",
                    originalTotalSet: { shopMoney: { amount: "89.00", currencyCode: "USD" } },
                    discountedTotalSet: { shopMoney: { amount: "89.00", currencyCode: "USD" } },
                    variant: { id: "gid://shopify/ProductVariant/4001", title: "Medium / Blue", sku: "TSH-001", price: "89.00" },
                    product: { id: "gid://shopify/Product/5001", title: "T-Shirt", handle: "t-shirt" },
                  },
                },
              ],
            },
          },
          cursor: "cursor_o1",
        },
      ],
      pageInfo: {
        hasNextPage: false,
        hasPreviousPage: false,
        startCursor: "cursor_o1",
        endCursor: "cursor_o1",
      },
    },
  },
};

export const MOCK_ORDER_BY_ID_RESPONSE = {
  data: {
    order: {
      ...MOCK_ORDERS_RESPONSE.data.orders.edges[0].node,
      fulfillments: [
        {
          id: "gid://shopify/Fulfillment/6001",
          status: "SUCCESS",
          createdAt: "2025-01-16T00:00:00Z",
          updatedAt: "2025-01-16T00:00:00Z",
          trackingInfo: [{ number: "1Z999AA10123456784", url: "https://track.example.com/1Z999AA10123456784", company: "UPS" }],
        },
      ],
      refunds: [],
    },
  },
};

// ── Products ───────────────────────────────────────────────
export const MOCK_PRODUCTS_RESPONSE = {
  data: {
    products: {
      edges: [
        {
          node: {
            id: "gid://shopify/Product/5001",
            title: "T-Shirt",
            handle: "t-shirt",
            description: "A nice t-shirt",
            descriptionHtml: "<p>A nice t-shirt</p>",
            productType: "Apparel",
            vendor: "TestVendor",
            status: "ACTIVE",
            tags: ["clothing", "summer"],
            createdAt: "2024-06-01T00:00:00Z",
            updatedAt: "2025-01-01T00:00:00Z",
            publishedAt: "2024-06-01T00:00:00Z",
            onlineStoreUrl: "https://test-shop.com/products/t-shirt",
            totalInventory: 50,
            tracksInventory: true,
            priceRange: {
              minVariantPrice: { amount: "29.00", currencyCode: "USD" },
              maxVariantPrice: { amount: "39.00", currencyCode: "USD" },
            },
            images: { edges: [{ node: { id: "gid://shopify/ProductImage/7001", url: "https://cdn.shopify.com/img.jpg", altText: "T-shirt front", width: 800, height: 800 } }] },
            variants: {
              edges: [
                {
                  node: {
                    id: "gid://shopify/ProductVariant/4001",
                    title: "Medium / Blue",
                    sku: "TSH-001",
                    price: "29.00",
                    compareAtPrice: "39.00",
                    barcode: "1234567890",
                    inventoryQuantity: 25,
                    availableForSale: true,
                    createdAt: "2024-06-01T00:00:00Z",
                    updatedAt: "2025-01-01T00:00:00Z",
                    selectedOptions: [{ name: "Size", value: "Medium" }, { name: "Color", value: "Blue" }],
                    image: { id: "gid://shopify/ProductImage/7001", url: "https://cdn.shopify.com/img.jpg", altText: "T-shirt front" },
                    inventoryItem: { measurement: { weight: { unit: "KILOGRAMS", value: 0.3 } } },
                  },
                },
              ],
            },
            options: [
              { id: "gid://shopify/ProductOption/8001", name: "Size", position: 1, values: ["Small", "Medium", "Large"] },
              { id: "gid://shopify/ProductOption/8002", name: "Color", position: 2, values: ["Blue", "Red"] },
            ],
            collections: { edges: [{ node: { id: "gid://shopify/Collection/9001", title: "Summer Collection", handle: "summer" } }] },
          },
          cursor: "cursor_p1",
        },
      ],
      pageInfo: {
        hasNextPage: false,
        hasPreviousPage: false,
        startCursor: "cursor_p1",
        endCursor: "cursor_p1",
      },
    },
  },
};

export const MOCK_PRODUCT_BY_ID_RESPONSE = {
  data: {
    product: {
      ...MOCK_PRODUCTS_RESPONSE.data.products.edges[0].node,
      seo: { title: "T-Shirt | Test Store", description: "A nice t-shirt for summer" },
    },
  },
};

// ── Inventory ──────────────────────────────────────────────
export const MOCK_INVENTORY_RESPONSE = {
  data: {
    locations: {
      edges: [
        {
          node: {
            id: "gid://shopify/Location/10001",
            name: "Main Warehouse",
            isActive: true,
            address: {
              address1: "456 Warehouse Rd",
              address2: null,
              city: "Chicago",
              province: "IL",
              provinceCode: "IL",
              country: "United States",
              countryCode: "US",
              zip: "60601",
              phone: "+1987654321",
            },
            inventoryLevels: {
              edges: [
                {
                  node: {
                    id: "gid://shopify/InventoryLevel/11001",
                    quantities: [
                      { name: "available", quantity: 25 },
                      { name: "committed", quantity: 5 },
                      { name: "on_hand", quantity: 30 },
                    ],
                    item: {
                      id: "gid://shopify/InventoryItem/12001",
                      sku: "TSH-001",
                      tracked: true,
                      variant: {
                        id: "gid://shopify/ProductVariant/4001",
                        title: "Medium / Blue",
                        sku: "TSH-001",
                        price: "29.00",
                        product: { id: "gid://shopify/Product/5001", title: "T-Shirt", handle: "t-shirt" },
                      },
                    },
                    updatedAt: "2025-01-20T00:00:00Z",
                  },
                  cursor: "cursor_il1",
                },
              ],
              pageInfo: {
                hasNextPage: false,
                hasPreviousPage: false,
                startCursor: "cursor_il1",
                endCursor: "cursor_il1",
              },
            },
          },
        },
      ],
    },
  },
};

export const MOCK_LOCATIONS_RESPONSE = {
  data: {
    locations: {
      edges: [
        {
          node: {
            id: "gid://shopify/Location/10001",
            name: "Main Warehouse",
            isActive: true,
            fulfillsOnlineOrders: true,
            address: {
              address1: "456 Warehouse Rd",
              address2: null,
              city: "Chicago",
              province: "IL",
              provinceCode: "IL",
              country: "United States",
              countryCode: "US",
              zip: "60601",
              phone: "+1987654321",
            },
          },
        },
      ],
    },
  },
};

// ── Error responses ────────────────────────────────────────
export const MOCK_GRAPHQL_ERROR_RESPONSE = {
  errors: [
    { message: "Field 'nonExistent' doesn't exist on type 'Shop'" },
  ],
};

export const MOCK_GRAPHQL_PARSE_ERROR = {
  errors: [
    { message: "Parse error on ..." },
  ],
};
