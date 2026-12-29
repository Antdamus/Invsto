import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { trackingEvent, providerError } from './model.mjs';

const base = Deno.env.get('SUPABASE_URL')!;
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const service = createClient(base,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false}});
const cors = {'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Access-Control-Allow-Methods':'POST, OPTIONS'};
const json = (status:number,data:unknown) => new Response(JSON.stringify(data),{status,headers:{...cors,'Content-Type':'application/json','Cache-Control':'no-store'}});
async function rpc(name:string,args:Record<string,unknown>={}) {
  const {data,error}=await service.rpc(name,args);if(error)throw new Error('Shipment Watch database operation failed');return data;
}
async function shippo(key:string,path:string,body?:unknown) {
  const response=await fetch('https://api.goshippo.com'+path,{method:body?'POST':'GET',headers:{Authorization:'ShippoToken '+key,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(12000)});
  if(!response.ok)throw new Error(providerError(response.status));
  return await response.json();
}
async function credentials(){return await rpc('shipment_watch_credentials');}
async function reconcileCarrier(p:any){
  const {data:items,error}=await service.from('shipment_watch_items').select('platform,order_number').eq('package_id',p.id);
  if(error)throw Error('Could not load linked orders');
  const orderIds=[...new Set((items||[]).map((i:any)=>i.order_number))];
  if(!orderIds.length||orderIds.length>50||items?.some((i:any)=>i.platform!=='ebay')||!/^([0-9]{12}|[0-9]{32}|[0-9]{34})$/.test(p.tracking_number))return false;
  const response=await fetch(base+'/functions/v1/ebay-order-sync',{method:'POST',headers:{Authorization:'Bearer '+serviceKey,apikey:serviceKey,'Content-Type':'application/json'},
    body:JSON.stringify({shipmentsOnly:true,orderIds}),signal:AbortSignal.timeout(60000)});
  if(!response.ok)throw Error('eBay shipping evidence is unavailable');
  return await rpc('shipment_watch_reconcile_fedex',{_id:p.id,_evidence:await response.json()});
}
async function repairUnconfirmedCarrier(){
  const {data:packages,error}=await service.from('shipment_watch_packages').select('id,tracking_number').is('carrier',null)
    .is('stopped_at',null).is('accepted_at',null).is('delivered_at',null).eq('marketplace_delivered',false)
    .is('registration_attempt_at',null).is('review_reason',null).lte('next_check_at',new Date().toISOString())
    .gte('packed_at',new Date(Date.now()-90*86400000).toISOString()).order('next_check_at').limit(1);
  if(error)throw Error('Could not load carrier verification queue');
  for(const p of packages||[]){
    // Throttle unavailable/ambiguous evidence; the normal registration quota still applies after repair.
    await service.from('shipment_watch_packages').update({next_check_at:new Date(Date.now()+6*3600000).toISOString()}).eq('id',p.id).is('carrier',null);
    try{await reconcileCarrier(p);}catch{await service.from('shipment_watch_packages').update({last_error:'eBay could not confirm one matching FedEx shipment for every linked order. Verification will retry; check the original label.'}).eq('id',p.id).is('carrier',null);}
  }
}
async function checkPackage(key:string,p:any){
  try{
    const data=p.mode==='register'
      ?await shippo(key,'/tracks/',{carrier:p.carrier,tracking_number:p.tracking_number,metadata:p.id})
      :await shippo(key,'/tracks/'+encodeURIComponent(p.carrier)+'/'+encodeURIComponent(p.tracking_number));
    const event=trackingEvent(data,p,{source:'poll'});
    if(p.mode==='delivery_history'){
      if(!event.delivered_at)return false;
      await rpc('shipment_watch_apply',{_id:p.id,_event:{...event,movement_check_source:'delivery_history'}});
      return true;
    }
    await rpc('shipment_watch_apply',{_id:p.id,_event:event});
    if(p.mode==='register'){
      const {error}=await service.from('shipment_watch_packages').update({registered_at:new Date().toISOString()}).eq('id',p.id);
      if(error)throw new Error('Registration saved; status update will be retried.');
    }
    return true;
  }catch(error){
    // A missing history is retried separately. Never set an active tracking error on a closed delivery.
    if(p.mode==='delivery_history')return false;
    const known=error instanceof Error && /^(Shippo |The carrier |The tracking |Tracking identity|Registration saved)/.test(error.message);
    await service.from('shipment_watch_packages').update({last_error:known?(error as Error).message:'Tracking check interrupted. A later check is scheduled.',next_check_at:new Date(Date.now()+60*60*1000).toISOString()}).eq('id',p.id);
    return false;
  }
}
function sameSecret(a:string,b:string){
  if(a.length!==b.length)return false;let diff=0;for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);return diff===0;
}
Deno.serve(async request=>{
  if(request.method==='OPTIONS')return new Response(null,{headers:cors});
  if(request.method!=='POST')return json(405,{error:'POST required'});
  try{
    if(Number(request.headers.get('content-length'))>1_000_000)return json(413,{error:'Payload too large'});
    const text=await request.text();if(text.length>1_000_000)return json(413,{error:'Payload too large'});
    const body=JSON.parse(text);const url=new URL(request.url);
    if(url.searchParams.has('webhook')){
      const secrets=await credentials();
      if(!secrets?.webhook_token||!sameSecret(url.searchParams.get('webhook')||'',secrets.webhook_token))return json(401,{error:'Invalid webhook token'});
      if(body.event!=='track_updated'||body.test!==false||body.data?.test===true)return json(200,{ignored:true});
      const data=body.data;
      if(typeof data?.tracking_number!=='string'||typeof data?.carrier!=='string')return json(400,{error:'Invalid tracking event'});
      const {data:packages,error}=await service.from('shipment_watch_packages').select('id,carrier,tracking_number,packed_at').eq('tracking_number',data.tracking_number.replace(/[\s-]/g,'').toUpperCase()).eq('carrier',data.carrier).is('stopped_at',null).gte('packed_at',new Date(Date.now()-90*86400000).toISOString()).limit(2);
      if(error)throw new Error('Database unavailable');
      if(packages?.length===1){await rpc('shipment_watch_apply',{_id:packages[0].id,_event:trackingEvent(data,packages[0])});await rpc('shipment_watch_alerts');}
      return json(200,{received:true});
    }
    if(body.worker_token){
      if(!/^[a-f0-9-]{36}$/i.test(body.worker_token)||!await rpc('shipment_watch_claim',{_token:body.worker_token}))return json(401,{error:'Invalid worker token'});
      let failure:string|null=null,continueQueue=false;
      try{
        const secrets=await credentials();
        if(secrets?.key&&secrets.enabled){
          await repairUnconfirmedCarrier();
          const jobs=await rpc('shipment_watch_jobs');
          if(jobs.length<15){
            // Keep primary tracking independent if optional delivery history is unavailable.
            const history=await rpc('shipment_delivery_history_jobs',{_slots:15-jobs.length}).catch(()=>[]);
            jobs.push(...history);
          }
          let successes=0;
          for(let i=0;i<jobs.length;i+=3){const results=await Promise.all(jobs.slice(i,i+3).map((p:any)=>checkPackage(secrets.key,p)));successes+=results.filter(Boolean).length;}
          continueQueue=jobs.length===15&&successes===jobs.length;
        }
        await rpc('shipment_watch_alerts');
      }catch{failure='Automatic tracking check did not finish. It will retry.';}
      const {error:finishError}=await service.from('shipment_watch_settings').update({last_run_at:new Date().toISOString(),last_error:failure,dispatch_token:null,lease_until:null,claimed:false}).eq('singleton',true).eq('dispatch_token',body.worker_token);
      // Drain successful historical batches promptly; errors fall back to the bounded cron retry.
      if(!finishError&&!failure&&continueQueue)await rpc('dispatch_shipment_watch');
      return json(200,{ok:!failure});
    }
    const bearer=request.headers.get('authorization')?.replace(/^Bearer\s+/i,'');
    if(!bearer)return json(401,{error:'Sign in required'});
    const {data:auth,error:authError}=await service.auth.getUser(bearer);
    if(authError||!auth.user)return json(401,{error:'Sign in required'});
    const {data:employee,error:employeeError}=await service.from('employees').select('role,active').eq('user_id',auth.user.id).maybeSingle();
    if(employeeError||!employee||employee.role!=='admin'||employee.active===false)return json(403,{error:'Administrator access required'});
    if(body.action==='verify_carrier'||body.action==='check_tracking'){
      if(!/^[a-f0-9-]{36}$/i.test(String(body.packageId||'')))return json(400,{error:'Choose a package'});
      const {data:p,error}=await service.from('shipment_watch_packages').select('*').eq('id',body.packageId).maybeSingle();
      if(error||!p||p.stopped_at||p.delivered_at||p.marketplace_delivered)return json(400,{error:'Choose an active package awaiting delivery'});
      if(body.action==='verify_carrier'){
        if(p.carrier||p.registration_attempt_at)return json(400,{error:'Carrier identity is already recorded'});
        const changed=await reconcileCarrier(p);
        return json(200,{ok:changed,message:changed?'FedEx tracking verified with eBay. Original packing evidence retained. Carrier checks will run within the existing allowance.':'eBay could not confirm one matching FedEx shipment. Review the original label.'});
      }
      const secrets=await credentials();
      if(!secrets?.enabled||!secrets.key||!p.registration_attempt_at)return json(400,{error:'Tracking must be enabled and registered before rechecking'});
      if(p.last_checked_at&&Date.now()-Date.parse(p.last_checked_at)<60000)return json(200,{ok:true,message:'Tracking was checked within the last minute. Refresh to see the saved evidence.'});
      const ok=await checkPackage(secrets.key,{...p,mode:'poll'});
      await rpc('shipment_watch_alerts');
      return json(200,{ok,message:ok?'Carrier response saved. An unavailable response remains unconfirmed.':'The carrier check could not finish. Automatic retry remains scheduled.'});
    }
    if(body.action!=='connect')return json(400,{error:'Unknown action'});
    const key=String(body.key||'').trim();
    if(!/^shippo_live_[a-zA-Z0-9]{20,100}$/.test(key))return json(400,{error:'Enter your Shippo live API token. Test tokens cannot monitor real shipments.'});
    // Read-only authentication check: this does not register or purchase tracking.
    await shippo(key,'/webhooks/');
    await rpc('shipment_watch_connect',{_key:key,_actor:auth.user.id});
    const secrets=await credentials();
    const hookUrl=base+'/functions/v1/shipment-watch?webhook='+secrets.webhook_token;
    let hook:any=null;
    // GET pages stay on the trusted API origin; never follow an API-supplied arbitrary URL.
    for(let page=1;page<=20&&!hook;page++){
      const hooks=await shippo(key,'/webhooks/?page='+page);
      hook=(hooks.results||[]).find((h:any)=>h.url===hookUrl&&h.event==='track_updated'&&h.is_test===false&&h.active!==false);
      if(!hooks.next)break;
    }
    if(!hook)hook=await shippo(key,'/webhooks/',{url:hookUrl,event:'track_updated',is_test:false});
    const {error}=await service.from('shipment_watch_settings').update({webhook_id:hook.object_id,last_error:null}).eq('singleton',true);
    if(error)throw new Error('Connection saved; webhook confirmation needs retry.');
    return json(200,{connected:true,message:'Shippo connected. Review the monthly tracking limit, then enable monitoring.'});
  }catch(error){
    const message=error instanceof Error&&/^(Shippo |The carrier |The tracking |Connection saved)/.test(error.message)?error.message:'Shipment Watch could not complete this request. Please try again.';
    return json(400,{error:message});
  }
});
