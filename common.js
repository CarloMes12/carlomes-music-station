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


/* Branded, asynchronous dialogs. Playback and realtime updates remain uninterrupted. */
let musicDialogChain=Promise.resolve();
function musicDialog({title,message='',kind='info',confirmText='OK',cancelText=null}={}){
 const run=()=>new Promise(resolve=>{
  if(!document.getElementById('ms-dialog-style')){
   const css=document.createElement('style');css.id='ms-dialog-style';css.textContent=`
    #msActionDialog{position:fixed;inset:0;box-sizing:border-box;margin:auto;width:min(450px,calc(100% - 32px));max-height:calc(100dvh - 40px);overflow:auto;scrollbar-width:none;overscroll-behavior:contain;padding:28px 26px 24px;border:1px solid #8cc0d44a;border-radius:26px;background:radial-gradient(ellipse at 50% 0%,#416c7b55,transparent 56%),linear-gradient(145deg,#243d4a,#17222f 68%);color:#f4f9fb;box-shadow:0 28px 100px #000b;text-align:center;font-family:inherit}
    #msActionDialog::-webkit-scrollbar{display:none}
    #msActionDialog::backdrop{background:#080e15b8;backdrop-filter:blur(7px);animation:msBackdropIn .3s ease-out both}
    #msActionDialog[open]{animation:msDialogIn .36s cubic-bezier(.16,1,.3,1) both}
    #msActionDialog.ms-closing{animation:msDialogOut .27s ease-in both}
    #msActionDialog.ms-closing::backdrop{animation:msBackdropOut .27s ease-in both}
    #msActionDialog .ms-dialog-icon{display:grid;place-items:center;width:68px;height:68px;margin:0 auto 17px;border-radius:23px;background:#72b9d51c;border:1px solid #72b9d54a;color:#a6e0f0;box-shadow:inset 0 1px 0 #ffffff16,0 8px 24px #0002;font-size:33px;font-weight:800;line-height:1}
    #msActionDialog[data-kind="success"] .ms-dialog-icon{background:#65b89f20;border-color:#65b89f66;color:#85e1c4}
    #msActionDialog[data-kind="error"] .ms-dialog-icon,#msActionDialog[data-kind="danger"] .ms-dialog-icon{background:#e6968120;border-color:#e6968155;color:#ffb6a5}
    #msActionDialog h2{color:#f4f9fb;margin:0 0 11px;font-family:Outfit,sans-serif;font-size:25px;font-weight:800;line-height:1.16;letter-spacing:-.025em}
    #msActionDialog p{margin:0 0 23px;color:#cbdde5;font-size:15px;line-height:1.55;white-space:pre-line;overflow-wrap:anywhere}
    #msActionDialog .ms-dialog-actions{display:flex;gap:10px}
    #msActionDialog button{display:block;flex:1;min-width:0;min-height:48px;padding:12px 14px;border:1px solid transparent;border-radius:15px;font-family:inherit;font-weight:800;font-size:15px;cursor:pointer;transition:filter .15s,transform .15s}
    #msActionDialog button:hover{filter:brightness(1.1)}#msActionDialog button:active{transform:scale(.97)}
    #msActionDialog button:focus-visible{outline:2px solid #e6f4ff;outline-offset:3px}
    #msActionDialog .ms-cancel{color:#d8e6ec;background:#ffffff0b;border-color:#a5c9d52d}
    #msActionDialog .ms-confirm{color:#10202a;background:linear-gradient(120deg,#72b9d5,#65b89f)}
    #msActionDialog[data-kind="danger"] .ms-confirm{background:linear-gradient(120deg,#edab98,#dc817f);color:#301714}
    @keyframes msDialogIn{from{opacity:0;transform:translateY(12px) scale(.97)}to{opacity:1;transform:translateY(0) scale(1)}}
    @keyframes msDialogOut{from{opacity:1;transform:translateY(0) scale(1)}to{opacity:0;transform:translateY(8px) scale(.98)}}
    @keyframes msBackdropIn{from{opacity:0}to{opacity:1}}@keyframes msBackdropOut{from{opacity:1}to{opacity:0}}
    @media(prefers-reduced-motion:reduce){#msActionDialog[open],#msActionDialog::backdrop,#msActionDialog.ms-closing,#msActionDialog.ms-closing::backdrop{animation:none}}
   `;document.head.append(css);
  }
  const dialog=document.createElement('dialog');dialog.id='msActionDialog';dialog.dataset.kind=kind;
  dialog.setAttribute('aria-labelledby','msActionTitle');dialog.setAttribute('aria-describedby','msActionMessage');
  const icon=document.createElement('div');icon.className='ms-dialog-icon';icon.setAttribute('aria-hidden','true');icon.textContent=kind==='success'?'✓':kind==='danger'||kind==='error'?'!':'i';
  const heading=document.createElement('h2');heading.id='msActionTitle';heading.textContent=title;
  const messageNode=document.createElement('p');messageNode.id='msActionMessage';messageNode.textContent=message;
  const actions=document.createElement('div');actions.className='ms-dialog-actions';let closing=false;
  const finish=value=>{if(closing)return;closing=true;dialog.classList.add('ms-closing');actions.querySelectorAll('button').forEach(b=>b.disabled=true);setTimeout(()=>{if(dialog.open)dialog.close();dialog.remove();resolve(value)},matchMedia('(prefers-reduced-motion:reduce)').matches?0:280)};
  if(cancelText){const b=document.createElement('button');b.type='button';b.className='ms-cancel';b.textContent=cancelText;b.autofocus=true;b.onclick=()=>finish(false);actions.append(b)}
  const ok=document.createElement('button');ok.type='button';ok.className='ms-confirm';ok.textContent=confirmText;ok.autofocus=!cancelText;ok.onclick=()=>finish(true);actions.append(ok);
  dialog.addEventListener('cancel',e=>{e.preventDefault();finish(!cancelText)});
  dialog.append(icon,heading,messageNode,actions);document.body.append(dialog);dialog.showModal();
 });
 const result=musicDialogChain.then(run,run);musicDialogChain=result.catch(()=>{});return result;
}
