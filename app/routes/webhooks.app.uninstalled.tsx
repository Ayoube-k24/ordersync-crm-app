import type { ActionFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import db from "../db.server";

export const action = async ({ request }: ActionFunctionArgs) => {
  // #region agent log
  fetch('http://127.0.0.1:7242/ingest/7a76537c-9455-47eb-9875-369d8b478c16',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'webhooks.app.uninstalled.tsx:entry',message:'Webhook handler called',data:{method:request.method,url:request.url},timestamp:Date.now(),hypothesisId:'B'})}).catch(()=>{});
  // #endregion
  try {
    const { shop, session, topic } = await authenticate.webhook(request);
    // #region agent log
    fetch('http://127.0.0.1:7242/ingest/7a76537c-9455-47eb-9875-369d8b478c16',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'webhooks.app.uninstalled.tsx:authed',message:'Webhook authenticated',data:{shop,topic,hasSession:!!session},timestamp:Date.now(),hypothesisId:'B'})}).catch(()=>{});
    // #endregion

    console.log(`Received ${topic} webhook for ${shop}`);

    if (session) {
      await db.session.deleteMany({ where: { shop } });
    }

    // #region agent log
    fetch('http://127.0.0.1:7242/ingest/7a76537c-9455-47eb-9875-369d8b478c16',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'webhooks.app.uninstalled.tsx:success',message:'Webhook handled OK',data:{shop},timestamp:Date.now(),hypothesisId:'B'})}).catch(()=>{});
    // #endregion
    return new Response();
  } catch (err: any) {
    // #region agent log
    fetch('http://127.0.0.1:7242/ingest/7a76537c-9455-47eb-9875-369d8b478c16',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'webhooks.app.uninstalled.tsx:error',message:'Webhook handler FAILED',data:{error:err?.message,stack:err?.stack?.slice(0,300)},timestamp:Date.now(),hypothesisId:'B'})}).catch(()=>{});
    // #endregion
    console.error("Webhook uninstalled error:", err);
    return new Response("Error", { status: 500 });
  }
};
