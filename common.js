const CONFIG = window.MS_CONFIG;
const sb = window.supabase.createClient(CONFIG.supabaseUrl, CONFIG.supabaseKey, {auth:{persistSession:true,autoRefreshToken:true}});
const $ = id => document.getElementById(id);
const escapeHtml = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt = ms => {const s=Math.floor(Math.max(0,ms||0)/1000);return `${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`};
const notification = (s,id='status') => {const n=$(id);if(n)n.textContent=s};
const apiUrl = CONFIG.supabaseUrl+'/functions/v1/music-api';
async function publicApi(action,payload={}){
  const response=await fetch(apiUrl,{method:'POST',headers:{'Content-Type':'application/json','apikey':CONFIG.supabaseKey},body:JSON.stringify({action,...payload})});
  let data=await response.json().catch(()=>({error:'Risposta non valida'}));
  if(!response.ok||data.error){const error=new Error(data.error || `Errore ${response.status}`);error.status=response.status;error.retryAfter=Number(data.retry_after)||0;throw error}
  return data;
}
const clientUrl = CONFIG.siteBase;
function logo(){return `<span class="mark">♫</span><span>Carlo.Mes<small>MUSIC STATION</small></span>`}
