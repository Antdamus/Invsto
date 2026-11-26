/* Saved photos and shipping labels are visible independently of packing eligibility. */
(function () {
 'use strict';
 const bucket='tiktok-completion-photos', roots=new Set(), urls=new Map(), images=new WeakMap();
 let db,orderIds=[],records=new Map(),loaded=false,failure=false,generation=0;
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const date=value=>value?new Date(value).toLocaleString():'';
 const observer=typeof IntersectionObserver==='function'?new IntersectionObserver(entries=>{
  for(const entry of entries)if(entry.isIntersecting){observer.unobserve(entry.target);loadThumbnail(entry.target);}
 },{rootMargin:'300px'}):null;

 function placeholder(order){
  const labels=(order.documents||[]).filter(d=>d.kind==='label'&&d.path);
  const labelActions=labels.length?`<div class="tk-attached-labels" aria-label="Shipping labels for order ${esc(order.order_number)}">${labels.map((label,index)=>`<div class="tk-attached-label"><button type="button" class="tk-card-button" data-tk-label-path="${esc(label.path)}" title="${esc(label.filename||'Shipping label PDF')}">View shipping label PDF${labels.length>1?' '+(index+1):''}</button>${labels.length>1?`<small>${esc(label.filename||'Shipping label '+(index+1))}</small>`:''}<span class="tk-attached-label-status" role="status"></span></div>`).join('')}</div>`:'';
  return `<section class="tk-completion-evidence" data-tk-completion-order="${esc(order.id)}" aria-label="Completion photos for order ${esc(order.order_number)}"><header><h3>Completion photos</h3><span>Order ${esc(order.order_number)}</span></header>${labelActions}<div class="tk-completion-evidence-content"><p>Loading completion photos…</p></div></section>`;
 }
 async function openLabel(button){
  if(button.disabled)return;
  const message=button.parentElement.querySelector('[role=status]');
  button.disabled=true;message.textContent='Opening PDF…';
  // Reserve the tab during the click so signing the private file does not trigger popup blocking.
  let tab;
  try{
   tab=window.open('about:blank','_blank');if(tab)tab.opener=null;
   const {data,error}=await db.storage.from('ebay-labels').createSignedUrl(button.dataset.tkLabelPath,120);
   if(error||!data?.signedUrl)throw error||Error('Label unavailable');
   if(tab&&!tab.closed){tab.location.replace(data.signedUrl);message.textContent='Opened in a new tab.';}
   else{
    message.textContent='Your PDF is ready. ';
    const link=document.createElement('a');link.href=data.signedUrl;link.target='_blank';link.rel='noopener';link.textContent='Open shipping label PDF';message.append(link);
   }
  }catch{
   if(tab&&!tab.closed)tab.close();
   message.textContent='Could not open this shipping label. Select the button to retry.';
  }finally{button.disabled=false;}
 }
 async function signed(path){
  const previous=urls.get(path);
  if(previous&&previous.until>Date.now())return previous.promise;
  const entry={until:Date.now()+1500000};
  entry.promise=db.storage.from(bucket).createSignedUrl(path,1800).then(({data,error})=>{
   if(error)throw error;
   if(!data?.signedUrl)throw Error('Photo unavailable');
   return data.signedUrl;
  }).catch(error=>{if(urls.get(path)===entry)urls.delete(path);throw error;});
  urls.set(path,entry);return entry.promise;
 }
 async function loadThumbnail(img){
  const photo=images.get(img);if(!photo||!img.isConnected)return;
  try{const url=await signed(photo.thumbnail_path||photo.path);if(img.isConnected)img.src=url;}
  catch{if(img.isConnected){img.alt='Preview unavailable — open completion photo';img.closest('button').classList.add('preview-unavailable');}}
 }
 async function openPhoto(photo,orderNumber){
  const dialog=document.createElement('dialog');dialog.className='tk-evidence-viewer';dialog.setAttribute('aria-label','Order completion photo');
  dialog.innerHTML=`<header><div><strong>Completion photo</strong><p>Order ${esc(orderNumber)}</p></div><button type="button" aria-label="Close completion photo">Close</button></header><p class="tk-evidence-viewer-status" role="status">Loading completion photo…</p><img alt="Completion photo for order ${esc(orderNumber)}" hidden><p>${esc(date(photo.created_at))}</p>`;
  dialog.querySelector('button').onclick=()=>dialog.close();
  dialog.addEventListener('close',()=>dialog.remove(),{once:true});document.body.append(dialog);dialog.showModal();
  const message=dialog.querySelector('[role=status]'),img=dialog.querySelector('img');
  async function load(){
   message.textContent='Loading completion photo…';
   try{
    const url=await signed(photo.path);if(!dialog.isConnected)return;
    img.onload=()=>{message.textContent='';img.hidden=false;};
    img.onerror=()=>showError();img.src=url;
   }catch{showError();}
  }
  function showError(){
   if(!dialog.isConnected)return;img.hidden=true;message.textContent='Could not load this completion photo. ';
   const retry=document.createElement('button');retry.textContent='Retry';retry.onclick=()=>{urls.delete(photo.path);load();};message.append(retry);
  }
  await load();
 }
 function paint(root){
  for(const section of root.querySelectorAll('[data-tk-completion-order]')){
   const content=section.querySelector('.tk-completion-evidence-content');
   content.querySelectorAll('img').forEach(img=>observer?.unobserve(img));
   if(failure){
    content.innerHTML='<p role="status">Completion photos could not be loaded. <button type="button">Retry photos</button></p>';
    content.querySelector('button').onclick=()=>refresh(orderIds);continue;
   }
   if(!loaded){content.innerHTML='<p>Loading completion photos…</p>';continue;}
   const photos=records.get(section.dataset.tkCompletionOrder)||[];
   if(!photos.length){content.innerHTML='<p class="tk-completion-empty">No completion photos saved.</p>';continue;}
   content.innerHTML='<div class="tk-completion-thumbnails"></div>';
   const grid=content.firstElementChild,orderNumber=section.querySelector('header span').textContent.replace(/^Order /,'');
   photos.forEach((photo,index)=>{
    const figure=document.createElement('figure'),button=document.createElement('button'),img=document.createElement('img'),caption=document.createElement('figcaption');
    button.type='button';button.setAttribute('aria-label',`Open completion photo ${index+1} for order ${orderNumber}`);
    img.alt=`Completion photo ${index+1} for order ${orderNumber}`;img.decoding='async';images.set(img,photo);
    img.onerror=()=>{img.alt='Preview unavailable — open completion photo';button.classList.add('preview-unavailable');};
    caption.textContent=date(photo.created_at);button.append(img);button.onclick=()=>openPhoto(photo,orderNumber);
    figure.append(button,caption);grid.append(figure);if(observer)observer.observe(img);else loadThumbnail(img);
   });
  }
 }
 function render(root){
  if(!root)return;roots.add(root);paint(root);
  root.querySelectorAll('[data-tk-label-path]').forEach(button=>{button.onclick=()=>openLabel(button);});
 }
 function repaint(){for(const root of roots){if(root.isConnected)paint(root);else roots.delete(root);}}
 async function refresh(ids){
  orderIds=[...new Set(ids)];if(!db)return;
  const seq=++generation,next=new Map(),seen=new Map();failure=false;
  try{
   // Read metadata in batches; only sign and load thumbnails near the viewport.
   for(let start=0;start<orderIds.length;start+=100){
    const batch=orderIds.slice(start,start+100);
    for(let offset=0;;offset+=500){
     const {data,error}=await db.from('tiktok_order_completion_photos').select('id,order_id,created_at,payload,photo_attachments')
      .in('order_id',batch).eq('payload->>proof_type','completion_photo').order('created_at',{ascending:false}).order('id',{ascending:false}).range(offset,offset+499);
     if(seq!==generation)return;if(error)throw error;
     for(const event of data||[]){
      if(event.payload?.history_removed||event.payload?.proof_type!=='completion_photo')continue;
      if(!next.has(event.order_id)){next.set(event.order_id,[]);seen.set(event.order_id,new Set());}
      for(const photo of event.photo_attachments||[]){
       if(photo.bucket!==bucket||!photo.path||seen.get(event.order_id).has(photo.path))continue;
       seen.get(event.order_id).add(photo.path);next.get(event.order_id).push({...photo,created_at:photo.created_at||event.created_at});
      }
     }
     if((data||[]).length<500)break;
    }
   }
   if(seq!==generation)return;records=next;loaded=true;repaint();
  }catch{if(seq!==generation)return;failure=true;repaint();}
 }
 function start(client){
  db=client;
  document.addEventListener('tiktok-completion-photos-changed',()=>refresh(orderIds));
  window.addEventListener('focus',()=>{if(orderIds.length)refresh(orderIds);});
 }
 window.TikTokOrderEvidence={start,placeholder,render,refresh};
})();
