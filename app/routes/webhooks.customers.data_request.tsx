import type { ActionFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";

export const action = async ({ request }: ActionFunctionArgs) => {
  // #region agent log
  fetch('http://127.0.0.1:7242/ingest/7a76537c-9455-47eb-9875-369d8b478c16',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'webhooks.customers.data_request.tsx:entry',message:'customers/data_request webhook called',data:{method:request.method},timestamp:Date.now(),hypothesisId:'A'})}).catch(()=>{});
  // #endregion
  try {
    const { shop, topic } = await authenticate.webhook(request);
    // #region agent log
    fetch('http://127.0.0.1:7242/ingest/7a76537c-9455-47eb-9875-369d8b478c16',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'webhooks.customers.data_request.tsx:authed',message:'customers/data_request authenticated',data:{shop,topic},timestamp:Date.now(),hypothesisId:'A'})}).catch(()=>{});
    // #endregion
    console.log(`Received ${topic} webhook for ${shop}`);
    // This app only reads data via API — no customer data stored beyond Shopify sessions.
    // Respond with 200 to acknowledge the request.
    return new Response();
  } catch (err: any) {
    // #region agent log
    fetch('http://127.0.0.1:7242/ingest/7a76537c-9455-47eb-9875-369d8b478c16',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'webhooks.customers.data_request.tsx:error',message:'customers/data_request FAILED',data:{error:err?.message},timestamp:Date.now(),hypothesisId:'A'})}).catch(()=>{});
    // #endregion
    console.error("Webhook customers/data_request error:", err);
    return new Response("Error", { status: 500 });
  }
};
