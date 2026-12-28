/* Watch identification belongs to one eBay line. It is separate from certificate and shipping photos. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const bucket = 'order-evidence-photos';
  const maxPhotos = 3;
  const titles = {
    brand: ['Identify the found watch','Save watch'],
    found: ['Identify this watch','Mark item found'],
    watch_found: ['Identify this watch','Mark watch found'],
    bag: ['Identify this watch','Continue'],
    cgl: ['Missing CGL','Set Pending CGL']
  };
  const describe = row => [getBuyerLabel(row),row.order?.order_number,row.item_title].filter(Boolean).join(' · ');
  const photoPaths = id => window.OGOrderWatches?.details?.(id)?.watch_photo_paths || [];
  const photoLabel = 'Serial number not visible';
  let current = null, viewerRun = 0;

  function photoButton(id) {
    const count=photoPaths(id).length;
    return count ? `<button type="button" class="line-cgl-toggle watch-photo-link" data-watch-photo="${escapeHtml(id)}" aria-haspopup="dialog">${photoLabel} · View ${count===1?'photo':'photos'}</button>` : '';
  }

  async function viewPhoto(id) {
    const paths=photoPaths(id), row=state.orders.find(r=>r.id===id);
    if(!row||!paths.length)return;
    const viewer=$('watch-photo-viewer'), images=$('watch-photo-images'), status=$('watch-photo-status');
    const run=++viewerRun;
    $('watch-photo-title').textContent=paths.length===1?'Watch photo':'Watch photos';
    $('watch-photo-item').textContent=describe(row);
    $('watch-photo-close').onclick=()=>viewer.close();
    viewer.onkeydown=e=>e.stopPropagation();
    viewer.onclose=()=>{viewerRun++;images.replaceChildren();};
    status.textContent='Loading…';
    viewer.showModal();
    const results=await Promise.allSettled(paths.map(async (path,index)=>{
      const {data,error}=await supabase.storage.from(bucket).createSignedUrl(path,300);
      if(error||!data?.signedUrl)throw Error();
      if(run!==viewerRun)return;
      const img=new Image();
      img.alt='Photo '+(index+1)+' of this watch';
      img.src=data.signedUrl;
      await img.decode();
      return img;
    }));
    if(run!==viewerRun)return;
    images.replaceChildren(...results.filter(r=>r.status==='fulfilled').map(r=>r.value));
    status.textContent=results.some(r=>r.status==='rejected')?'A photo failed to load. Close and reopen to retry.':'';
  }

  document.addEventListener('click',e=>{
    const button=e.target.closest('[data-watch-photo]');if(!button)return;
    e.preventDefault();e.stopPropagation();
    void viewPhoto(button.dataset.watchPhoto);
  },true);

  // Decode the phone image locally and store only a bounded JPEG, without camera metadata.
  async function jpeg(file) {
    if(!file?.size||file.size>32*1024*1024)throw Error('Choose a photo smaller than 32 MB.');
    const image=new Image(), url=URL.createObjectURL(file);
    try{
      image.src=url;
      await image.decode();
      const scale=Math.min(1,1800/Math.max(image.naturalWidth,image.naturalHeight));
      const canvas=document.createElement('canvas');
      canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));
      canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
      canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
      const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',0.89));
      if(!blob?.size||blob.size>5*1024*1024)throw Error();
      return blob;
    }catch{throw Error('Could not read that photo. Take another or choose a JPG or PNG.');}
    finally{URL.revokeObjectURL(url);}
  }

  function promptForDetails(row,action,save) {
    const dialog=$('pending-cgl-dialog'),form=$('pending-cgl-form'),status=$('pending-cgl-status');
    const model=$('pending-cgl-model'),serial=$('pending-cgl-serial'),preview=$('watch-photo-preview');
    const photos=[], submit=$('pending-cgl-submit');
    let saving=false,reading=false,folder=null,result=null;
    form.reset();
    $('pending-cgl-title').textContent=titles[action][0];submit.textContent=titles[action][1];
    $('pending-cgl-item').textContent=describe(row);
    status.textContent='';
    function controls(){
      dialog.querySelectorAll('button,input').forEach(el=>el.disabled=saving);
      model.disabled=serial.disabled=saving||reading||photos.length>0;
      submit.disabled=saving||reading;
      const numbering=Boolean(model.value.trim()||serial.value.trim());
      $('watch-take-photo').disabled=$('watch-choose-photo').disabled=saving||reading||numbering||photos.length>=maxPhotos;
      preview.hidden=!photos.length;
    }
    function redraw(){
      folder=null;
      preview.replaceChildren();
      photos.forEach((photo,i)=>{
        photo.path=null;
        const card=document.createElement('div'), image=new Image(), remove=document.createElement('button');
        image.src=photo.url;image.alt='Selected watch photo '+(i+1);
        remove.type='button';remove.textContent='Remove';
        remove.setAttribute('aria-label','Remove photo '+(i+1));
        remove.onclick=()=>{
          if(saving||reading)return;
          URL.revokeObjectURL(photo.url);photos.splice(i,1);
          redraw();controls();status.textContent='';
        };
        card.append(image,remove);preview.append(card);
      });
    }
    async function select(event) {
      const input=event.target,files=Array.from(input.files||[]);input.value='';
      if(!files.length||saving||reading)return;
      if(files.length+photos.length>maxPhotos){status.textContent=`Use up to ${maxPhotos} photos per watch.`;return;}
      reading=true;controls();status.textContent='Preparing…';
      try {
        const blobs=[];
        for(const file of files)blobs.push(await jpeg(file));
        if(!dialog.open||dialog.onclose!==finish)return;
        for(const blob of blobs)photos.push({blob,url:URL.createObjectURL(blob)});
        redraw();status.textContent='';
      }catch(error){if(dialog.onclose===finish)status.textContent=error.message;}
      finally{reading=false;if(dialog.onclose===finish)controls();}
    }
    let resolve;
    const done=new Promise(r=>{resolve=r;});
    function finish(){
      for(const p of photos)URL.revokeObjectURL(p.url);
      photos.length=0;preview.replaceChildren();form.reset();controls();dialog.onclose=null;
      resolve(result);
    }
    $('pending-cgl-close').onclick=$('pending-cgl-cancel').onclick=()=>{if(!saving)dialog.close();};
    dialog.oncancel=e=>{if(saving)e.preventDefault();};
    dialog.onkeydown=e=>e.stopPropagation();
    dialog.onclose=finish;
    $('watch-take-photo').onclick=()=>$('watch-camera').click();
    $('watch-choose-photo').onclick=()=>$('watch-file').click();
    $('watch-camera').onchange=$('watch-file').onchange=select;
    form.oninput=()=>{if(!saving&&!reading){status.textContent='';controls();}};
    form.onsubmit=async e=>{
      e.preventDefault();
      if(saving||reading)return;
      const m=model.value.trim(),s=serial.value.trim();
      if(!photos.length){
        if(!m&&!s){status.textContent='Enter a model number or serial number, or add a watch photo.';model.focus();return;}
        for(const field of [model,serial]){
          const value=field.value.trim();
          if(value&&(!/[a-z0-9]/i.test(value)||value.includes('·'))){
            status.textContent='Check the number. Use letters or digits and omit the middle dot.';field.focus();return;
          }
        }
      }
      saving=true;controls();
      try{
        if(photos.length){
          status.textContent='Uploading…';
          folder ||= 'watch-identification/'+row.id+'/'+crypto.randomUUID()+'/';
          for(const [index,photo] of photos.entries()){
            if(photo.path)continue;
            const target=folder+(index+1)+'-of-'+photos.length+'.jpg';
            const {error}=await supabase.storage.from(bucket).upload(target,photo.blob,{contentType:'image/jpeg',upsert:false});
            if(error)throw error;
            photo.path=target;
          }
        }
        status.textContent='Saving…';
        result=await save(photos.length?{_photo_paths:photos.map(p=>p.path)}:{_model:m||null,_serial:s||null});
        dialog.close();
      }catch(error){
        status.textContent=error.message||'Could not save. Try again.';
      }finally{saving=false;controls();}
    };
    controls();dialog.showModal();
    return done;
  }

  async function run(row,action,extra={}) {
    if(current)throw Error('Finish the other watch first.');
    current=row.id;
    async function save(fields) {
      const {data,error}=await supabase.rpc('record_pending_watch',{_order_line_id:row.id,_action:action,...extra,...fields});
      if(error)throw error;
      if(data?.needs_details&&!fields)return null;
      if(data?.watch?.order_line_id!==row.id||!data.watch.is_watch)throw Error('Could not confirm the watch details. Retry.');
      if(action!=='brand')window.OGOrderWatches?.remember?.(data.watch);
      return data;
    }
    try{
      const existing=await save();
      return existing||await promptForDetails(row,action,save);
    }finally{current=null;}
  }

  window.OGWatchDetails={run,photoButton,photoLabel};
})();
