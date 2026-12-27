// Keep frames on this device. Only a parsed serial reaches the stack controller.
(function () {
  'use strict';
  const assets = new URL('vendor/cgl-ocr/',document.currentScript.src);
  let loader;
  function loadEngine(){
    if (window.Tesseract) return Promise.resolve();
    if (!loader) loader=new Promise((resolve,reject)=>{
      const script=document.createElement('script');
      script.src=new URL('tesseract.min.js',assets);
      script.onload=resolve;
      script.onerror=()=>{loader=null;script.remove();reject(Error('Could not load the serial reader.'));};
      document.head.appendChild(script);
    });
    return loader;
  }
  async function reader(){
    await loadEngine();
    const worker=await window.Tesseract.createWorker('eng',1,{
      workerPath:new URL('worker.min.js',assets).href,workerBlobURL:false,
      corePath:assets.href,langPath:assets.href.replace(/\/$/,''),cachePath:'cgl-eng-v1',
      errorHandler:()=>{} // The failed job is handled at the call site.
    });
    await worker.setParameters({tessedit_pageseg_mode:'6',user_defined_dpi:'300'});
    return worker;
  }
  // Match the guide to the visible center of object-fit:cover, including portrait video.
  // A photo can also be scanned in full when the center strip misses the label.
  function frame(source,pass=0,full=false){
    const sw=source.videoWidth||source.naturalWidth,sh=source.videoHeight||source.naturalHeight;
    if (!sw||!sh) throw Error('No camera frame yet.');
    const aspect=source.videoWidth ? source.clientWidth/source.clientHeight : sw/sh;
    const cw=full ? sw : Math.min(sw,sh*aspect)*0.92;
    const ch=full ? sh : Math.min(sh,cw*.225);
    const canvas=document.createElement('canvas');
    // Vary the resampling so a single bad pixel alignment cannot decide the serial.
    const scale=full ? Math.min(1.8,1800/Math.max(sw,sh)) : [896,1024,832][pass%3]/cw;
    canvas.width=Math.round(cw*scale);
    canvas.height=Math.round(ch*scale);
    const ctx=canvas.getContext('2d');
    ctx.imageSmoothingQuality='high';
    ctx.drawImage(source,(sw-cw)/2,(sh-ch)/2,cw,ch,0,0,canvas.width,canvas.height);
    return canvas;
  }
  async function recognize(worker,canvas){
    const {data}=await worker.recognize(canvas,{}, {text:true,blocks:true});
    return CglSerial.candidate(data,canvas.width);
  }
  function mount({onSerial,canScan,full,onFeedback}){
    const el=id=>document.getElementById(id);
    const video=el('capture'), stage=el('viewfinder'), start=el('camera'), photo=el('photo');
    const message=(text,state='')=>{el('reading').textContent=text;stage.dataset.state=state;};
    let stream=null, engine=null, generation=0, timer=0, pass=0, pending=false, suspended=false;
    let gate=CglSerial.tracker(),blocked=false;
    function hold(value){gate.accept(value);blocked=false;}
    const enabled=()=>stream!==null;
    function stop(){
      generation++;clearTimeout(timer);
      stream?.getTracks().forEach(t=>t.stop());
      stream=null;video.srcObject=null;
      stage.hidden=true;start.textContent='Start camera';
      start.setAttribute('aria-pressed','false');
      pending=suspended=false;start.disabled=!canScan();photo.disabled=!canScan();
      el('camera-row').hidden=el('manual').hidden;
      gate=CglSerial.tracker();blocked=false;
    }
    function problem(e){
      stop();
      const reason=e?.name==='NotAllowedError' ? 'Allow camera access for Invsto in your browser and retry.'
        : e?.name==='NotFoundError' ? 'No camera found. Choose a close-up or enter the serial.'
        : e?.name==='NotReadableError' ? 'Camera busy. Close the other camera app and retry.'
        : 'Could not read the camera or photo. Retry or type the serial.';
      onFeedback(reason,true);
    }
    async function getReader(){
      if (!engine) engine=reader().catch(e=>{engine=null;throw e;});
      return engine;
    }
    const later=(token,ms=130)=>{if (token===generation && !suspended) timer=setTimeout(()=>tick(token),ms);};
    async function tick(token){
      if (token!==generation||suspended||!stream) return;
      if (!canScan()||video.readyState<2) return later(token,250);
      try {
        const worker=await getReader();
        if (token!==generation||suspended) return;
        const hit=await recognize(worker,frame(video,pass++));
        if (token!==generation||suspended) return;
        if (!canScan()) return later(token,250);
        if(blocked&&!full())hold('');
        const state=gate.observe(hit);
        if (state==='held') message(full()?'Stack full · Scan a repeat or start a new stack':'Move to the next certificate',blocked?'':'saved');
        if (state==='looking') message(full()?'Stack full · Scan a repeat or start a new stack':'Center SERIAL and the full number');
        if (state==='reading') message('Checking '+hit.value+'…','reading');
        if (state==='ready' || state==='review'){
          hold(hit.value);
          message('Checking '+hit.value+'…','reading');
          const saved=await onSerial(hit.value,state==='review');
          if (token!==generation) return;
          if (!saved){pause();return;}
          if(saved==='skipped'||saved==='full'){
            blocked=saved==='full';
            message(blocked?'Stack full · Start a new stack':'Skipped · Next certificate');
            return later(token,600);
          }
          message((saved==='copy'?'Copy saved · ':'Saved ')+hit.value+(full()?' · Stack full':' · Next certificate'),'saved');
          navigator.vibrate?.(65);
          return later(token,600);
        }
        later(token);
      } catch(e){if(token===generation)problem(e);}
    }
    function pause(){
      if (!stream||suspended) return;
      suspended=true;generation++;clearTimeout(timer);
      message('Paused · Check the serial below');
      el('resume').hidden=false;
    }
    function resume(){
      if (!stream||!suspended||!canScan()) return;
      suspended=false;el('resume').hidden=true;
      message('Center SERIAL in the frame');
      later(++generation);
    }
    async function toggle(){
      if(stream||pending){stop();return;}
      if(!canScan())return;
      if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia){
        onFeedback('Live camera needs HTTPS or localhost. Choose a close-up or enter the serial.',true);
        return;
      }
      const token=++generation;
      onFeedback('');
      pending=true;start.textContent='Stop camera';start.setAttribute('aria-pressed','true');
      photo.disabled=true;
      stage.hidden=false;el('resume').hidden=true;message('Opening rear camera…');
      if (matchMedia('(max-width:760px)').matches) el('scanner').scrollIntoView({block:'start'});
      try {
        const feed=await navigator.mediaDevices.getUserMedia({audio:false,video:{
          facingMode:{ideal:'environment'},width:{ideal:1920},height:{ideal:1080}
        }});
        if(token!==generation){feed.getTracks().forEach(t=>t.stop());return;}
        stream=feed;pending=false;
        feed.getVideoTracks()[0]?.addEventListener('ended',()=>{if(stream===feed)problem({});});
        video.srcObject=feed;await video.play();
        if (token!==generation) return;
        message('Loading the serial reader…');
        await getReader();
        if (token===generation){message('Center SERIAL in the frame');later(token,0);}
      } catch(e){if(token===generation)problem(e);}
    }
    async function fromPhoto(file){
      if (!file||!canScan()||stream||pending) return;
      const token=++generation;
      pending=true;start.disabled=true;photo.disabled=true;
      const url=URL.createObjectURL(file);
      try {
        onFeedback('Reading photo on this device…');
        const source=new Image();source.src=url;
        await source.decode();
        const worker=await getReader();
        if(token!==generation)return;
        const hit=await recognize(worker,frame(source)) || await recognize(worker,frame(source,0,true));
        if(token!==generation)return;
        if(hit) await onSerial(hit.value,true);
        else onFeedback('No single watch serial found. Try a closer photo of the SERIAL line.',true);
      } catch(e){if(token===generation)problem(e);}
      finally {URL.revokeObjectURL(url);if(token===generation)stop();}
    }
    start.onclick=toggle;el('resume').onclick=resume;
    photo.onchange=()=>{const file=photo.files?.[0];photo.value='';void fromPhoto(file);};
    document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});
    window.addEventListener('pagehide',()=>{
      stop();
      const old=engine;engine=null;old?.then(w=>w.terminate()).catch(()=>{});
    });
    function update(){
      if(!canScan()&&!pending&&!stream){start.disabled=photo.disabled=true;return;}
      start.disabled=pending&&!stream&&stage.hidden;
      photo.disabled=!!stream||pending;
    }
    function limitChanged(full){
      if(!stream)return;
      el('resume').hidden=!suspended;
      if(suspended)message('Paused · Check the serial below');
      else if(full)message('Stack full · Scan a repeat or start a new stack','saved');
      else message('Center SERIAL in the frame');
    }
    return {stop,pause,resume,update,enabled,hold,limitChanged,active:()=>!!stream||pending};
  }
  window.CglCamera={mount,frame,reader,recognize};
})();
