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
      const label = /\bSERIAL\b[’']?\s*(?:NO\.?|NUMBER|#)?\s*[:;.,=-]?\s*/.exec(lines[i]);
      if (!label) continue;
      const tail = lines[i].slice(label.index+label[0].length);
      const line = tail ? i : i+1;
      const printed=tail || lines[line] || '';
      // At the start of a new row the printed colon can look like a quote.
      // Allow a proposed value, but require a second read before auto-saving.
      const uncertainMark=!tail && /^["'‘’“”=-]/.test(printed);
      const raw = (uncertainMark ? printed.slice(1) : printed).split(/\s+(?:NATURAL|TOTAL|MODEL|CUT|CGL|WATCH|DATE|DIAMONDS|NO\s+REP\w*)\b/)[0]
        .replace(/^[:;.\s]+|[.,;:\s]+$/g,'');
      if (/^(?:CGL|MODEL|DATE|REPORT|TOTAL|NATURAL|CUT|WATCH|SERIAL)/.test(raw)) continue;
      // Read one continuous identifier, allowing short gaps within a printed serial.
      const token = raw.match(/^[A-Z0-9]+(?:[./ -]+[A-Z0-9]+)*/)?.[0] || '';
      const value = normalize(token);
      if (valid(value)) matches.push({value,line,raw:token,clean:token===raw && !uncertainMark,wrapped:!tail});
    }
    return matches.length === 1 ? matches[0] : null;
  }
  const linesOf=data=>(data.blocks||[]).flatMap(b=>b.paragraphs||[]).flatMap(p=>p.lines||[])
    .filter(l=>l.text?.trim());
  function serialLine(data) {
    const labels=linesOf(data).filter(l=>/\bSERIAL\b/i.test(l.text));
    return labels.length===1 ? labels[0] : null;
  }
  // MODEL is a position reference only. Do not use it when another serial
  // elsewhere in the frame could belong to a different certificate.
  function modelLine(data) {
    const rows=linesOf(data);
    const models=rows.filter(l=>/^MODEL\s*[:.]?\s+[A-Z0-9/-]+$/i.test(l.text.trim()));
    if(models.length!==1)return null;
    const row=models[0],next=rows[rows.indexOf(row)+1];
    if(!next || rows.some(l=>l!==next && /\bSERIAL\b/i.test(l.text)))return null;
    const words=row.words;
    if(!words?.[0]?.bbox || !/^MODEL$/i.test(words[0].text) || !words.at(-1)?.bbox)return null;
    return {label:words[0].bbox,code:words.at(-1).bbox};
  }
  // A lone initial can look like punctuation when read in the context of digits.
  // Locate it using the label and the adjacent number, without guessing its value.
  function initial(data) {
    const words=serialLine(data)?.words||[];
    const label=words.findIndex(w=>/^SERIAL[’'.,:;]*$/i.test(w.text));
    if(label<0) return null;
    let i=label+1;
    if(/^(?:NO\.?|NUMBER|#)$/i.test(words[i]?.text)) i++;
    if(/^[:;.,=-]$/.test(words[i]?.text)) i++;
    const prefix=words[i],digits=words[i+1],before=words[i-1]?.bbox;
    if(!prefix?.bbox || !digits?.bbox || !before || !/^\d{2,}/.test(digits.text)) return null;
    if(!/^(?:[A-Z0-9]|[A-Z]?[\[\]()|!])$/i.test(prefix.text)) return null;
    const a=prefix.bbox,b=digits.bbox,h=b.y1-b.y0;
    if(h<8 || a.x1-a.x0>h*1.2 || a.x0-before.x1>h*1.4 || b.x0-a.x1>h*1.4 ||
       a.x1>b.x0 || Math.abs(a.y0-b.y0)>h*.5) return null;
    return {prefix,before,digits:b};
  }
  // Require a real box and a strong reading for every group. A neighboring
  // word or stray digit must not turn a partial number into a safe match.
  function groupedWord(words,raw) {
    const parts=raw.split(/\s+/);
    // Some references end with one or two spaced pairs of letters. Only
    // accept them after a complete identifier, never as arbitrary prose.
    const suffix=parts.findIndex((part,i)=>i>0 && /^[A-Z]{2}$/.test(part));
    const core=suffix<0 ? parts : parts.slice(0,suffix);
    if(suffix>=0 && (!valid(core.join('')) || parts.length-suffix>2 ||
       !parts.slice(suffix).every(part=>/^[A-Z]{2}$/.test(part))))return null;
    if(!core.every((part,i)=>/^[A-Z0-9]+$/.test(part) &&
      ((i===0 && part.length===1) || (part.length>=2 && /\d/.test(part))))) return null;
    const start=words.findIndex(w=>w.text.toUpperCase()===parts[0]);
    if(start<0) return null;
    const group=words.slice(start,start+parts.length);
    if(!parts.every((part,i)=>group[i]?.bbox && group[i].text.toUpperCase()===part)) return null;
    const first=group[0].bbox,last=group.at(-1).bbox,h=last.y1-last.y0;
    if(group.some(({bbox:b},i)=>Math.abs(b.y0-last.y0)>h*.5 || b.y1-b.y0<h*.55 ||
       (i && (b.x0<group[i-1].bbox.x1 || b.x0-group[i-1].bbox.x1>h*1.25)))) return null;
    return {bbox:{...last,x0:first.x0},confidence:Math.min(...group.map(w=>w.confidence??0)),groups:group};
  }
  function locate(data,width,{singleLine=false}={}) {
    const lines=linesOf(data);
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
        return (gap?'\t':' ')+word.text;
      }).join('').trim();
    });
    const result=extract(lines.length ? content.map((line,i)=>{
      const segments=line.split('\t');
      const label=segments.findIndex(s=>/\bSERIAL\b/i.test(s));
      if (label>=0) return segments[label];
      return /\bSERIAL\b/i.test(content[i-1]||'') ? segments[0] : line;
    }).join('\n') : data.text);
    if (!result) return null;
    const line=lines[result.line];
    const words=line?.words||[];
    const word=/\s/.test(result.raw) ? groupedWord(words,result.raw)
      : words.find(w=>normalize(w.text).includes(result.value));
    const confidence=word?.confidence ?? data.confidence ?? 0;
    const inside=!!word?.bbox && word.bbox.x0>6 && word.bbox.x1<width-6;
    const safe=result.clean && inside && confidence>=80 && result.value.length>=6;
    return {hit:{value:result.value,confidence,safe},line,word,wrapped:result.wrapped};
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
  const api={normalize,valid,extract,serialLine,modelLine,initial,locate,candidate,checkEnding,tracker};
  if (typeof module!=='undefined' && module.exports) module.exports=api;
  else root.CglSerial=api;
})(globalThis);
