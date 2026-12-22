import Stripe from "npm:stripe@23.2.0";
import { createClient } from "npm:@supabase/supabase-js@2.49.4";

const site = "https://carlomes12.github.io/carlomes-music-station/";
const origin = new URL(site).origin;
const tag = "music_priority_mkqjznta";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const cors = {"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Headers":"content-type, authorization, apikey, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS","Vary":"Origin"};
const json = (body:unknown,status=200) => new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json","Cache-Control":"no-store"}});
const env = (key:string) => (Deno.env.get(key) || "").trim();
const db = createClient(env("SUPABASE_URL"),env("SUPABASE_SERVICE_ROLE_KEY"),{auth:{persistSession:false,autoRefreshToken:false}});
const rpc = async (name:string, args:Record<string,unknown>) => {
 const {data,error}=await db.rpc(name,args);
 if(error) throw new Error(error.message);
 return data;
};
const stripeClient = () => new Stripe(env("PRIORITY_STRIPE_KEY"),{apiVersion:"2026-11-18.endive" as Stripe.LatestApiVersion,httpClient:Stripe.createFetchHttpClient(),maxNetworkRetries:2});
const fail = (status:number,error:string) => json({error},status);

async function processSession(stripe:Stripe, sessionId:string) {
 const session=await stripe.checkout.sessions.retrieve(sessionId);
 if(!session.livemode || session.metadata?.integration_identifier!==tag || !uuid.test(session.metadata?.order_id||"")) return;
 const {data:order,error}=await db.from("priority_orders").select("*").eq("id",session.metadata!.order_id).single();
 if(error || !order || order.request_id!==session.metadata!.request_id) throw new Error("Order mismatch");
 if(order.stripe_session_id && order.stripe_session_id!==session.id) throw new Error("Session mismatch");
 if(session.status==="expired"){
  const {error:e}=await db.from("priority_orders").update({state:"expired",stripe_session_id:session.id}).eq("id",order.id).eq("state","open");
  if(e) throw e; return;
 }
 if(session.status!=="complete" || !["paid","no_payment_required"].includes(session.payment_status))return;
 const total=session.amount_total, discountAmount=session.total_details?.amount_discount??0;
 if(session.currency!=="eur" || session.mode!=="payment" || session.amount_subtotal!==order.amount_cents || total===null || total<0 || total>order.amount_cents || total!==order.amount_cents-discountAmount || (!order.checkout_promos && total!==(order.discount?0:order.amount_cents)))throw new Error("Amount mismatch");
 // Stripe may mark a completed fully discounted session as either paid or no_payment_required.
 const zeroVerified=total===0 && discountAmount===order.amount_cents && ["paid","no_payment_required"].includes(session.payment_status);
 const pi=typeof session.payment_intent==="string"?session.payment_intent:session.payment_intent?.id||null;
 const result=await rpc("priority_finalize",{oid:order.id,sid:session.id,pi,amount:session.amount_total,zero_verified:zeroVerified});
 if(result.state==="refund_pending"){
  const refund=await stripe.refunds.create({payment_intent:result.stripe_payment_intent},{idempotencyKey:"priority-refund-"+result.id});
  if(refund.status!=="succeeded" && refund.status!=="pending")throw new Error("Refund unsuccessful");
  const {error:e}=await db.from("priority_orders").update({state:refund.status==="succeeded"?"refunded":"refund_pending",refund_id:refund.id}).eq("id",result.id).eq("state","refund_pending");
  if(e)throw e;
 }
}
Deno.serve(async req=>{
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
 if(req.method!=="POST")return fail(405,"Metodo non consentito");
 const stripeKey=env("PRIORITY_STRIPE_KEY"), webhookSecret=env("PRIORITY_WEBHOOK_SECRET");
 if(!/^([rs]k)_live_/.test(stripeKey) || !webhookSecret.startsWith("whsec_"))return fail(503,"Pagamenti non ancora disponibili");
 const stripe=stripeClient();
 const signature=req.headers.get("stripe-signature");
 if(signature){
  let event:Stripe.Event;
  try {event=await stripe.webhooks.constructEventAsync(await req.text(),signature,webhookSecret,undefined,Stripe.createSubtleCryptoProvider());}
  catch{return fail(400,"Firma non valida")}
  if(!event.livemode)return fail(400,"Modalità non valida");
  try{
   if(["checkout.session.completed","checkout.session.async_payment_succeeded","checkout.session.expired"].includes(event.type)){
    await processSession(stripe,(event.data.object as Stripe.Checkout.Session).id);
   }
   return json({received:true});
  }catch(e){console.error("Priority webhook failed",String(e));return fail(500,"Elaborazione da riprovare")}
 }
 if(req.headers.get("origin")!==origin)return fail(403,"Origine non consentita");
 try{
  const body=await req.json();
  if(!uuid.test(body?.requestId||"") || !uuid.test(body?.deviceId||""))return fail(400,"Richiesta non valida");
  const owned=await rpc("priority_status",{rid:body.requestId,did:body.deviceId});
  if(!owned)return fail(404,"Richiesta non disponibile");
  if(body.action==="status"){
   const {data:order,error:e}=await db.from("priority_orders").select("id,state,paid_cents,stripe_session_id").eq("request_id",body.requestId).order("created_at",{ascending:false}).limit(1).maybeSingle();
   if(e)throw e;
   if(order?.stripe_session_id && ["open","refund_pending"].includes(order.state) && body.reconcile===true){
    // Reconcile safely on return/back navigation even when the webhook is delayed or failed.
    await processSession(stripe,order.stripe_session_id);
    const fresh=await rpc("priority_status",{rid:body.requestId,did:body.deviceId});
    const {data:updated,error:err}=await db.from("priority_orders").select("state,paid_cents").eq("id",order.id).single();
    if(err)throw err;
    return json({...fresh,paid_cents:updated.paid_cents});
   }
   return json({...owned,paid_cents:order?.paid_cents??null});
  }
  if(body.action!=="checkout")return fail(400,"Azione non valida");
  // Promotion codes are entered, validated and applied directly in hosted Stripe Checkout.
  // Only service role can create orders. SQL checks ownership, feature switch and current position.
  let order;
  try{order=await rpc("priority_begin",{rid:body.requestId,did:body.deviceId,use_discount:false});}
  catch(e){return fail(409,String(e instanceof Error?e.message:e))}
  // Replace old open sessions that lack the Stripe promotion field. Never expire a completed payment.
  if(!order.checkout_promos){
   if(order.stripe_session_id){
    let old=await stripe.checkout.sessions.retrieve(order.stripe_session_id);
    if(old.status==="open"){
     try{old=await stripe.checkout.sessions.expire(old.id)}catch{old=await stripe.checkout.sessions.retrieve(old.id)}
    }
    await processSession(stripe,old.id);
    if(old.status!=="expired")return fail(409,"Controlla lo stato del pagamento precedente.");
   }else{
    const {error:e}=await db.from("priority_orders").update({state:"expired"}).eq("id",order.id).eq("state","open").is("stripe_session_id",null);
    if(e)throw e;
   }
   order=await rpc("priority_begin",{rid:body.requestId,did:body.deviceId,use_discount:false});
   if(!order.checkout_promos)return fail(409,"Aggiorna la pagina e riprova.");
  }
  const metadata={integration_identifier:tag,order_id:order.id,request_id:order.request_id};
  let session:Stripe.Checkout.Session;
  if(order.stripe_session_id){
   session=await stripe.checkout.sessions.retrieve(order.stripe_session_id);
   if(session.status!=="open"){
    await processSession(stripe,session.id);
    return fail(409,"Sessione terminata. Aggiorna lo stato della tua richiesta.");
   }
  }else{
   const title=String(order.track_title??"").trim();
   if(!title)throw new Error("Missing track title");
   const checkoutTitle=Array.from("Carlo.Mes Music Station — "+title).slice(0,250).join("");
   session=await stripe.checkout.sessions.create({
    mode:"payment",integration_identifier:tag,line_items:[{quantity:1,price_data:{currency:"eur",product_data:{name:checkoutTitle,description:"Priorità per una richiesta musicale già in coda, dopo il brano in corso e le altre richieste prioritarie."},unit_amount:order.amount_cents}}],
    allow_promotion_codes:true,name_collection:{individual:{enabled:true,optional:true}},
    automatic_tax:{enabled:false},metadata,payment_intent_data:{metadata,description:checkoutTitle},
    success_url:site+"?priority=return",cancel_url:site+"?priority=cancel"
   },{idempotencyKey:"priority-"+order.id});
   const {error:e}=await db.from("priority_orders").update({stripe_session_id:session.id}).eq("id",order.id).is("stripe_session_id",null);
   if(e)throw e;
  }
  if(!session.livemode || !session.url || session.status!=="open")return fail(409,"Sessione non disponibile");
  return json({url:session.url});
 }catch(e){console.error("Priority API failure",String(e));return fail(503,"Pagamento non disponibile. Riprova tra poco.")}
});