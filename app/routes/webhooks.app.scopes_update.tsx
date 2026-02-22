import type { ActionFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import db from "../db.server";

export const action = async ({ request }: ActionFunctionArgs) => {
    // #region agent log
    fetch('http://127.0.0.1:7242/ingest/7a76537c-9455-47eb-9875-369d8b478c16',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'webhooks.app.scopes_update.tsx:entry',message:'Scopes update webhook called',data:{method:request.method,url:request.url},timestamp:Date.now(),hypothesisId:'B'})}).catch(()=>{});
    // #endregion
    try {
        const { payload, session, topic, shop } = await authenticate.webhook(request);
        // #region agent log
        fetch('http://127.0.0.1:7242/ingest/7a76537c-9455-47eb-9875-369d8b478c16',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'webhooks.app.scopes_update.tsx:authed',message:'Scopes webhook authenticated',data:{shop,topic,hasSession:!!session,payload},timestamp:Date.now(),hypothesisId:'B'})}).catch(()=>{});
        // #endregion

        console.log(`Received ${topic} webhook for ${shop}`);

        const current = payload.current as string[];
        if (session) {
            await db.session.update({   
                where: { id: session.id },
                data: { scope: current.toString() },
            });
        }
        return new Response();
    } catch (err: any) {
        // #region agent log
        fetch('http://127.0.0.1:7242/ingest/7a76537c-9455-47eb-9875-369d8b478c16',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'webhooks.app.scopes_update.tsx:error',message:'Scopes webhook FAILED',data:{error:err?.message},timestamp:Date.now(),hypothesisId:'B'})}).catch(()=>{});
        // #endregion
        console.error("Webhook scopes_update error:", err);
        return new Response("Error", { status: 500 });
    }
};
