import type { ActionFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import db from "../db.server";

export const action = async ({ request }: ActionFunctionArgs) => {
  // #region agent log
  fetch('http://127.0.0.1:7242/ingest/7a76537c-9455-47eb-9875-369d8b478c16',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'webhooks.shop.redact.tsx:entry',message:'shop/redact webhook called',data:{method:request.method},timestamp:Date.now(),hypothesisId:'A'})}).catch(()=>{});
  // #endregion
  try {
    const { shop, topic } = await authenticate.webhook(request);
    // #region agent log
    fetch('http://127.0.0.1:7242/ingest/7a76537c-9455-47eb-9875-369d8b478c16',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'webhooks.shop.redact.tsx:authed',message:'shop/redact authenticated',data:{shop,topic},timestamp:Date.now(),hypothesisId:'A'})}).catch(()=>{});
    // #endregion
    console.log(`Received ${topic} webhook for ${shop}`);
    // Clean up all sessions for this shop
    await db.session.deleteMany({ where: { shop } });
    return new Response();
  } catch (err: any) {
    // #region agent log
    fetch('http://127.0.0.1:7242/ingest/7a76537c-9455-47eb-9875-369d8b478c16',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'webhooks.shop.redact.tsx:error',message:'shop/redact FAILED',data:{error:err?.message},timestamp:Date.now(),hypothesisId:'A'})}).catch(()=>{});
    // #endregion
    console.error("Webhook shop/redact error:", err);
    return new Response("Error", { status: 500 });
  }
};
