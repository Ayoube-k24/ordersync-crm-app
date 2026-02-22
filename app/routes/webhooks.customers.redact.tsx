import type { ActionFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";

export const action = async ({ request }: ActionFunctionArgs) => {
  // #region agent log
  fetch('http://127.0.0.1:7242/ingest/7a76537c-9455-47eb-9875-369d8b478c16',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'webhooks.customers.redact.tsx:entry',message:'customers/redact webhook called',data:{method:request.method},timestamp:Date.now(),hypothesisId:'A'})}).catch(()=>{});
  // #endregion
  try {
    const { shop, topic } = await authenticate.webhook(request);
    // #region agent log
    fetch('http://127.0.0.1:7242/ingest/7a76537c-9455-47eb-9875-369d8b478c16',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'webhooks.customers.redact.tsx:authed',message:'customers/redact authenticated',data:{shop,topic},timestamp:Date.now(),hypothesisId:'A'})}).catch(()=>{});
    // #endregion
    console.log(`Received ${topic} webhook for ${shop}`);
    // This app is read-only — no customer data to redact.
    return new Response();
  } catch (err: any) {
    // #region agent log
    fetch('http://127.0.0.1:7242/ingest/7a76537c-9455-47eb-9875-369d8b478c16',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'webhooks.customers.redact.tsx:error',message:'customers/redact FAILED',data:{error:err?.message},timestamp:Date.now(),hypothesisId:'A'})}).catch(()=>{});
    // #endregion
    console.error("Webhook customers/redact error:", err);
    return new Response("Error", { status: 500 });
  }
};
