import type { LoaderFunctionArgs } from "react-router";
import { authenticateApiRequest, requireScope, jsonResponse, errorResponse } from "../lib/api-auth.server";
import { fetchOrderById } from "../services/orders.server";

export const loader = async ({ request, params }: LoaderFunctionArgs) => {
  try {
    const auth = await authenticateApiRequest(request);
    requireScope(auth, "read:orders");

    const { id } = params;
    if (!id) {
      return errorResponse("Bad Request", "Order ID is required", 400);
    }

    const result = await fetchOrderById({ shop: auth.shop, id });

    if (!result) {
      return errorResponse("Not Found", `Order with ID "${id}" not found`, 404);
    }

    return jsonResponse(result);
  } catch (error) {
    if (error instanceof Response) throw error;
    return errorResponse("Internal Server Error", (error as Error).message, 500);
  }
};
