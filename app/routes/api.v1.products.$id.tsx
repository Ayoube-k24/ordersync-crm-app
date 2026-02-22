import type { LoaderFunctionArgs } from "react-router";
import { authenticateApiRequest, requireScope, jsonResponse, errorResponse } from "../lib/api-auth.server";
import { fetchProductById } from "../services/products.server";

export const loader = async ({ request, params }: LoaderFunctionArgs) => {
  try {
    const auth = await authenticateApiRequest(request);
    requireScope(auth, "read:products");

    const { id } = params;
    if (!id) {
      return errorResponse("Bad Request", "Product ID is required", 400);
    }

    const result = await fetchProductById({ shop: auth.shop, id });

    if (!result) {
      return errorResponse("Not Found", `Product with ID "${id}" not found`, 404);
    }

    return jsonResponse(result);
  } catch (error) {
    if (error instanceof Response) throw error;
    return errorResponse("Internal Server Error", (error as Error).message, 500);
  }
};
