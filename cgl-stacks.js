(function () {
  'use strict';
  const $=id=>document.getElementById(id);
  const {normalize,valid}=CglSerial;
  const actions={
    create:'Created session',new_stack:'Started stack',add:'Added',pull:'Pulled',insert_repeat:'Added copy of',
    rebuild:'Started rebuild',cancel_rebuild:'Cancelled rebuild',
    finish_rebuild:'Replaced stack',undo:'Undid last change'
  };
  const state={db:null,session:null,number:1,headers:[],busy:false,ready:false,live:false};
  let camera, channel, interval, refreshTimer, refreshing=false, dirty=false, userId;
  let epoch=0;
  const current=()=>state.session?.stacks.find(s=>s.number===state.number);
  const cards=stack=>stack.draft??stack.serials;
  const canEdit=()=>state.ready&&!state.busy&&!!current()&&!state.session.closed;
  const full=()=>!!current()&&cards(current()).length>=state.session.capacity;
  // A full pile still needs its reader to locate repeat certificates.
  const canScan=()=>canEdit()&&!$('board').hidden&&!$('resize').open&&!$('repeat').open;
  let placement=null;
  const text=(id,value)=>{$(id).textContent=value;};
  function node(tag,content,cls){
    const result=document.createElement(tag);
    if(content!=null)result.textContent=content;
    if(cls)result.className=cls;
    return result;
  }
  function message(id,value,error=false){
    $(id).classList.toggle('error',error);
    text(id,value);
    $(id).hidden=!value;
  }
  function feedback(value,error=false){
    message('feedback',value,error);
    if(error)camera.sound(false);
  }
  const banner=value=>message('banner',value,true);
  function status(){
    const live=state.live&&state.ready;
    $('sync').dataset.live=String(live);
    text('sync-label',!state.ready?'Retry sync':state.busy?'Saving…':live?'Live':'Refreshing');
  }
  function controls(){
    const locked=state.busy||!state.ready;
    $('new-session').disabled=$('first').disabled=$('save-session').disabled=locked;
    $('sessions').disabled=locked||!state.headers.length;
    $('mobile-stack').disabled=locked;
    $('archive').disabled=locked;
    $('edit-limit').disabled=$('save-limit').disabled=!canEdit();
    if(current()){
      const edit=canEdit(),scan=canScan();
      for(const id of ['serial','add','again','stack-phone'])$(id).disabled=!scan;
      if($('repeat-search'))$('repeat-search').disabled=!edit;
      if(placement)checkPlacement();
      for(const id of ['new-stack','undo','rebuild','next','cancel-rebuild'])$(id).disabled=!edit;
      $('finish').disabled=!edit||!current().draft?.length;
      document.querySelectorAll('[data-pull]').forEach(b=>b.disabled=!edit);
      document.querySelectorAll('[data-stack]').forEach(b=>b.disabled=locked);
    }
    camera.update();
    status();
  }
  function resetTools(){
    camera.stop();
    $('find').value='';$('serial').value='';feedback('');
    $('board').hidden=false;$('results').hidden=true;
    $('original').open=false;
  }
  function sessionOptions(){
    const select=$('sessions');
    select.replaceChildren();
    if(!state.headers.length) select.add(new Option('No sessions yet',''));
    for(const h of state.headers){
      const date=new Date(h.created_at).toLocaleDateString(undefined,{month:'short',day:'numeric'});
      select.add(new Option(h.name+' · '+date+(h.closed?' · Closed':''),h.id));
    }
    if(state.session)select.value=state.session.id;
  }
  function renderTabs(){
    const nav=$('stacks'),offset=nav.scrollLeft,mobile=$('mobile-stack');
    nav.replaceChildren();mobile.replaceChildren();
    function selectStack(number){
      if(!state.busy&&state.number!==number){
        resetTools();state.number=number;render();
        const url=new URL(location.href);
        url.searchParams.set('stack',number);
        history.replaceState(null,'',url);
      }
    }
    mobile.onchange=()=>selectStack(Number(mobile.value));
    for(const s of state.session.stacks){
      const b=node('button','Stack '+s.number);
      b.dataset.stack=s.number;
      const detail=s.draft?'Rebuilding':s.serials.length+'/'+state.session.capacity;
      mobile.add(new Option('Stack '+s.number+' · '+detail,String(s.number),false,s.number===state.number));
      b.append(node('span',detail));
      b.setAttribute('aria-pressed',String(s.number===state.number));
      b.onclick=()=>selectStack(s.number);
      nav.append(b);
    }
    nav.scrollLeft=offset;
    const tab=nav.querySelector('[aria-pressed=true]');
    if(tab){
      const a=tab.getBoundingClientRect(),n=nav.getBoundingClientRect();
      if(a.left<n.left||a.right>n.right)nav.scrollLeft+=a.left-n.left-5;
    }
  }
  function entry(s,serial,i,mode){
    const el=node('div',null,'entry'+(!i?' top-card':''));
    const info=node('div',null,'grow');
    const location='Stack '+s.number+' · Position '+(i+1);
    el.dataset.serial=serial;
    el.append(node('span',i+1,'index'),info);
    info.append(node('strong',serial));
    if(mode==='search'){
      info.append(node('small',location+(s.draft?' · Rebuilding':'')+(i===0?' · Top':'')));
    }else if(i===0)info.append(node('small','Top of stack'));
    const pile=mode==='list'?cards(s):s.serials;
    const first=pile.indexOf(serial),last=pile.lastIndexOf(serial);
    if(first!==last)info.append(node('small','Copy '+(i-first+1)+' of '+(last-first+1)));
    if(!state.session.closed && !s.draft && mode!=='old'){
      const pull=node('button','Pull');
      pull.dataset.pull=serial;
      pull.dataset.position=String(i+1);
      pull.setAttribute('aria-label','Pull '+serial+' from '+location);
      pull.onclick=()=>askPull(s,serial,i);
      el.append(pull);
    }
    return el;
  }
  function search(){
    const q=normalize($('find').value);
    $('board').hidden=!!q;
    $('results').hidden=!q;
    const out=$('results');
    out.replaceChildren();
    if(!q||!state.session)return;
    const hits=[];
    for(const s of state.session.stacks){
      s.serials.forEach((serial,i)=>{if(serial.includes(q))hits.push(entry(s,serial,i,'search'));});
    }
    out.append(node('h2',hits.length===1?'1 certificate':hits.length+' certificates'));
    if(!hits.length)out.append(node('p','No match in this session. Check the serial or try another session.'));
    else out.append(...hits);
    const exact=state.session.stacks.find(s=>!s.draft&&s.serials.includes(q));
    if(exact&&!state.session.closed){
      const button=node('button','Add another copy of '+q);
      button.id='repeat-search';
      button.onclick=()=>confirmCopy(exact,q,true);
      out.append(button);
    }
    if(state.session.stacks.some(s=>s.draft))out.append(node('p','Rebuilding stacks show original positions until the replacement is confirmed.'));
  }
  function render(){
    sessionOptions();
    const session=state.session,s=current();
    $('welcome').hidden=!!session;$('workspace').hidden=!session;
    if(!session){controls();return;}
    const count=session.stacks.reduce((sum,t)=>sum+t.serials.length,0);
    const quantity=session.stacks.length;
    text('title',session.name);
    $('stats').replaceChildren(
      node('span',quantity+(quantity===1?' stack':' stacks')+' · '+count+(count===1?' certificate':' certificates')),
      node('span','Limit '+session.capacity+' per stack'+(session.closed?' · Closed':''))
    );
    text('archive',session.closed?'Reopen session':'Close session');
    $('edit-limit').hidden=session.closed;
    if($('resize').open){
      if(session.closed)$('resize').close();
      else previewLimit();
    }
    search();renderTabs();
    const items=cards(s), rebuilding=!!s.draft, free=Math.max(0,session.capacity-items.length);
    $('scanner').hidden=$('new-stack').hidden=session.closed;
    $('rebuild-bar').hidden=!rebuilding;
    $('original').hidden=!rebuilding;
    text('rebuild-title','Rebuilding stack '+s.number);
    text('rebuild-info','Place each card on top of a fresh pile as you scan. The original '+s.serials.length+' positions are protected.');
    text('scan-title',rebuilding?'Rebuild stack '+s.number:free?'Add to stack '+s.number:'Stack '+s.number);
    text('remaining',free?free+' open':'Full');
    text('hint',free?'Center the printed SERIAL line. Place new serials on top. For repeats, follow the placement instructions.':
      rebuilding?'Full. You can still scan repeated serials or review the replacement.':
      'Scan or enter a repeated serial here. Start a new stack for a new serial.');
    $('next').hidden=free>0||rebuilding;
    text('next','Start stack '+(quantity+1));
    text('add',free?'Add':'Check');
    const again=$('again');
    again.hidden=!['add','insert_repeat'].includes(s.last)||!items.includes(s.last_serial);
    if(!again.hidden){
      again.textContent='+ Another copy of '+s.last_serial;
      again.onclick=()=>confirmCopy(s,s.last_serial);
    }
    text('pile-title',(rebuilding?'New order':'Stack '+s.number)+' · top first');
    text('count',items.length+' / '+session.capacity);
    $('fill').max=session.capacity;$('fill').value=Math.min(items.length,session.capacity);
    text('latest',[actions[s.last],s.last_serial,'·',s.by].filter(Boolean).join(' '));
    $('undo').hidden=session.closed||!['add','insert_repeat','pull','cancel_rebuild','finish_rebuild'].includes(s.last);
    text('undo',s.last==='pull'?'Undo pull':s.last==='insert_repeat'?'Undo copy':s.last==='add'?'Undo last scan':'Undo rebuild');
    $('rebuild').hidden=session.closed||rebuilding||!items.length;
    const list=$('list');
    list.replaceChildren(...items.map((v,i)=>entry(s,v,i,'list')));
    if(!items.length)list.append(node('p',rebuilding?'Ready for the first replacement card.':'No cards in this stack yet.'));
    $('old-list').replaceChildren(...(rebuilding?s.serials.map((v,i)=>entry(s,v,i,'old')):[]));
    controls();
  }

  function apply(snapshot,selected,external=false){
    const same=state.session?.id===snapshot.id;
    const resized=same&&state.session.capacity!==snapshot.capacity;
    if(same&&snapshot.revision<state.session.revision)return;
    const prior=current();
    state.session=snapshot;
    state.number=selected??(same?state.number:snapshot.stacks.at(-1).number);
    if(!current())state.number=1;
    if(!same)resetTools();
    if(external&&same&&(prior?.revision!==current().revision||snapshot.closed)){
      const interrupted=camera.active()||$('serial').value;
      camera.stop();
      if(interrupted)feedback('Someone updated this stack. Check the physical order before continuing.',true);
      else feedback('');
    }
    const {stacks,...header}=snapshot;
    state.headers=[header,...state.headers.filter(h=>h.id!==snapshot.id)]
      .sort((a,b)=>new Date(b.updated_at)-new Date(a.updated_at));
    const url=new URL(location.href);
    url.searchParams.set('session',snapshot.id);
    url.searchParams.set('stack',state.number);
    if(snapshot.closed||!same||prior?.number!==state.number)$('stack-pair').close();
    history.replaceState(null,'',url);
    render();
    if(resized){
      camera.limitChanged(full());
      if(!snapshot.closed&&prior?.revision===current().revision&&!$('serial').value){
        feedback('Limit updated to '+snapshot.capacity+' per stack. Card positions are unchanged.');
      }
    }
  }
  function changed(){
    dirty=true;clearTimeout(refreshTimer);
    refreshTimer=setTimeout(()=>refresh(),150);
  }
  async function refresh(force=false){
    if(!state.db||document.hidden)return;
    if(refreshing||state.busy){dirty=true;return;}
    const token=epoch;
    refreshing=true;dirty=false;
    try {
      const {data,error}=await state.db.from('cgl_stack_sessions')
        .select('id,name,capacity,revision,closed,created_at,updated_at').order('updated_at',{ascending:false});
      if(error)throw error;
      if(token!==epoch)return;
      const requested=new URL(location.href).searchParams.get('session');
      const stack=new URL(location.href).searchParams.get('stack');
      const fromPhone=!state.session&&requested&&stack;
      if(fromPhone&&!data.some(s=>s.id===requested))throw Error('This CGL session is unavailable. Scan a new code on the computer.');
      const active=data.find(s=>s.id===(state.session?.id||requested))||data.find(s=>!s.closed)||data[0];
      let snapshot;
      if(active&&(force||active.id!==state.session?.id||active.revision>state.session.revision)){
        const r=await state.db.rpc('read_cgl_stacks',{_session:active.id});
        if(r.error)throw r.error;
        snapshot=r.data;
      }
      if(token!==epoch)return;
      if(!state.ready)banner('');
      state.ready=true;
      state.headers=data;
      if(!active){state.session=null;resetTools();render();}
      else if(snapshot){
        if(fromPhone&&!snapshot.stacks.some(s=>s.number===Number(stack)))throw Error('This stack is unavailable. Open a new phone link.');
        apply(snapshot,fromPhone?Number(stack):undefined,true);
      }
      else {sessionOptions();controls();}
    }catch(error){
      if(token!==epoch)return;
      state.ready=false;camera.stop();controls();
      banner('Sync paused. Check your connection and tap Retry sync. '+error.message);
    }finally{
      refreshing=false;
      if(dirty)changed();
    }
  }
  async function switchSession(id){
    if(state.busy||!id||id===state.session?.id)return;
    ++epoch;state.busy=true;resetTools();controls();banner('');
    try{
      const {data,error}=await state.db.rpc('read_cgl_stacks',{_session:id});
      if(error)throw error;
      apply(data);
    }catch(e){banner(e.message);render();}
    finally{state.busy=false;controls();if(dirty)changed();}
  }
  async function change(op,args={},options={}){
    if(state.busy||!state.ready)return false;
    ++epoch;state.busy=true;controls();banner('');
    const session=state.session;
    const command={_request:crypto.randomUUID(),_session:session?.id,...args};
    const rpc=op==='resize'?'set_cgl_stack_limit':'change_cgl_stack';
    const scanning=op==='add'||op==='insert_repeat';
    if(op!=='resize')command._op=op;
    try {
      const {data,error}=await state.db.rpc(rpc,command);
      if(error)throw error;
      if(options.reset)resetTools();
      apply(data,op==='new_stack'?data.stacks.at(-1).number:options.number);
      if(scanning)camera.sound(true);
      return true;
    }catch(error){
      if(scanning)camera.sound(false);
      camera.stop();
      const message=error.message||'Could not confirm the save. Check the stack before trying again.';
      banner(message);
      dirty=true;
      return false;
    }finally{
      state.busy=false;controls();
      if(dirty)changed();
    }
  }
  function target(s=current()){return {_stack:s.number,_expected:s.revision};}
  function ask(title,description,action,perform,details=[]){
    if(state.busy||!state.ready)return;
    camera.stop();controls();
    text('confirm-title',title);text('confirm-text',description);text('yes',action);
    $('changes').replaceChildren(...details.map(d=>node('p',d)));
    $('yes').onclick=()=>{$('confirm').close();void perform();};
    $('confirm').showModal();
  }
  function askPull(s,value,i){
    const where='Stack '+s.number+' · Position '+(i+1);
    const count=s.serials.length-i-1;
    ask(where,'Count from the top. Remove '+value+' and check the printed serial before confirming.'+
      (count?' The '+(count===1?'card':'cards')+' below will move up one position.':''),'I pulled it',async()=>{
      const ok=await change('pull',{...target(s),_position:i+1,_serial:value},{reset:true,number:s.number});
      if(ok)feedback('Pulled '+value+'. Stack '+s.number+' is up to date.');
    });
  }
  function checkPlacement(){
    const {session,stack,serial,index}=placement;
    const live=state.session?.stacks.find(t=>t.number===stack.number);
    const stale=session!==state.session?.id||state.session.closed||!live||
      live.revision!==stack.revision||cards(live).indexOf(serial)!==index;
    const after=cards(stack).length+1,limit=state.session?.capacity;
    const ready=canEdit()&&!stale;
    $('place-copy').disabled=!ready;
    const note=stale?'Stack changed. Skip and find the serial again. If you already placed the new card, take it back out.':
      !state.ready?'Sync paused. Wait for a connection before placing this card.':
      'The existing card moves to position '+(index+2)+'. Stack '+stack.number+' will hold '+after+' / '+limit+
      (after>limit?'. Repeated serials can go over the limit.':'.');
    message('repeat-impact',note,!ready);
    return ready;
  }
  async function confirmCopy(stack,serial,fromSearch=false){
    if(!canEdit()||placement)return false;
    if(camera.active()&&!camera.enabled())camera.stop();
    const index=cards(stack).indexOf(serial);
    if(index===-1)return false;
    const dialog=$('repeat'),where='Stack '+stack.number+' · Position '+(index+1);
    placement={session:state.session.id,stack,serial,index};
    text('repeat-where',where+(stack.draft?' · Rebuild':''));
    text('repeat-value',serial);
    text('repeat-info','Count from the top. Place the new certificate directly above the matching card at position '+
      (index+1)+'. If you scanned the same card twice, tap Skip.');
    dialog.returnValue='cancel';
    checkPlacement();
    await new Promise(resolve=>{
      dialog.addEventListener('close',resolve,{once:true});
      dialog.showModal();
    });
    const insert=dialog.returnValue==='placed'&&checkPlacement();
    placement=null;
    if(!insert){
      if(!fromSearch)feedback('Skipped '+serial+'. No copy added.');
      controls();
      return 'skipped';
    }
    const ok=await change('insert_repeat',{...target(stack),_serial:serial,_position:index+1},
      fromSearch?{reset:true,number:stack.number}:{});
    if(!ok){
      banner($('banner').textContent+' Check the saved order against the pile before continuing.');
      return false;
    }
    $('serial').value='';
    camera.hold(serial);
    feedback('✓ Copy saved · '+serial+' · '+where+'.'+
      (state.number!==stack.number?' Continue scanning into stack '+state.number+'.':''));
    return 'copy';
  }
  async function add(raw,review=false){
    if(!canScan())return false;
    const value=normalize(raw),s=current();
    if(!valid(value)){feedback('Check the watch serial. The 16-digit CGL report number is a separate field.',true);return false;}
    const match=state.session.stacks.find(t=>cards(t).includes(value)||(t!==s&&t.serials.includes(value)));
    if(review){
      $('serial').value=value;
      const possible=match&&cards(match).includes(value)?
        'Possible repeat in stack '+match.number+', position '+(cards(match).indexOf(value)+1)+'. ':'';
      feedback(possible+'Check '+value+' against the print. Correct it if needed, then tap '+$('add').textContent+'.',true);
      return false;
    }
    if(match){
      if(match.draft&&match!==s){
        feedback(value+' is in stack '+match.number+', which is being rebuilt. Finish that rebuild or select its replacement pile first.',true);
        return false;
      }
      if(camera.enabled())camera.sound(false);
      return confirmCopy(match,value);
    }
    // An overfull rebuild can still restore an original displaced by a repeat.
    const restoring=s.draft&&s.serials.includes(value)&&s.draft.length<s.serials.length&&
      new Set(s.draft).size<state.session.capacity;
    if(full()&&!restoring){
      feedback(value+' is a new serial. Stack '+s.number+' is full. '+
        (s.draft?'Check the rebuild before adding more cards.':'Start a new stack and scan it again.'),true);
      return 'full';
    }
    const ok=await change('add',{...target(s),_serial:value});
    if(ok){
      $('serial').value='';
      camera.hold(value);
      feedback('✓ Saved '+value+' · Stack '+s.number+', position 1');
    }else $('serial').value=value;
    return ok;
  }
  function unmatched(source,other){
    const counts=new Map();
    for(const serial of other)counts.set(serial,(counts.get(serial)||0)+1);
    return source.filter(serial=>{
      const left=counts.get(serial)||0;
      if(left===0)return true;
      counts.set(serial,left-1);
      return false;
    });
  }
  function rebuildAction(op){
    const s=current();
    const details=[];
    let title,description,action;
    if(op==='rebuild'){
      title='Rebuild stack '+s.number+'?';action='Start rebuild';
      description='Use a fresh pile and rescan each certificate onto the top. Everyone can see your progress. Pulls pause for this stack until you finish or cancel.';
    }else if(op==='finish_rebuild'){
      title='Replace stack '+s.number+'?';action='Replace stack';
      description='Check all '+s.draft.length+' positions against the physical pile, starting at the top.';
      const missing=unmatched(s.serials,s.draft);
      const added=unmatched(s.draft,s.serials);
      if(missing.length)details.push('Removed · '+missing.join(', '));
      if(added.length)details.push('Added · '+added.join(', '));
      if(!details.length)details.push('Same certificates · '+s.draft.length+' scanned');
    }else if(op==='cancel_rebuild'){
      title='Cancel this rebuild?';action='Keep original';
      description='Discard the replacement order and keep the original '+s.serials.length+' positions for stack '+s.number+'.';
    }else{
      title='Undo the last change to stack '+s.number+'?';action='Undo change';
      description=s.last==='pull'?'Put '+s.last_serial+' back at position '+s.last_position+', counting from the top, before confirming.':
        s.last==='insert_repeat'?'Remove only the new copy of '+s.last_serial+' at position '+s.last_position+', counting from the top.':
        s.last==='add'?'Remove '+s.last_serial+' from the top before confirming.':
        s.last==='finish_rebuild'?'Restore the original stack order for everyone.':'Resume the cancelled rebuild.';
    }
    ask(title,description,action,()=>change(op,target(s),{reset:true}),details);
  }
  async function newStack(){
    const keepCamera=camera.enabled();
    if (keepCamera)camera.pause();else resetTools();
    const ok=await change('new_stack',{_expected:state.session.revision});
    if(ok){
      $('serial').value='';
      feedback('Stack '+state.number+' is ready. Start a fresh pile.');
      if(keepCamera)camera.resume();
    }
  }
  function previewLimit(){
    const field=$('limit-value'),s=current(),n=field.valueAsNumber;
    const count=cards(s).length;
    text('limit-scope','Applies to everyone in “'+state.session.name+'”. Current limit is '+state.session.capacity+'.');
    text('limit-preview',!field.validity.valid?'Enter a whole number from 1 to 500.':
      (s.draft?'Rebuild for stack ':'Stack ')+s.number+' · '+count+' / '+n+
      (count>=n?' · Full':' · '+(n-count)+' open'));
  }
  function editLimit(){
    if(!canEdit())return;
    if(camera.active()&&!camera.enabled())camera.stop();
    const previous=state.session.capacity,field=$('limit-value');
    field.value=String(previous);
    field.oninput=previewLimit;
    previewLimit();
    $('limit-form').onsubmit=async e=>{
      e.preventDefault();
      const value=field.valueAsNumber;
      $('resize').close();
      if(value!==previous){
        await change('resize',{_previous_capacity:previous,_capacity:value});
      }
    };
    $('resize').showModal();
    field.select();
  }
  function wire(){
    camera=CglCamera.mount({onSerial:add,canScan,full,onFeedback:feedback});
    $('stack-phone').onclick=async()=>{
      if(!canScan())return;
      camera.stop();
      const url=new URL('cgl-stacks.html',location.href);
      url.searchParams.set('session',state.session.id);
      url.searchParams.set('stack',state.number);
      text('stack-pair-target',state.session.name+' · Stack '+state.number);
      $('stack-pair-link').href=url.href;
      const target=document.createElement('div');
      $('stack-pair-qr').replaceChildren(target);
      $('stack-pair').showModal();
      try{await CglPhone.drawQR(target,url);}
      catch{target.textContent='QR unavailable. Copy the phone link below.';}
    };
    $('stack-pair-done').onclick=()=>$('stack-pair').close();
    $('sessions').onchange=e=>switchSession(e.target.value);
    $('new-session').onclick=$('first').onclick=()=>{
      camera.stop();$('create-form').reset();$('create').showModal();
    };
    $('dismiss').onclick=()=>$('create').close();
    $('edit-limit').onclick=editLimit;
    $('cancel-limit').onclick=()=>$('resize').close();
    $('resize').onclose=controls;
    $('no').onclick=()=>$('confirm').close();
    $('create-form').onsubmit=async e=>{
      e.preventDefault();
      const name=$('name').value.trim();
      if(!name){$('name').focus();return;}
      $('create').close();
      await change('create',{_session:crypto.randomUUID(),_name:name,_capacity:$('height').valueAsNumber},{reset:true});
    };
    $('archive').onclick=()=>{
      const {closed,revision}=state.session;
      ask(closed?'Reopen session?':'Close session?',closed?'Everyone can scan and pull again.':'All stacks will stay visible. You can reopen the session at any time.',
        closed?'Reopen':'Close session',()=>change(closed?'reopen':'close',{_expected:revision},{reset:true}));
    };
    $('find').oninput=()=>{camera.stop();search();controls();};
    $('new-stack').onclick=$('next').onclick=newStack;
    $('manual').onsubmit=async e=>{
      e.preventDefault();
      const result=await add($('serial').value);
      if(result&&result!=='full'){
        if(camera.enabled())camera.resume();else if(canScan())$('serial').focus();
      }
    };
    $('serial').oninput=()=>{
      if(camera.enabled())camera.pause();
      else if(camera.active())camera.stop();
    };
    $('undo').onclick=()=>rebuildAction('undo');
    $('rebuild').onclick=()=>rebuildAction('rebuild');
    $('finish').onclick=()=>rebuildAction('finish_rebuild');
    $('cancel-rebuild').onclick=()=>rebuildAction('cancel_rebuild');
    $('sync').onclick=()=>{banner('');void refresh(true);};
  }
  function subscribe(){
    if(!state.db||channel)return;
    channel=state.db.channel('cgl-stacks-'+crypto.randomUUID())
      .on('postgres_changes',{event:'*',schema:'public',table:'cgl_stack_sessions'},changed)
      .subscribe(value=>{state.live=value==='SUBSCRIBED';status();if(state.live)changed();});
    interval=setInterval(()=>{if(!document.hidden)void refresh();},6500);
  }
  async function init(){
    wire();
    const db=window.supabase;
    try{
      const {data,error}=await db.auth.getSession();
      if(error)throw error;
      userId=data.session?.user?.id;
      if(!userId){
        const login=new URL('index.html',location.href);
        login.searchParams.set('open','cgl-stacks');
        const requested=new URL(location.href).searchParams.get('session');
        if(requested)login.searchParams.set('session',requested);
        const stack=new URL(location.href).searchParams.get('stack');
        if(requested&&stack)login.searchParams.set('stack',stack);
        location.replace(login);
        return;
      }
      const role=await db.from('employees').select('role,active').eq('user_id',userId).maybeSingle();
      if(role.error)throw role.error;
      if(!role.data||role.data.active===false){location.replace('index.html');return;}
      $('back').href=role.data.role==='admin'?'dashboard.html':role.data.role==='seller'?'seller-dashboard.html':'worker-dashboard.html';
      state.db=db;
      db.auth.onAuthStateChange((event,next)=>{
        if(event==='SIGNED_OUT'||(next?.user&&next.user.id!==userId)){
          camera.stop();$('workspace').hidden=true;location.replace('index.html');
        }
      });
      await refresh(true);
      subscribe();
      document.addEventListener('visibilitychange',()=>{if(!document.hidden)void refresh(true);});
      window.addEventListener('online',()=>refresh(true));
      window.addEventListener('offline',()=>{
        state.ready=false;state.live=false;camera.stop();controls();banner('Offline. Scanning paused until Invsto reconnects.');
      });
      window.addEventListener('pagehide',()=>{
        clearInterval(interval);clearTimeout(refreshTimer);
        if(channel)void db.removeChannel(channel);
        channel=null;
      });
      window.addEventListener('pageshow',e=>{if(e.persisted){subscribe();void refresh(true);}});
    }catch(error){banner('Could not connect to Invsto. '+error.message);$('sync').onclick=()=>location.reload();}
  }
  document.addEventListener('DOMContentLoaded',init,{once:true});
})();
