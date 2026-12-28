// The watch identifier is the value printed immediately after SERIAL, sometimes on the next line.
// This module has no access to orders, network APIs or the camera.
(function(root) {
  'use strict';
  const normalize = raw => String(raw ?? '').toUpperCase().replace(/[\s./-]+/g, '');
  const valid = s => /^[A-Z0-9]{4,32}$/.test(s) && /\d/.test(s) && !/^\d{16}$/.test(s);
  function extract(text) {
    const lines = String(text).toUpperCase().replace(/\r/g, '').split('\n').map(s => s.trim()).filter(Boolean);
    const matches = [];
    for (let i=0;i<lines.length;i++) {
      const label = /\bSERIAL\b\s*(?:NO\.?|NUMBER|#)?\s*[:;.,=-]?\s*/.exec(lines[i]);
      if (!label) continue;
      const tail = lines[i].slice(label.index+label[0].length);
      const line = tail ? i : i+1;
      const raw = (tail || lines[line] || '').split(/\s+(?:NATURAL|TOTAL|MODEL|CUT|CGL|WATCH|DATE|DIAMONDS|NO\s+REP\w*)\b/)[0]
        .replace(/^[:;.\s]+|[.,;:\s]+$/g,'');
      if (/^(?:CGL|MODEL|DATE|REPORT|TOTAL|NATURAL|CUT|WATCH|SERIAL)/.test(raw)) continue;
      // Read one continuous identifier, allowing short gaps within a printed serial.
      const token = raw.match(/^[A-Z0-9]+(?:[./ -]+[A-Z0-9]+)*/)?.[0] || '';
      const value = normalize(token);
      if (valid(value)) matches.push({value,line,raw:token,clean:token===raw && !/\s/.test(token)});
    }
    return matches.length === 1 ? matches[0] : null;
  }
  function locate(data,width,{singleLine=false}={}) {
    const lines=(data.blocks||[]).flatMap(b=>b.paragraphs||[]).flatMap(p=>p.lines||[])
      .filter(l=>l.text?.trim());
    // Separate adjacent columns before parsing. The terms printed on the facing
    // page often share the serial's baseline, but are several letters away.
    const content=lines.map(line=>{
      if (!line.words?.length) return line.text;
      // A cropped line can have a wide space after the colon. Once the
      // identifier starts, still separate distant fragments from other rows.
      let checkGap=!singleLine;
      return line.words.map((word,i)=>{
        const box=word.bbox,prev=line.words[i-1]?.bbox;
        const gap=checkGap && prev && box && box.x0-prev.x1 > 1.4*Math.max(box.y1-box.y0,prev.y1-prev.y0);
        if (/\d/.test(word.text)) checkGap=true;
        return (gap?' | ':' ')+word.text;
      }).join('').trim();
    });
    const result=extract(lines.length ? content.map((line,i)=>{
      const segments=line.split(' | ');
      const label=segments.findIndex(s=>/\bSERIAL\b/i.test(s));
      if (label>=0) return segments[label];
      return /\bSERIAL\b/i.test(content[i-1]||'') ? segments[0] : line;
    }).join('\n') : data.text);
    if (!result) return null;
    const line=lines[result.line];
    const word=line?.words?.find(w=>normalize(w.text).includes(result.value));
    const confidence=word?.confidence ?? data.confidence ?? 0;
    const inside=!!word?.bbox && word.bbox.x0>6 && word.bbox.x1<width-6;
    const safe=result.clean && inside && confidence>=80 && result.value.length>=6;
    return {hit:{value:result.value,confidence,safe},line,word};
  }
  function candidate(data,width) {
    return locate(data,width)?.hit ?? null;
  }
  // Called only when the image contains more print after the first reading.
  // Require the isolated line to preserve the prefix and actually finish it.
  function checkEnding(first,second) {
    if(second && second.value.length>first.value.length && second.value.startsWith(first.value)){
      return second;
    }
    const best=second && !first.safe && second.confidence>first.confidence ? second : first;
    return {...best,safe:false};
  }
  // Each visible card can be accepted once. Changing cards or clearing the frame rearms capture.
  function tracker() {
    let last='', held='', count=0, good=0, empty=0, attempts=0;
    // Warn once per unresolved certificate, never for a blank viewfinder.
    const waiting=state=>++attempts===5?'retry':state;
    return {
      accept(value) {held=value; last=''; count=good=empty=attempts=0;},
      observe(hit,printed=false) {
        if (!hit) {
          last=''; count=good=0;
          if (printed) {empty=0;return waiting('looking');}
          if (++empty>=2) {held='';attempts=0;}
          return 'looking';
        }
        empty=0;
        if (hit.value===held) {last=''; count=good=attempts=0; return 'held';}
        if (hit.value!==last) {last=hit.value; count=good=0;}
        count++;
        if (hit.safe) good++;
        return good>=2 ? 'ready' : count>=3 ? 'review' : waiting('reading');
      }
    };
  }
  const api={normalize,valid,extract,locate,candidate,checkEnding,tracker};
  if (typeof module!=='undefined' && module.exports) module.exports=api;
  else root.CglSerial=api;
})(globalThis);
