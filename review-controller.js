import { projectAnchor } from './zoom-interaction.js';

const params = new URLSearchParams(location.search);
const project = params.get('project');
const localDemo = ['localhost','127.0.0.1'].includes(location.hostname) && !params.has('project') && !params.has('v') && (!params.has('model') || ['./model.glb','./dist/current/model.glb'].includes(params.get('model')));
const localPersistent = localDemo && params.get('localReview') === '1';
let revision = localDemo ? 'local-demo' : params.get('v');
const api = (params.get('api') || window.CLOUD_MVP_CONFIG?.apiBaseUrl || '').replace(/\/$/, '');
const viewer = document.querySelector('#modelViewer'), shell = document.querySelector('#viewerShell');
const validId = s => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(s || '');
const configuredApi = (window.CLOUD_MVP_CONFIG?.apiBaseUrl || '').replace(/\/$/, '');
const localApi = /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(api) && ['localhost','127.0.0.1'].includes(location.hostname);
if (viewer && shell && (localDemo || (validId(project) && validId(revision) && api && (api === configuredApi || localApi)))) {
  if (localPersistent) {
    const metadataUrl = params.get('model') === './dist/current/model.glb' ? './dist/current/metadata.json' : './metadata.json';
    fetch(metadataUrl, {cache:'no-store'}).then(r => { if (!r.ok) throw new Error('Validated model metadata unavailable.'); return r.json(); }).then(metadata => {
      if (!/^[a-f0-9]{64}$/i.test(metadata.output?.sha256 || '')) throw new Error('Model identity unavailable.');
      revision = metadata.output.sha256; setup();
    }).catch(error => { const alert=document.createElement('div');alert.className='review-local-error';alert.setAttribute('role','alert');alert.textContent=`Local review unavailable: ${error.message}`;shell.append(alert); });
  } else setup();
}

function setup() {
  const expectedModel = `${api}/api/projects/${encodeURIComponent(project)}/model`;
  if (!localDemo && params.get('model') !== expectedModel) return;
  const base = `${api}/api/projects/${encodeURIComponent(project)}`;
  let authorized = false, signedIn = false, owner = false, active = false, selected = null, draft = null, down = null, forwarding = false, comments = [], filter = 'open', frame = 0, fetching = null, latestRevision = null, authGeneration = 0;
  const panel = document.createElement('aside'); panel.className = 'review-panel'; panel.hidden = true;
  panel.innerHTML = `<header><strong>Review</strong><button data-action="close" aria-label="Close review">×</button></header><p class="review-status" aria-live="polite"></p><div class="review-auth"><button data-action="signin">Sign in to review</button></div><button data-action="retry" hidden>Retry review access</button><div class="review-content" hidden><div class="review-filters"><button data-filter="open">Open</button><button data-filter="resolved">Resolved</button></div><div class="review-list"></div><details class="review-access" hidden><summary>Reviewer access</summary><p>Enter an authenticated user's Clerk ID.</p><form><input name="subject" placeholder="user_…" required maxlength="105"><button>Grant</button></form><div></div></details></div>`;
  if (localDemo) { const badge = document.createElement('p'); badge.className = 'review-demo-label'; badge.textContent = localPersistent ? 'LOCAL DEVELOPMENT MODE — stored in this browser' : 'LOCAL DEMO / UNSAVED — cleared on reload'; panel.querySelector('header').after(badge); }
  const overlay = document.createElement('div'); overlay.className = 'review-overlay';
  const card = document.createElement('div'); card.className = 'review-card'; card.hidden = true;
  shell.append(overlay, panel, card);
  const status = panel.querySelector('.review-status'), content = panel.querySelector('.review-content'), list = panel.querySelector('.review-list'), access = panel.querySelector('.review-access');
  const button = document.createElement('button'); button.type='button'; button.dataset.tool='comment'; button.setAttribute('aria-label','Comment'); button.setAttribute('aria-pressed','false'); button.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h16v12H9l-5 4Z"/></svg><span>Comment</span>';
  function attach() { const rail = shell.querySelector('.viewer-tool-rail'); if (!rail) return false; rail.append(button); rail.addEventListener('click', e => { if (e.target.closest('button') !== button) setActive(false); if (!shell.querySelector('[data-tool="section"][aria-pressed="true"]') && card.hidden && (draft || selected)) renderCard(); redraw(); }); return true; }
  if (!attach()) { const observer = new MutationObserver(() => { if (attach()) observer.disconnect(); }); observer.observe(shell,{childList:true}); }
  function setActive(value) { active=value; down=null; button.setAttribute('aria-pressed',String(value)); }
  function message(value) { status.textContent=value; }
  async function request(path, body) {
    if (localDemo) {
      if (localPersistent) {
        const key = `tri-labs-local-review-v1:${revision}`;
        let saved;
        try { saved=JSON.parse(localStorage.getItem(key) || '[]'); if(!Array.isArray(saved)) throw new Error(); }
        catch { throw new Error('Local review storage could not be read.'); }
        if (!body && path === '/comments') return {revision,comments:saved};
        if (body && path === '/comments') {
          if (saved.some(item=>item.id===body.id)) throw new Error('Comment already exists.');
          saved.push({id:body.id,revision,anchor:{modelId:'local-model',revision,position:body.position,validity:'valid'},arrow:body.arrow,text:body.text,author:'Local user',createdAt:new Date().toISOString(),resolved:false,version:1,replies:[]});
        } else {
          const match=path.match(/^\/comments\/([^/]+)(\/replies)?$/), comment=saved.find(item=>item.id===match?.[1]);
          if(!comment || !body) throw new Error('Local comment not found.');
          if(match[2]) { if(comment.replies.some(item=>item.id===body.id)) throw new Error('Reply already exists.'); comment.replies.push({id:body.id,text:body.text,author:'Local user',createdAt:new Date().toISOString()}); }
          else { if(comment.version!==body.version) throw new Error('Comment changed; reload and try again.');comment.resolved=body.resolved;comment.version++; }
        }
        try { localStorage.setItem(key,JSON.stringify(saved)); } catch { throw new Error('Local review could not be saved.'); }
        return {ok:true};
      }
      if (!body && path === '/comments') return { revision, comments };
      if (body && path === '/comments') { comments.push({ id:body.id, revision, anchor:{modelId:'local-demo', revision, position:body.position, validity:'valid'}, arrow:body.arrow, text:body.text, author:'Local demo', createdAt:new Date().toISOString(), resolved:false, version:1, replies:[] }); return {ok:true}; }
      const match = path.match(/^\/comments\/([^/]+)(\/replies)?$/), comment = comments.find(item => item.id === match?.[1]);
      if (!comment || !body) throw new Error('Local comment not found.');
      if (match[2]) comment.replies.push({id:body.id,text:body.text,author:'Local demo',createdAt:new Date().toISOString()});
      else { comment.resolved=body.resolved; comment.version++; }
      return {ok:true};
    }
    const token = await window.CloudAuth.token();
    const response = await fetch(base+path,{method: body ? 'POST':'GET',headers:{Authorization:`Bearer ${token}`,...(body ? {'Content-Type':'application/json'}:{})},...(body ? {body:JSON.stringify(body)}:{})});
    const data = await response.json().catch(()=>({})); if (!response.ok) throw Object.assign(new Error(data.error || `Review request failed (${response.status}).`),{status:response.status}); return data;
  }
  async function refresh() {
    if (!authorized) return;
    // A mutation must observe a fresh read even if an earlier poll is in flight.
    while (fetching) { await fetching; if (!authorized) return; }
    const generation=authGeneration;
    const pending=(async()=>{
      try { const data=await request('/comments'); if (generation!==authGeneration || !authorized) return; content.hidden=false; panel.querySelector('[data-action="retry"]').hidden=true; latestRevision=data.revision; comments=data.comments; message(latestRevision !== revision ? 'Model revision changed. Reload before placing comments.' : ''); render(); }
      catch(e) { if (generation!==authGeneration) return; if (e.status===401 || e.status===403) { authorized=false; content.hidden=true; panel.querySelector('[data-action="retry"]').hidden=!signedIn; setActive(false); comments=[]; selected=null; draft=null; overlay.replaceChildren(); card.replaceChildren(); card.hidden=true; access.hidden=true; } message(e.message); }
    })();
    fetching=pending;
    try { await pending; } finally { if(fetching===pending) fetching=null; }
  }
  async function refreshAccess() {
    const generation=authGeneration;
    try { const data=await request('/reviewers'); if(generation!==authGeneration || !authorized) return; owner=true; access.hidden=false; const container=access.querySelector('div'); container.replaceChildren(); for(const reviewer of data.reviewers) { const row=document.createElement('div'), label=document.createElement('span'), revoke=document.createElement('button'); label.textContent=reviewer.subject; revoke.textContent='Revoke'; revoke.addEventListener('click',async()=>{try{await request('/reviewers',{action:'revoke',subject:reviewer.subject}); await refreshAccess();}catch(e){message(e.message);}}); row.append(label,revoke);container.append(row); } }
    catch(e) { if(generation!==authGeneration) return; owner=false; access.hidden=true; if(e.status!==403) message(e.message); }
  }
  function text(tag, value, cls) { const el=document.createElement(tag); if(cls) el.className=cls; el.textContent=value; return el; }
  const date = value => new Date(value).toLocaleString();
  function render() {
    list.replaceChildren();
    for (const b of panel.querySelectorAll('[data-filter]')) b.setAttribute('aria-pressed',String(b.dataset.filter===filter));
    for(const c of comments.filter(c => c.resolved === (filter==='resolved'))) {
      const row=document.createElement('button'); row.className='review-row'; row.setAttribute('aria-pressed',String(selected===c.id));
      row.append(text('strong',c.text),text('small',`${c.author} · ${date(c.createdAt)} · ${c.replies.length} replies${c.anchor.validity !== 'valid' ? ' · Needs review' : ''}`));
      row.addEventListener('click',()=>{selected=c.id; draft=null; if(c.anchor.validity==='valid' && latestRevision===revision && viewer.loaded){const p=c.anchor.position; viewer.cameraTarget=`${p.x}m ${p.y}m ${p.z}m`;} render();}); list.append(row);
    }
    draw(); if (!card.contains(document.activeElement)) renderCard();
  }
  function draw() {
    frame=0; overlay.replaceChildren(); if (!authorized || latestRevision!==revision || !viewer.loaded || shell.querySelector('[data-tool="section"][aria-pressed="true"]')) { card.hidden=true; return; }
    const rect=shell.getBoundingClientRect();
    const values=comments.filter(c=>c.anchor.validity==='valid').map((c,i)=>({c,p:c.anchor.position,label:String(i+1)})); if(draft) values.push({p:draft.position,label:'+'});
    for(const {c,p,label} of values) { const point=projectAnchor(viewer,p); if(!point || point.x<rect.left || point.x>rect.right || point.y<rect.top || point.y>rect.bottom) continue;
      const marker=document.createElement('button'); marker.type='button'; marker.dataset.anchorId=c?.id || 'draft'; marker.className='review-marker'+(c?.id===selected?' selected':''); marker.textContent=label; marker.style.left=`${point.x-rect.left}px`; marker.style.top=`${point.y-rect.top}px`; marker.setAttribute('aria-label',c ? `Comment ${label}`:'New comment'); marker.addEventListener('click',e=>{e.stopPropagation();if(c){selected=c.id;draft=null;render();}}); overlay.append(marker);
    }
    const current=draft?.position || comments.find(c=>c.id===selected && c.anchor.validity==='valid')?.anchor.position;
    if(current && !card.hidden) {const p=projectAnchor(viewer,current);if(p){const x=Math.max(8,Math.min(rect.width-280,p.x-rect.left+36)), y=Math.max(8,Math.min(rect.height-card.offsetHeight-8,p.y-rect.top-20)); card.style.left=`${x}px`;card.style.top=`${y}px`; if(card.classList.contains('leader')) {const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('class','review-leader');svg.innerHTML='<defs><marker id="review-arrow" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto"><path d="M0,0 L6,3 L0,6 Z" fill="#527b70"/></marker></defs><line marker-end="url(#review-arrow)" stroke="#527b70" stroke-width="2"/>';const line=svg.querySelector('line');line.setAttribute('x1',x);line.setAttribute('y1',y+20);line.setAttribute('x2',p.x-rect.left);line.setAttribute('y2',p.y-rect.top);overlay.prepend(svg);}}}
  }
  function redraw(){if(!frame) frame=requestAnimationFrame(draw);}
  function renderCard() {
    card.replaceChildren(); const c=comments.find(c=>c.id===selected); card.hidden=(!draft && !c) || latestRevision!==revision || (c && c.anchor.validity!=='valid'); if(card.hidden) return;
    if(draft) {
      card.append(text('strong','New comment')); const form=document.createElement('form'), area=document.createElement('textarea'); area.required=true;area.maxLength=2000;area.placeholder='Write a note…';const label=document.createElement('label'), check=document.createElement('input'); check.type='checkbox'; label.append(check,document.createTextNode(' Show arrow leader'));const save=text('button','Save');save.type='submit';const cancel=text('button','Cancel');cancel.type='button';cancel.onclick=()=>{draft=null;card.replaceChildren();render();}; form.append(area,label,save,cancel); form.onsubmit=async e=>{e.preventDefault();save.disabled=true;try{await request('/comments',{id:draft.id,revision,position:draft.position,arrow:check.checked,text:area.value});draft=null;card.replaceChildren();setActive(false);await refresh();}catch(err){message(err.message);save.disabled=false;}}; card.append(form); card.classList.remove('leader');check.onchange=()=>{card.classList.toggle('leader',check.checked);redraw();};
    } else {
      card.classList.toggle('leader',c.arrow); card.append(text('strong',c.text),text('small',`${c.author} · ${date(c.createdAt)}`)); for(const r of c.replies) {const item=text('p',r.text);item.append(text('small',`${r.author} · ${date(r.createdAt)}`));card.append(item);}
      const form=document.createElement('form'), area=document.createElement('textarea');area.required=true;area.maxLength=2000;area.placeholder='Reply…';const send=text('button','Reply');send.type='submit';form.append(area,send);form.onsubmit=async e=>{e.preventDefault();send.disabled=true;try{await request(`/comments/${c.id}/replies`,{id:crypto.randomUUID(),text:area.value});card.replaceChildren();await refresh();}catch(err){message(err.message);send.disabled=false;}};const resolve=text('button',c.resolved?'Reopen':'Resolve'); resolve.onclick=async()=>{resolve.disabled=true;try{await request(`/comments/${c.id}`,{resolved:!c.resolved,version:c.version});card.replaceChildren();await refresh();}catch(err){message(err.message);card.replaceChildren();await refresh();}}; card.append(form,resolve);
    } redraw();
  }
  button.addEventListener('click',()=>{panel.hidden=false;document.dispatchEvent(new Event('review-panel-open'));if(!authorized){message(signedIn ? 'Review access required. Ask the owner for access or retry.' : 'Sign in with review access to add comments.');return;} if(!document.querySelector('#planeControls')?.hidden) document.querySelector('[data-tool="plane"]')?.click(); const pen=shell.querySelector('[data-tool="pen"][aria-pressed="true"]');pen?.click();setActive(!active);if(active)message('Click a model surface to place a comment.');});
  panel.querySelector('[data-action="close"]').onclick=()=>{panel.hidden=true;setActive(false);}; panel.querySelector('[data-action="signin"]').onclick=()=>window.CloudAuth.signIn();
  async function retryAccess() { if (!signedIn || authorized || fetching) return; authorized=true; await refresh(); if (authorized) await refreshAccess(); }
  panel.querySelector('[data-action="retry"]').onclick=()=>void retryAccess();
  panel.querySelectorAll('[data-filter]').forEach(b=>b.onclick=()=>{filter=b.dataset.filter;render();});
  access.querySelector('form').onsubmit=async e=>{e.preventDefault();const input=e.currentTarget.elements.subject;try{await request('/reviewers',{action:'grant',subject:input.value.trim()});input.value='';await refreshAccess();}catch(err){message(err.message);}};
  window.addEventListener('pointerdown',e=>{if(forwarding || !active || e.pointerType!=='mouse' || e.button!==0 || !e.composedPath().includes(viewer))return;down={id:e.pointerId,x:e.clientX,y:e.clientY,event:e,target:e.composedPath()[0],moved:false};e.stopImmediatePropagation();e.preventDefault();},true);
  window.addEventListener('pointermove',e=>{if(!down || down.id!==e.pointerId || down.moved || Math.hypot(e.clientX-down.x,e.clientY-down.y)<=5)return;down.moved=true;const o=down.event;forwarding=true;try{down.target.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,composed:true,cancelable:true,pointerId:o.pointerId,pointerType:o.pointerType,isPrimary:o.isPrimary,button:o.button,buttons:o.buttons,clientX:o.clientX,clientY:o.clientY,ctrlKey:o.ctrlKey,shiftKey:o.shiftKey,altKey:o.altKey,metaKey:o.metaKey}));}finally{forwarding=false;}},true);
  window.addEventListener('pointercancel',()=>{down=null;},true);
  window.addEventListener('pointerup',e=>{const start=down;down=null;if(!active || !start || start.id!==e.pointerId || start.moved || !e.composedPath().includes(viewer))return;e.stopImmediatePropagation();e.preventDefault();if(!viewer.loaded || latestRevision!==revision){message('Reload the current model before placing comments.');return;}const hit=viewer.positionAndNormalFromPoint(e.clientX,e.clientY);if(!hit?.position){selected=null;draft=null;render();return;}const {x,y,z}=hit.position;if(![x,y,z].every(Number.isFinite))return;draft={id:crypto.randomUUID(),position:{x,y,z}};selected=null;render();card.querySelector('textarea')?.focus();},true);
  viewer.addEventListener('dblclick',e=>{if(active){e.stopImmediatePropagation();e.preventDefault();}},true);
  viewer.addEventListener('click',()=>{if(!active && (selected || draft)){selected=null;draft=null;card.replaceChildren();render();}});
  window.addEventListener('keydown',e=>{if(e.key==='Escape'){draft=null;selected=null;card.replaceChildren();setActive(false);render();}});
  // The renderer may settle its camera matrix after the event on heavy models.
  let cameraSettleTimer;
  viewer.addEventListener('camera-change',()=>{redraw();clearTimeout(cameraSettleTimer);cameraSettleTimer=setTimeout(redraw,1200);});viewer.addEventListener('load',redraw);new ResizeObserver(redraw).observe(shell);
  // Some model-viewer camera updates occur after camera-change, especially during
  // wheel damping. Refresh visible annotations without scheduling model renders.
  const markerTimer=setInterval(()=>{if(document.hidden) return; const marker=overlay.querySelector('.review-marker'); if(!marker) return; const position=marker.dataset.anchorId==='draft' ? draft?.position : comments.find(c=>c.id===marker.dataset.anchorId)?.anchor.position; if(!position) return; const p=projectAnchor(viewer,position), r=marker.getBoundingClientRect(); if(p && Math.hypot(r.left+r.width/2-p.x,r.top+r.height/2-p.y)>.5) draw();},200);
  window.addEventListener('pagehide',()=>{clearInterval(markerTimer);clearTimeout(cameraSettleTimer);},{once:true});
  new MutationObserver(()=>{setActive(false);draft=null;selected=null;latestRevision=localDemo ? revision : null;if(localDemo) comments=[];render();}).observe(viewer,{attributes:true,attributeFilter:['src']});
  if (localDemo) { authorized=true; latestRevision=revision; panel.querySelector('.review-auth').hidden=true; content.hidden=false; window.__localReviewAnchors = () => comments.map(c => ({id:c.id, position:{...c.anchor.position}})); if(localPersistent) void refresh(); else render(); }
  else { window.CloudAuth.init(api,state=>{++authGeneration;signedIn=state.status==='signed-in';authorized=signedIn;panel.querySelector('.review-auth').hidden=signedIn;panel.querySelector('[data-action="retry"]').hidden=true;content.hidden=!signedIn;if(authorized){void refresh();void refreshAccess();}else{setActive(false);comments=[];selected=null;draft=null;card.replaceChildren();access.hidden=true;latestRevision=null;render();message(state.message || (state.status==='signed-out'?'Sign in to review.':''));}}).catch(e=>message(e.message));
    const timer=setInterval(()=>{if(!document.hidden) { if (authorized) void refresh(); else if (signedIn) void retryAccess(); }},4000);window.addEventListener('pagehide',()=>clearInterval(timer),{once:true}); }
}

