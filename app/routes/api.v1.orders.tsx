import type { LoaderFunctionArgs } from "react-router";
import { authenticateApiRequest, requireScope, jsonResponse, errorResponse } from "../lib/api-auth.server";
import { fetchOrders } from "../services/orders.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  try {
    const auth = await authenticateApiRequest(request);
    requireScope(auth, "read:orders");

    const url = new URL(request.url);
    const limit = parseInt(url.searchParams.get("limit") || "50", 10);
    const cursor = url.searchParams.get("cursor") || undefined;
    const query = url.searchParams.get("query") || undefined;

    const result = await fetchOrders({
      shop: auth.shop,
      limit,
      cursor,
      query,
    });

    return jsonResponse(result);
  } catch (error) {
    if (error instanceof Response) throw error;
    return errorResponse("Internal Server Error", (error as Error).message, 500);
  }
};
