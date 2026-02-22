import type { LoaderFunctionArgs } from "react-router";
import { authenticateApiRequest, requireScope, jsonResponse, errorResponse } from "../lib/api-auth.server";
import { fetchInventoryLevels } from "../services/inventory.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  try {
    const auth = await authenticateApiRequest(request);
    requireScope(auth, "read:inventory");

    const url = new URL(request.url);
    const limit = parseInt(url.searchParams.get("limit") || "50", 10);
    const cursor = url.searchParams.get("cursor") || undefined;

    const result = await fetchInventoryLevels({
      shop: auth.shop,
      limit,
      cursor,
    });

    return jsonResponse(result);
  } catch (error) {
    if (error instanceof Response) throw error;
    return errorResponse("Internal Server Error", (error as Error).message, 500);
  }
};
