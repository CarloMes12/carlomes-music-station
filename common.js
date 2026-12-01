const CONFIG = window.MS_CONFIG;
const sb = window.supabase.createClient(CONFIG.supabaseUrl, CONFIG.supabaseKey, {auth:{persistSession:true,autoRefreshToken:true}});
const $ = id => document.getElementById(id);
const escapeHtml = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt = ms => {const s=Math.floor(Math.max(0,ms||0)/1000);return `${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`};
const notification = (s,id='status') => {const n=$(id);if(n)n.textContent=s};
const apiUrl = CONFIG.supabaseUrl+'/functions/v1/music-api';
async function publicApi(action,payload={}){
  if(action==='submit')payload={...payload,requester:formatRequester(payload.requester),dedication:formatDedication(payload.dedication)};
  const response=await fetch(apiUrl,{method:'POST',headers:{'Content-Type':'application/json','apikey':CONFIG.supabaseKey},body:JSON.stringify({action,...payload})});
  let data=await response.json().catch(()=>({error:'Risposta non valida'}));
  if(!response.ok||data.error){const error=new Error(data.error || `Errore ${response.status}`);error.status=response.status;error.retryAfter=Number(data.retry_after)||0;throw error}
  return data;
}
const clientUrl = CONFIG.siteBase;
function logo(){return `<span class="mark">♫</span><span>Carlo.Mes<small>MUSIC STATION</small></span>`}

/* Shared estimated waiting times: no Spotify requests. */
function queueWaits(rows,p,now=Date.now()){
 const active=!!(p?.track_id||p?.title==='__CARLOMES_ANNOUNCEMENT__');
 if(!active||!p?.playing||!p.updated_at||now-Date.parse(p.updated_at)>60000)return rows.map(()=>null);
 const announcement=p.title==='__CARLOMES_ANNOUNCEMENT__';
 const duration=Number(p.duration_ms)||(announcement?23000:180000);
 let wait=Math.max(0,duration-(Number(p.position_ms)||0)-Math.max(0,now-Date.parse(p.updated_at)));
 const every=Math.max(1,Number(p.eta_announcement_every)||5);
 const ad=Number(p.eta_announcement_ms)||23000;
 let count=Math.max(0,Number(p.eta_announcement_count)||0)+(announcement?0:1);
 return rows.map(row=>{if(count>=every){wait+=ad;count=0}const result=wait;wait+=Number(row.duration_ms)||180000;count++;return result});
}
function queueTime(ms){if(ms===null||!Number.isFinite(ms))return '—';const s=Math.ceil(Math.max(0,ms)/1000);return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')}

/* Consistent Italian capitalization for guest-supplied text. */
function formatRequester(value){
 return String(value??'').trim().replace(/\s+/gu,' ').toLocaleLowerCase('it-IT').replace(/(^|\s)([^\p{L}\s]*)(\p{L})/gu,(_,space,prefix,letter)=>space+prefix+letter.toLocaleUpperCase('it-IT'));
}
function formatDedication(value){
 return String(value??'').trim().toLocaleLowerCase('it-IT').replace(/(^|[.!?]+\s*)([^\p{L}.!?]*)(\p{L})/gu,(_,boundary,prefix,letter)=>boundary+prefix+letter.toLocaleUpperCase('it-IT'));
}
