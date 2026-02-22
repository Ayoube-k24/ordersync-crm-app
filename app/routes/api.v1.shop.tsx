import type { LoaderFunctionArgs } from "react-router";
import { authenticateApiRequest, requireScope, jsonResponse, handleApiError } from "../lib/api-auth.server";
import { fetchShopInfo } from "../services/shop.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  try {
    const auth = await authenticateApiRequest(request);
    requireScope(auth, "read:products"); // basic scope to read shop info

    const result = await fetchShopInfo({ shop: auth.shop });
    return jsonResponse(result);
  } catch (error) {
    return handleApiError(error, "/api/v1/shop");
  }
};
