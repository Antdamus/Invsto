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
  function frame(source,pass=0,full=false,includeAbove=false){
    const sw=source.videoWidth||source.naturalWidth,sh=source.videoHeight||source.naturalHeight;
    if (!sw||!sh) throw Error('No camera frame yet.');
    const aspect=source.videoWidth ? source.clientWidth/source.clientHeight : sw/sh;
    const cw=full ? sw : Math.min(sw,sh*aspect)*0.92;
    const ch=full ? sh : Math.min(sh,cw*.225);
    const extra=includeAbove ? Math.min((sh-ch)/2,cw*.1) : 0;
    const canvas=document.createElement('canvas');
    // Vary the resampling so a single bad pixel alignment cannot decide the serial.
    const scale=full ? Math.min(1.8,1800/Math.max(sw,sh)) : [896,1024,832][pass%3]/cw;
    canvas.width=Math.round(cw*scale);
    canvas.height=Math.round((ch+extra)*scale);
    const ctx=canvas.getContext('2d');
    ctx.imageSmoothingQuality='high';
    ctx.drawImage(source,(sw-cw)/2,(sh-ch)/2-extra,cw,ch+extra,0,0,canvas.width,canvas.height);
    return canvas;
  }
  // Block OCR can assign the final digits to the row above, even at high
  // confidence. Compare the area just after the word with the last glyph.
  function hasTail(canvas,box){
    const h=box.y1-box.y0, left=Math.min(h,box.x1);
    const right=Math.min(Math.ceil(h*.85),canvas.width-box.x1-1);
    if(h<6 || right<3) return false;
    const rows=Math.round(h*.7), width=left+1+right;
    const {data}=canvas.getContext('2d').getImageData(box.x1-left,box.y0+Math.round(h*.15),width,rows);
    // Sample the green channel for local contrast under varying phone lighting.
    let low=255,high=0,ink=0;
    for(let y=0;y<rows;y++) for(let x=0;x<left;x++){
      const v=data[(y*width+x)*4+1];
      low=Math.min(low,v);high=Math.max(high,v);
    }
    if(high-low<35) return false;
    for(let y=0;y<rows;y++) for(let x=left+1;x<width;x++){
      if(data[(y*width+x)*4+1]<(low+high)/2) ink++;
    }
    return ink>=h*rows*.07;
  }
  function serialStrip(source,label,line,word){
    // Follow the label's baseline, leaving room to recover missing characters.
    const a=label.bbox,b=line.baseline,h=a.y1-a.y0;
    const x0=Math.max(a.x0-h*.4,0),x1=Math.min(source.width,word.bbox.x1+h*3.5);
    if(h<6 || x1<=x0) return null;
    const slope=b && b.x1>b.x0 ? Math.max(-.14,Math.min(.14,(b.y1-b.y0)/(b.x1-b.x0))) : 0;
    const top=(a.y1+a.y0)/2-h*1.05/2+slope*(x0-(a.x1+a.x0)/2);
    const scale=Math.min(40/h,1800/(x1-x0));
    return alignedStrip(source,x0,top,x1-x0,h*1.05,scale,slope,20);
  }
  function alignedStrip(source,x0,top,width,height,scale,slope,pad=18){
    const strip=document.createElement('canvas');
    strip.width=Math.round(width*scale)+2*pad;
    strip.height=Math.round(height*scale)+2*pad;
    const ctx=strip.getContext('2d');
    ctx.fillStyle='white';ctx.fillRect(0,0,strip.width,strip.height);
    ctx.beginPath();ctx.rect(pad,pad,strip.width-2*pad,strip.height-2*pad);ctx.clip();
    ctx.setTransform(scale,-scale*slope,0,scale,pad-x0*scale,pad-(top-slope*x0)*scale);
    ctx.drawImage(source,0,0);
    return {strip,pad};
  }
  // On tightly printed CGLs the bold heading below SERIAL touches the
  // letters. Use the centers of MODEL and its code to follow the paper's tilt.
  async function belowModel(worker,canvas,{label:a,code:b}){
    const slope=(b.y0+b.y1-a.y0-a.y1)/(b.x0+b.x1-a.x0-a.x1);
    // All distances are relative to the capital height in this layout.
    // The width of MODEL stays more stable under tilt than its box height.
    const h=(a.x1-a.x0)/4.15, left=a.x0-h*.4, start=left+h*5.43;
    if(h<10 || left<0 || a.y0<=1 || b.x0<=a.x1 || Math.abs(slope)>.2)return null;
    const y=(a.y1+a.y0)/2+slope*(left-(a.x0+a.x1)/2);
    const baseline=x=>y+(x-left)*slope;
    const pixels=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
    const sample=(x,offset)=>pixels[(Math.round(baseline(x)+h*offset)*canvas.width+x)*4+1];
    let low=255,high=0;
    for(let x=a.x0;x<a.x1;x++){
      const v=sample(x,0);
      low=Math.min(low,v);high=Math.max(high,v);
    }
    if(high-low<35)return null;
    // Find the end of the number in the upper, unobscured part of the
    // row. Leave its entire last character and stop before a facing column.
    let last=0;
    for(let x=Math.round(start);x<canvas.width && (!last || x-last<h*1.25);x++){
      let ink=0;
      for(let j=.88;j<1.62;j+=.07)if(sample(x,j)<(low+high)/2)ink++;
      if(ink>=2)last=x;
    }
    if(last<=start || last>=canvas.width-6 ||
      Math.max(baseline(left),baseline(last))+h*1.8>=canvas.height)return null;
    const right=last+h*.9;
    const read=async(x,end,size)=>{
      const {strip}=alignedStrip(canvas,x,baseline(x)+h*.68,right-x,h*(end-.68),size/h,slope);
      return (await worker.recognize(strip,{tessedit_pageseg_mode:'7'},{text:true})).data;
    };
    // Require the printed SERIAL label and the same complete value in a
    // second, higher-resolution crop that excludes the label and colon.
    const line=await read(left,1.79,45);
    const hit=CglSerial.extract(line.text);
    if(!hit || hit.wrapped || hit.value.length<6)return null;
    const number=await read(start,1.78,80);
    if(number.text.trim().toUpperCase()!==hit.value)return null;
    const confidence=number.confidence??0;
    return {value:hit.value,confidence,safe:hit.clean && confidence>=80};
  }
  const output={text:true,blocks:true};
  // Level tilted grouped and wrapped serials before scoring individual words.
  function levelSerial(canvas,line){
    const b=line?.baseline;
    if(!b || b.x1<=b.x0)return null;
    const mixed=/\d{2,}\s+[A-Z]+\d{2,}/i.test(line.text);
    if(!mixed && !/(?:\d{2,}\s+\d{2,}|\bSERIAL\s*[:;]?\s*$)/i.test(line.text))return null;
    const angle=Math.atan2(b.y1-b.y0,b.x1-b.x0);
    // A small rotation can blur the narrow gaps between short letter pairs.
    if(Math.abs(angle)<(mixed ? .065 : .04) || Math.abs(angle)>.35)return null;
    const level=document.createElement('canvas');
    level.width=canvas.width;level.height=canvas.height;
    const ctx=level.getContext('2d');
    ctx.fillStyle='white';ctx.fillRect(0,0,level.width,level.height);
    ctx.translate(level.width/2,level.height/2);
    ctx.rotate(-angle);
    ctx.drawImage(canvas,-level.width/2,-level.height/2);
    return level;
  }
  async function verifyInitial(worker,canvas,{prefix,before,digits}){
    // Include the lower hook of letters like J even if the original character
    // box covered just a vertical stroke. Keep the colon and digits outside.
    const h=digits.y1-digits.y0,box=prefix.bbox;
    const left=Math.round(Math.max(0,before.x1+1,Math.min(box.x0-h*.2,digits.x0-h)));
    const right=Math.round(Math.min(digits.x0-1,Math.max(box.x1+h*.14,digits.x0-h*.22)));
    const top=Math.round(digits.y0-h*.12),height=Math.round(h*1.53);
    const width=right-left;
    // Wait for a complete line if the guide clipped the glyph or its neighbors.
    if(width<3 || digits.y0<=0 || Math.max(digits.y1,box.y1)>=canvas.height-1) return false;
    const glyph=document.createElement('canvas');
    glyph.width=2*width;glyph.height=2*height;
    const ctx=glyph.getContext('2d');
    ctx.fillStyle='white';ctx.fillRect(0,0,glyph.width,glyph.height);
    ctx.drawImage(canvas,left,top,width,height,0,0,glyph.width,glyph.height);
    const {data}=await worker.recognize(glyph,{
      tessedit_pageseg_mode:'10',tessedit_char_whitelist:'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
    },{text:true});
    const value=data.text.trim();
    const alphanumeric=/^[A-Z0-9]$/i.test(prefix.text);
    const conflict=alphanumeric && prefix.text.toUpperCase()!==value && prefix.confidence>=80;
    if(conflict || !/^[A-Z0-9]$/.test(value) || !(data.confidence>=80)){
      prefix.confidence=0;
      return alphanumeric;
    }
    prefix.text=value;
    prefix.confidence=data.confidence;
    return true;
  }
  // OCR can assign two copies of a letter to the same patch of ink. Only
  // consider dropping one if the smaller box is mostly inside the other.
  function sharedGlyph(word){
    const symbols=word.symbols||[],text=word.text.toUpperCase();
    if(symbols.length!==text.length)return null;
    for(let i=1;i<symbols.length;i++){
      const a=symbols[i-1].bbox,b=symbols[i].bbox;
      if(!a || !b || text[i]!==text[i-1])continue;
      const overlap=Math.min(a.x1,b.x1)-Math.max(a.x0,b.x0);
      if(overlap>Math.min(a.x1-a.x0,b.x1-b.x0)*.6)return text.slice(0,i)+text.slice(i+1);
    }
    return null;
  }
  async function readGroup(worker,canvas,box,size){
    const h=box.y1-box.y0,w=box.x1-box.x0+h*.36;
    const strip=document.createElement('canvas'),pad=18,scale=size/h;
    strip.width=Math.round(w*scale)+2*pad;
    strip.height=Math.round(h*1.36*scale)+2*pad;
    const ctx=strip.getContext('2d');
    ctx.fillStyle='white';ctx.fillRect(0,0,strip.width,strip.height);
    ctx.drawImage(canvas,box.x0-h*.18,box.y0-h*.18,w,h*1.36,pad,pad,strip.width-2*pad,strip.height-2*pad);
    const {data}=await worker.recognize(strip,{
      tessedit_pageseg_mode:'7',tessedit_char_whitelist:'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
    },{text:true});
    return data;
  }
  async function verifyGroups(worker,canvas,groups){
    for(const word of groups){
      const box=word.bbox,h=box.y1-box.y0;
      if(h<8 || box.y0<=0 || box.y1>=canvas.height-1)return false;
      const text=word.text.toUpperCase();
      if(text.length<2 || !/[A-Z]/.test(text))continue;
      const single=sharedGlyph(word);
      if(!single && word.confidence>=80)continue;
      // Re-read just this group. Try a second scale for weak recognition,
      // but never override a confident disagreement or guess missing letters.
      let data=await readGroup(worker,canvas,box,80);
      if(data.confidence<80)data=await readGroup(worker,canvas,box,50);
      const value=data.text.trim().toUpperCase();
      if(value!==(single||text) || !(data.confidence>=80))word.confidence=0;
      else {word.text=value;word.confidence=data.confidence;}
    }
    return true;
  }
  // A value on the next row often shares its word box with the colon.
  // Separate the punctuation using the detected character boundaries, then
  // read the isolated value without having to recognize the label a second time.
  async function verifyWrapped(worker,canvas,{hit,word}){
    const box=word.bbox,h=box.y1-box.y0;
    if(box.y0<=0 || box.y1>=canvas.height-1 || box.x0<=6 || box.x1>=canvas.width-6)return null;
    const tail=hasTail(canvas,box);
    if(hit.safe && !tail)return hit;
    const [mark,first]=word.symbols||[];
    let left=box.x0;
    if(/^[:;.,'"‘’“”=-]/.test(word.text)){
      if(!mark?.bbox || !first?.bbox || mark.bbox.x1>=first.bbox.x0)return {...hit,safe:false};
      left=Math.round((mark.bbox.x1+first.bbox.x0)/2);
    }
    const top=Math.round(box.y0-h*.07),height=Math.round(h*1.14);
    const width=Math.min(canvas.width,Math.round(box.x1+h*.7))-left;
    if(h<8 || width<=0)return {...hit,safe:false};
    const strip=document.createElement('canvas'),pad=18;
    strip.width=Math.round(width*1.15)+2*pad;
    strip.height=Math.round(height*1.15)+2*pad;
    const ctx=strip.getContext('2d');
    ctx.fillStyle='white';ctx.fillRect(0,0,strip.width,strip.height);
    ctx.drawImage(canvas,left,top,width,height,pad,pad,strip.width-2*pad,strip.height-2*pad);
    const {data}=await worker.recognize(strip,{tessedit_pageseg_mode:'7'},output);
    const value=data.text.trim().toUpperCase(),confidence=data.confidence??0;
    // Do not shorten the original or silently replace an unrelated reading.
    if(!CglSerial.valid(value) || !(confidence>=80) || value.length<6 ||
       value.length<hit.value.length || !value.startsWith(hit.value.slice(0,-2)))return {...hit,safe:false};
    const checked={value,confidence,safe:true};
    return tail ? CglSerial.checkEnding(hit,checked) : checked;
  }
  async function verifyEnding(worker,canvas,read){
    const {hit,line,word}=read;
    if(read.wrapped && word?.text && word.bbox)return verifyWrapped(worker,canvas,read);
    if(!word?.bbox || !hasTail(canvas,word.bbox)) return hit;
    const label=line.words.find(w=>/\bSERIAL\b/i.test(w.text));
    const crop=label?.bbox && serialStrip(canvas,label,line,word);
    if(!crop) return CglSerial.checkEnding(hit,null);
    const {strip,pad}=crop;
    const second=await worker.recognize(strip,{tessedit_pageseg_mode:'7'},output);
    const checked=CglSerial.locate(second.data,strip.width-pad,{singleLine:true});
    if(checked?.word?.bbox && hasTail(strip,checked.word.bbox)) checked.hit.safe=false;
    return CglSerial.checkEnding(hit,checked?.hit);
  }
  async function readFrame(worker,canvas,above){
    let {data}=await worker.recognize(canvas,{},output);
    const label=CglSerial.serialLine(data);
    // The user may center the number with its label just outside the guide.
    // Only accept a matching continuation with an actual SERIAL label above.
    if(!label && above){
      const orphan=/^\s*[:;"'‘’“”]\s*([A-Z0-9]{6,32})\s*$/im.exec(data.text);
      if(orphan && CglSerial.valid(orphan[1].toUpperCase())){
        const expanded=await readFrame(worker,above());
        const same=expanded.wrapped && expanded.hit?.value===orphan[1].toUpperCase();
        return {hit:same?expanded.hit:null,printed:true};
      }
    }
    const level=levelSerial(canvas,label);
    if(level){
      canvas=level;
      data=(await worker.recognize(canvas,{},output)).data;
    }
    const initial=CglSerial.initial(data);
    if(initial && !await verifyInitial(worker,canvas,initial)) return {hit:null,printed:true};
    let read=CglSerial.locate(data,canvas.width);
    if(read?.word?.groups){
      if(!await verifyGroups(worker,canvas,read.word.groups))return {hit:null,printed:true};
      read=CglSerial.locate(data,canvas.width);
    }
    const hit=read ? await verifyEnding(worker,canvas,read) : null;
    if(!hit?.safe){
      const model=CglSerial.modelLine(data);
      // With the serial near the top of the guide the model may be clipped.
      if(above && (model?.label.y0<=1 || (!model && !label && /CUT\s*AND\s*SHAPE/i.test(data.text)))){
        const expanded=await readFrame(worker,above());
        if(expanded.belowModel)return expanded;
      }
      if(model){
        const recovered=await belowModel(worker,canvas,model);
        if(recovered)return {hit:recovered,printed:true,belowModel:true};
      }
    }
    return {hit,wrapped:read?.wrapped,printed:!!level || /\b(?:SERIAL|MODEL|MOVEMENT|DIAMONDS|WATCH|CGL|CUT\s*AND\s*SHAPE)\b/i.test(data.text)};
  }
  async function recognize(worker,canvas){
    return (await readFrame(worker,canvas)).hit;
  }
  function scanSounds(button){
    const Audio=window.AudioContext||window.webkitAudioContext;
    const key='invsto.cgl.scanSounds';
    let context,enabled=true;
    try{enabled=localStorage.getItem(key)!=='off';}catch{}
    function render(){
      button.hidden=!Audio;
      button.setAttribute('aria-pressed',String(enabled));
      button.title=enabled?'Mute scan sounds':'Enable scan sounds';
    }
    // Unlock on the tap, before requesting the camera or waiting on recognition.
    function arm(){
      if(!enabled||!Audio)return;
      try{
        if(!context||context.state==='closed')context=new Audio();
        if(context.state!=='running')context.resume().catch(()=>{});
      }catch{} // Sound must never block a scan.
    }
    function close(){
      context?.close().catch(()=>{});
      context=null;
    }
    button.onclick=()=>{
      enabled=!enabled;
      try{localStorage.setItem(key,enabled?'on':'off');}catch{}
      if(enabled)arm();else close();
      render();
    };
    render();
    window.addEventListener('pagehide',close);
    function play(saved){
      if(!enabled||document.hidden||context?.state!=='running')return;
      try{
        const now=context.currentTime;
        function tone(start,length,from,to){
          const osc=context.createOscillator(),volume=context.createGain();
          osc.frequency.setValueAtTime(from,start);
          osc.frequency.exponentialRampToValueAtTime(to,start+length);
          volume.gain.setValueAtTime(0,start);
          volume.gain.linearRampToValueAtTime(.18,start+.008);
          volume.gain.setValueAtTime(.18,start+length-.035);
          volume.gain.linearRampToValueAtTime(0,start+length);
          osc.connect(volume);volume.connect(context.destination);
          osc.start(start);osc.stop(start+length);
        }
        if(saved)tone(now,.15,830,1450);
        else {tone(now,.105,430,345);tone(now+.18,.105,430,345);}
      }catch{} // The on-screen result remains available without audio.
    }
    return {arm,play};
  }
  function mount({onSerial,canScan,full,onFeedback}){
    const el=id=>document.getElementById(id);
    const video=el('capture'), stage=el('viewfinder'), start=el('camera'), photo=el('photo');
    const sounds=scanSounds(el('scan-sound'));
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
        const index=pass++;
        const {hit,printed}=await readFrame(worker,frame(video,index),()=>frame(video,index,false,true));
        if (token!==generation||suspended) return;
        if (!canScan()) return later(token,250);
        if(blocked&&!full())hold('');
        const state=gate.observe(hit,printed);
        if (state==='retry'){
          message('Move closer · Center the full SERIAL line','reading');
          sounds.play(false);
          return later(token,650);
        }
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
      sounds.arm();
      suspended=false;el('resume').hidden=true;
      message('Center SERIAL in the frame');
      later(++generation);
    }
    async function toggle(){
      if(stream||pending){stop();return;}
      if(!canScan())return;
      sounds.arm();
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
    photo.onclick=sounds.arm;
    el('manual').addEventListener('submit',sounds.arm);
    el('place-copy').addEventListener('click',sounds.arm);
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
    return {stop,pause,resume,update,enabled,hold,limitChanged,sound:sounds.play,active:()=>!!stream||pending};
  }
  window.CglCamera={mount,frame,reader,recognize};
})();
