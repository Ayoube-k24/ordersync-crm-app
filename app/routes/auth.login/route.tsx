import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { redirect } from "react-router";

import { login } from "../../shopify.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const errors = await login(request);

  // If login succeeds (no errors), redirect to the app dashboard
  if (!errors?.shop) {
    return redirect("/app");
  }

  // If there's a shop param, login will handle the OAuth redirect automatically
  // Otherwise redirect to the app (embedded access handles auth)
  return redirect("/app");
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const errors = await login(request);

  if (!errors?.shop) {
    return redirect("/app");
  }

  return redirect("/app");
};
