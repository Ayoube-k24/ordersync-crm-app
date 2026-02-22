import type { LoaderFunctionArgs } from "react-router";
import { authenticateApiRequest, requireScope, jsonResponse, errorResponse, handleApiError } from "../lib/api-auth.server";
import { fetchCustomerById } from "../services/customers.server";

export const loader = async ({ request, params }: LoaderFunctionArgs) => {
  try {
    const auth = await authenticateApiRequest(request);
    requireScope(auth, "read:customers");

    const { id } = params;
    if (!id) {
      return errorResponse("Bad Request", "Customer ID is required", 400);
    }

    const result = await fetchCustomerById({ shop: auth.shop, id });

    if (!result) {
      return errorResponse("Not Found", `Customer with ID "${id}" not found`, 404);
    }

    return jsonResponse(result);
  } catch (error) {
    return handleApiError(error, `/api/v1/customers/${params.id}`);
  }
};
