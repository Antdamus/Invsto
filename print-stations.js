(function () {
  'use strict';
  const PREF = 'invsto.print.destination.v1';
  const PENDING = 'invsto.print.pending.v1.';
  const styles = document.createElement('link');styles.rel='stylesheet';styles.href='print-stations.css?v=20261105-dymo-recovery';document.head.append(styles);
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const cancelled = () => Object.assign(new Error('Printing cancelled. No new print request was sent.'), {cancelled:true});
  async function rpc(name, args={}) {
    if (!window.supabase?.auth?.getSession) throw new Error('Sign in to Invsto before sending labels.');
    const {data:{session}={}}=await window.supabase.auth.getSession();
    if (!session) throw new Error('Sign in to Invsto before sending labels.');
    const {data,error}=await window.supabase.rpc(name,args);
    if (error) throw error;
    return data;
  }
  const stationStatus = station => !station.paired ? 'Not paired' : !station.online ? 'Computer offline — jobs will wait' : !station.printer_connected ? 'Printer disconnected — jobs will wait' : 'Online · printer connected';
  const jobStatus = status => ({queued:'Waiting for computer',claimed:'Sending to printer',submitted:'Sent to printer',failed:'Failed before printing',uncertain:'Check printer before retrying',cancelled:'Cancelled'}[status] || status);
  function printRecovery(job) {
    if (!['failed','uncertain'].includes(job.status) || job.document_type==='pdf' || !/POST \/PrintLabel returned 400:.*Error printing label/i.test(job.detail||'')) return '';
    return `<aside class="print-recovery"><strong>DYMO was reachable, but its print service failed</strong><p>On ${escape(job.station_name||'the printing computer')}, close DYMO Connect. Right-click the DYMO Connect Web Service tray icon and choose <strong>Exit</strong>, then reopen <strong>DYMO Connect Web Service</strong> from Start. Stopping and starting only the service may not clear this error.</p><p>Check the physical labels before retrying. <strong>Send a new request repeats all ${escape(job.copies)} copies.</strong></p><a href="#print-quality-help">Blank labels or update help ↓</a></aside>`;
  }
  const isTwin = station => /twin\s*turbo/i.test(`${station?.printer_model || ''} ${station?.printer_name || ''}`);
  const rollName = roll => roll==='Left'?'Left roll':roll==='Right'?'Right roll':'Printer default';
  const rollOptions = station => ['Left','Right'].map(roll=>`<option value="${roll}">${rollName(roll)}${station[roll.toLowerCase()+'_roll_label']?' - '+escape(station[roll.toLowerCase()+'_roll_label']):''}</option>`).join('');
  let choosing=false;
  async function chooseDestination({copies=1,labelCount=1,documentType='dymo',pageCount=1,configureOnly=false,allowBrowserPrint=false,documentTitle='',labelQuantity=null,ebayDocuments=false}={}) {
    if (choosing) throw new Error('Choose the destination in the open print window.');
    const pdf=documentType==='pdf', preference=pdf?PREF+'.pdf':PREF;
    if(labelQuantity && !pdf){
      const {requested,perCopy}=labelQuantity;
      if(![1,2].includes(perCopy) || !Number.isInteger(requested) || requested<1 || requested>100*perCopy)throw new Error('Choose a valid label quantity before selecting the printer.');
      // Convert individual labels to physical copies exactly once. Queueing and
      // the helper receive these copies unchanged, including for local downloads.
      copies=Math.ceil(requested/perCopy);
    }
    const browserPrint=pdf&&allowBrowserPrint;
    choosing=true;
    const dialog=document.createElement('dialog');dialog.className='print-station-dialog print-destination-picker';
    dialog.innerHTML=`<form method="dialog"><div class="print-dialog-head"><h2>${pdf?'Print shipping label':'Print labels'}</h2><button value="cancel" aria-label="Close print destination">×</button></div></form><p>Choose the printer that should receive these labels.</p><p role="status" data-message>Loading print stations…</p><label>Send to<select data-destination disabled></select></label><div data-roll-section hidden><label>Label roll<select data-roll><option value="">Choose a roll...</option></select></label><p>Left and right as you face the front of the printer. Choose the roll loaded with labels that match this label’s size.</p><p data-roll-update hidden>Update the Windows helper on this computer to enable roll selection. <a href="downloads/Invsto-Print-Station-Windows.zip?v=1.2.0" download>Download helper update</a>. Extract it and run Install-Print-Station.cmd; your pairing is kept.</p></div>${pdf?`<p data-shipping-paper-help>This saved PDF contains <strong>${pageCount} page${pageCount===1?'':'s'}</strong>. Load 4 × 6 shipping labels in the 5XL.</p><label>Pages to print<input data-pages placeholder="e.g. 1, 3-5, or all" value="${pageCount===1?'1':''}" inputmode="text"></label><p data-shipping-pages-help>Check the PDF preview to match pages to this order. A bulk PDF may contain other orders.</p>`:''}<label>${pdf?'Copies of selected pages':'Copies per label'}<input data-copies type="number" min="1" max="100" value="${Math.max(1,Math.min(100,Number(copies)||1))}"></label><p>${labelCount>1?`${labelCount} item labels. `:''}<span data-destination-status></span></p><a href="print-stations.html">Set up a computer or view print jobs</a><div class="print-dialog-actions"><button type="button" data-cancel>Cancel</button><button type="button" data-send disabled>Send labels</button></div>`;
    const dialogBody=document.createElement('div');dialogBody.className='print-dialog-body';
    if(pdf && ebayDocuments){
      dialog.querySelector('h2').textContent='Print eBay documents';
      dialog.querySelector('form + p').textContent='Choose the computer and 5XL printer for these pages.';
      dialog.querySelector('[data-shipping-pages-help]').textContent='Enter all for the entire preview or the page numbers you need. To change documents, return to eBay.';
      if(pageCount>1)dialog.querySelector('[data-pages]').value='all';
    }
    if(labelQuantity && !pdf){
      const input=dialog.querySelector('[data-copies]');
      input.readOnly=true;
      input.closest('label').firstChild.textContent=labelCount>1?'Printed strips per item':'Printed strips';
      const quantityHelp=document.createElement('p');quantityHelp.dataset.labelQuantitySummary='';
      const produced=copies*labelQuantity.perCopy;
      quantityHelp.textContent=`${labelQuantity.requested} individual label${labelQuantity.requested===1?'':'s'} requested${labelCount>1?' per item':''} → ${copies} printed strip${copies===1?'':'s'} → ${produced} labels${produced>labelQuantity.requested?' (1 spare)':''}. ${labelQuantity.perCopy} label${labelQuantity.perCopy===1?'':'s'} per strip. Cancel to change the quantity.`;
      input.closest('label').after(quantityHelp);
    }
    if(pdf&&documentTitle){const title=document.createElement('p');title.className='print-document-title';title.textContent=documentTitle;dialog.querySelector('form').after(title);}
    if(browserPrint){
      dialog.querySelector('[data-destination]').insertAdjacentHTML('beforeend','<option value="">Loading registered printers…</option><option value="browser">This device — browser print dialog</option>');
      dialog.querySelector('[data-destination]').disabled=false;
      const help=document.createElement('p');help.dataset.browserPrintHelp='';help.hidden=true;
      help.textContent='Choose the printer, pages and copies in your device’s print dialog. No job is sent to a registered computer.';
      dialog.querySelector('[data-copies]').closest('label').after(help);
    }
    const actions=dialog.querySelector('.print-dialog-actions');for(const child of [...dialog.children])if(child!==actions)dialogBody.append(child);dialog.prepend(dialogBody);
    const previousFocus=document.activeElement;document.body.append(dialog);dialog.showModal();
    return new Promise((resolve,reject)=>{
      let finished=false, stations=[];
      const finish=(value,error)=>{
        if(finished)return;finished=true;choosing=false;
        // Release the caller before restoring focus across a responsive layout change.
        error?reject(error):resolve(value);
        dialog.close();dialog.remove();
        if(previousFocus?.isConnected&&!previousFocus.disabled)previousFocus.focus({preventScroll:true});
      };
      dialog.addEventListener('cancel',event=>{event.preventDefault();finish(null,cancelled());});
      dialog.addEventListener('close',()=>finish(null,cancelled()));
      dialog.querySelector('[data-cancel]').onclick=()=>finish(null,cancelled());
      const select=dialog.querySelector('[data-destination]'),send=dialog.querySelector('[data-send]'),status=dialog.querySelector('[data-destination-status]');
      const rollSelect=dialog.querySelector('[data-roll]');
      const update=(resetRoll=false)=>{
        const station=stations.find(row=>row.id===select.value);
        const localBrowser=browserPrint&&select.value==='browser';
        const twin=!pdf&&isTwin(station);
        dialog.querySelector('[data-roll-section]').hidden=!twin;
        dialog.querySelector('[data-roll-update]').hidden=!twin||station.roll_selection_ready;
        if(resetRoll){rollSelect.innerHTML='<option value="">Choose a roll...</option>'+(twin?rollOptions(station):'');rollSelect.value=station?.default_roll||'';}
        status.textContent=pdf&&station&&!station.pdf_print_ready?'Update this computer to Windows helper 1.2.0 before sending shipping PDFs.':station?`${station.printer_name || 'DYMO'} · ${stationStatus(station)}. Labels stay assigned to this computer.`:select.value==='local'?'Downloads a label file on this device for the existing local helper.':'Choose a print station.';
        send.disabled=(pdf&&(!station||!station.pdf_print_ready))||(!station && select.value!=='local')||(twin&&(!rollSelect.value||!station.roll_selection_ready));send.textContent=select.value==='local'?'Download label file':'Send labels';
        if(configureOnly)send.textContent='Use this printer';
        if(pdf){
          const unit=ebayDocuments?'page':'label';
          try{
            const pages=window.shippingPdf.parsePages(dialog.querySelector('[data-pages]').value,pageCount),amount=Number(dialog.querySelector('[data-copies]').value);
            if(Number.isInteger(amount)&&amount>0)send.textContent=`Send ${pages.length*amount} ${unit}${pages.length*amount===1?'':'s'}`;
          }catch{if(ebayDocuments)send.textContent='Send pages';}
        }
        if(browserPrint){
          dialog.querySelector('[data-pages]').closest('label').hidden=localBrowser;
          dialog.querySelector('[data-copies]').closest('label').hidden=localBrowser;
          dialog.querySelector('[data-shipping-paper-help]').hidden=localBrowser;
          dialog.querySelector('[data-shipping-pages-help]').hidden=localBrowser;
          dialog.querySelector('[data-browser-print-help]').hidden=!localBrowser;
          if(localBrowser){status.textContent='Print from this phone or computer.';send.disabled=false;send.textContent='Open print dialog';}
        }
      };
      select.onchange=()=>update(true);rollSelect.onchange=()=>update();
      if(pdf){for(const input of dialog.querySelectorAll('[data-pages],[data-copies]'))input.oninput=()=>{dialog.querySelector('[data-message]').textContent='';update();};}
      send.onclick=()=>{
        if(browserPrint&&select.value==='browser'){
          localStorage.setItem(preference,'browser');finish({local:true,browserPrint:true,name:'This device'});return;
        }
        const amount=Number(dialog.querySelector('[data-copies]').value);
        if(!Number.isInteger(amount)||amount<1||amount>100){dialog.querySelector('[data-message]').textContent='Choose 1–100 copies per label.';return;}
        const station=stations.find(row=>row.id===select.value);if((!station&&select.value!=='local')||(isTwin(station)&&(!['Left','Right'].includes(rollSelect.value)||!station.roll_selection_ready)))return;
        let pages;
        if(pdf){try {pages=window.shippingPdf.parsePages(dialog.querySelector('[data-pages]').value,pageCount);if(amount*pages.length>100)throw new Error('Send up to 100 shipping labels per request.');}catch(error){dialog.querySelector('[data-message]').textContent=error.message;return;}if(!station?.pdf_print_ready)return;}
        localStorage.setItem(preference,select.value);finish({stationId:station?.id || null,name:station?.name || 'This device',copies:amount,roll:isTwin(station)?rollSelect.value:'default',local:!station,pages});
      };
      rpc('list_print_stations').then(rows=>{
        if(finished)return;stations=(rows||[]).filter(row=>row.paired&&(pdf?/\b5XL\b/i.test(`${row.printer_name||''} ${row.printer_model||''}`):!/\b5XL\b/i.test(`${row.printer_name||''} ${row.printer_model||''}`)));
        const current=select.value;
        const stationName=station=>ebayDocuments && station.computer_name ? `${station.name} · ${station.computer_name}` : station.name;
        select.innerHTML='<option value="">Choose a printer…</option>'+stations.map(station=>`<option value="${escape(station.id)}">${escape(stationName(station))} — ${escape(stationStatus(station))}</option>`).join('')+(browserPrint?'<option value="browser">This device — browser print dialog</option>':pdf?'':'<option value="local">Download on this device (local helper)</option>');
        const preferred=current||localStorage.getItem(preference);if((preferred==='local'&&!pdf)||(preferred==='browser'&&browserPrint)||stations.some(row=>row.id===preferred))select.value=preferred;
        select.disabled=false;dialog.querySelector('[data-message]').textContent=stations.length?'Each job goes only to the computer you select.':(pdf?'No paired 5XL shipping printer yet. Add it in Print stations using Add-Printer.cmd on the computer.':'No paired computers yet. Open “Set up a computer” below on your phone, and download the helper on the printing computer.');update(true);
      }).catch(error=>{if(finished)return;dialog.querySelector('[data-message]').textContent=error.message || 'Could not load print stations.';const current=select.value;select.innerHTML='<option value="">Choose an option…</option><option value="local">Download on this device (local helper)</option>';if(pdf)select.innerHTML='<option value="">Could not load shipping printers</option>'+(browserPrint?'<option value="browser">This device — browser print dialog</option>':'');if(browserPrint&&current==='browser')select.value=current;select.disabled=false;update();});
    });
  }
  async function enqueueLabel(labelXml, options={}) {
    const destination=options.printDestination;
    if(!destination?.stationId)throw new Error('Select a print station.');
    const copies=destination.copies || options.copies || 1;
    const roll=destination.roll || 'default';
    const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(`${copies}\n${labelXml}`));
    if(options.requestId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(options.requestId))throw new Error('Invalid print request.');
    const key=PENDING+Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('')+(options.requestId?'.'+options.requestId:'');
    let pending=JSON.parse(localStorage.getItem(key)||'null');
    if(pending && (pending.stationId!==destination.stationId || (pending.roll||'default')!==roll))throw new Error('An earlier send needs confirmation at its original computer and roll. Check Print jobs, or choose that same station and roll to confirm it first.');
    if(!pending){pending={requestId:options.requestId||crypto.randomUUID(),stationId:destination.stationId,roll};localStorage.setItem(key,JSON.stringify(pending));}
    let job;
    try {job=options.automaticAttemptId
      ?await rpc(options.capturePlatform==='tiktok'?'enqueue_tiktok_live_auto_label':'enqueue_ebay_live_auto_label',{_attempt_id:options.automaticAttemptId,_station_id:destination.stationId,_label_xml:labelXml,_printer_roll:roll})
      :await rpc('enqueue_label_print',{_station_id:destination.stationId,_request_id:pending.requestId,_label_xml:labelXml,_copies:copies,_title:options.title || '',_barcode:options.barcode || '',_printer_roll:roll});}
    catch(error){if(/^(P0001|22023|42501|23514|23503)$/.test(error.code||''))localStorage.removeItem(key);throw error;}
    localStorage.removeItem(key);
    options.onProgress?.(copies,copies,{name:destination.name});
    return {mode:'remote-queue',jobId:job.id,stationName:job.station_name||destination.name,copies,roll,status:job.status};
  }
  async function printLabel(labelXml,options={}) {
    const destination=options.printDestination || await chooseDestination(options);
    if(destination.stationId)return enqueueLabel(labelXml,{...options,printDestination:destination});
    const blob=new Blob([labelXml],{type:'application/xml'}),url=URL.createObjectURL(blob),a=document.createElement('a');
    a.href=url;a.download=options.filename ? options.filename.replace(/_Copies_\d+/i,`_Copies_${destination.copies}`) : `OGJewelers_Label_Copies_${destination.copies}_${Date.now()}.dymo`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    return {mode:'queued-download',filename:a.download,copies:destination.copies};
  }
  function deliveryMessage(result) {
    return result.mode==='remote-queue'
      ? `Queued ${result.copies} label${result.copies===1?'':'s'} for ${result.stationName}${result.roll&&result.roll!=='default'?' - '+rollName(result.roll):''}. View Print Stations for status.`
      : `Downloaded ${result.copies} label cop${result.copies===1?'y':'ies'} for the local helper.`;
  }
  function mountLabelButton(container, getLabel) {
    if (!container) return;
    const button=document.createElement('button'),status=document.createElement('p');
    button.type='button';button.className='print-label-button';button.textContent='Print DYMO Label';
    status.setAttribute('role','status');container.replaceChildren(button,status);
    button.addEventListener('click',async()=>{
      if(button.disabled)return;
      button.disabled=true;status.textContent='Preparing label…';
      try {
        const {xml,...options}=await getLabel();
        if(!xml)throw new Error('Generate a label before printing.');
        const result=await printLabel(xml,options);status.textContent=deliveryMessage(result);
      } catch(error) {status.textContent=error.message || 'Could not send this label.';}
      finally {button.disabled=false;}
    });
    return button;
  }
  async function configureRolls(station) {
    const dialog=document.createElement('dialog');dialog.className='print-station-dialog';
    dialog.innerHTML=`<form><h2>Roll settings - ${escape(station.name)}</h2><p>Name the labels loaded on each side, as you face the printer. Update these names when changing the rolls.</p><label>Left roll labels<input data-left maxlength="80" placeholder="e.g. 30299 jewelry tags" value="${escape(station.left_roll_label)}"></label><label>Right roll labels<input data-right maxlength="80" placeholder="e.g. Address labels" value="${escape(station.right_roll_label)}"></label><label>Default roll<select data-default-roll><option value="">Choose each time</option>${rollOptions(station)}</select></label><p>You can change the roll before every send. Saved settings apply to new requests; queued jobs keep their selected roll.</p><p data-settings-status role="status"></p><div class="print-dialog-actions"><button type="button" data-close>Cancel</button><button type="submit">Save roll settings</button></div></form>`;
    const previous=document.activeElement;document.body.append(dialog);dialog.querySelector('[data-default-roll]').value=station.default_roll||'';dialog.showModal();
    return new Promise(resolve=>{
      dialog.onclose=()=>{dialog.remove();previous?.focus?.();resolve();};
      dialog.querySelector('[data-close]').onclick=()=>dialog.close();
      dialog.querySelector('form').onsubmit=async event=>{
        event.preventDefault();const button=event.submitter;button.disabled=true;
        try{await rpc('configure_print_station_rolls',{_station_id:station.id,_default_roll:dialog.querySelector('[data-default-roll]').value||null,_left_label:dialog.querySelector('[data-left]').value.trim(),_right_label:dialog.querySelector('[data-right]').value.trim()});dialog.close();}
        catch(error){dialog.querySelector('[data-settings-status]').textContent=error.message||'Could not save roll settings.';button.disabled=false;}
      };
    });
  }
  async function initPage() {
    const root=document.getElementById('print-stations-page');if(!root)return;
    const message=document.getElementById('print-page-status'),stationList=document.getElementById('print-station-list'),jobsList=document.getElementById('print-job-list');
    let refreshing=false,admin=false,currentStations=[];
    const report=error=>{message.textContent=error?.message||String(error);};
    async function pairing(result){
      const box=document.getElementById('print-pairing');box.hidden=false;
      document.getElementById('print-pair-code').textContent=result.code.match(/.{1,4}/g).join('-');
      document.getElementById('print-pair-expiry').textContent=`Use this code before ${new Date(result.expires_at).toLocaleTimeString()}. Enter it into the helper on the printing computer.`;
      box.scrollIntoView({block:'center'});
    }
    async function refresh(){
      if(refreshing)return;refreshing=true;
      try{
        const [stations,jobs]=await Promise.all([rpc('list_print_stations'),rpc('list_label_print_jobs')]);
        currentStations=stations;
        stationList.innerHTML=stations.length?stations.map(station=>`<article class="print-station-card"><h3>${escape(station.name)}</h3><strong>${escape(stationStatus(station))}</strong><p>${escape(station.printer_name || 'Complete pairing to choose the printer')}${station.computer_name?` · ${escape(station.computer_name)}`:''}</p>${/\b5XL\b/i.test(`${station.printer_name||''} ${station.printer_model||''}`)?`<p>Shipping PDFs · 4 × 6 labels${station.pdf_print_ready?'':' · Update this computer to helper 1.2.0'}</p>`:''}${isTwin(station)?`<p>Left: ${escape(station.left_roll_label||'Label type not named')} / Right: ${escape(station.right_roll_label||'Label type not named')}</p><p>Default: ${station.default_roll?rollName(station.default_roll):'Choose each time'}</p>${station.roll_selection_ready?'':`<p>Helper update required for roll selection. Download the Windows helper below and run its installer again; your pairing is kept.</p>`}`:''}${station.last_error?`<p>${escape(station.last_error)}</p>`:''}${admin?`<div class="print-card-actions">${station.paired&&isTwin(station)?`<button data-configure-rolls="${escape(station.id)}">Roll settings</button>`:''}${!station.paired?`<button data-renew="${escape(station.id)}">Get new pairing code</button>`:''}<button data-disconnect="${escape(station.id)}">Disconnect station</button></div>`:''}</article>`).join(''):'<p>No print stations yet. Add your first computer below.</p>';
        jobsList.innerHTML=jobs.length?jobs.map(job=>`<article class="print-job-card"><h3>${escape(job.title || job.barcode || 'Label')}</h3><strong>${escape(jobStatus(job.status))}</strong><p>${escape(job.station_name)} · ${escape(job.printer_name)} · ${job.document_type==='pdf'?`${job.pdf_page_count} PDF page(s), source pages ${(job.source_pages||[]).join(', ')}`:rollName(job.printer_roll)} · ${job.submitted_copies}/${job.copies} copies submitted</p><p>${escape(new Date(job.created_at).toLocaleString())}${job.barcode?` · ${escape(job.barcode)}`:''}</p>${printRecovery(job)}${job.detail?`<p>${escape(job.detail)}</p>`:''}${job.status==='queued'?`<button data-cancel-job="${escape(job.id)}">Cancel queued job</button>`:['submitted','failed','uncertain','cancelled'].includes(job.status)?`<button data-retry-job="${escape(job.id)}" data-job-status="${escape(job.status)}">${job.status==='submitted'?'Print again':'Send a new request'}</button>`:''}</article>`).join(''):'<p>No print jobs yet. Print item labels from inventory or shipping labels from Pending Orders and Order History.</p>';
      }catch(error){report(error);}finally{refreshing=false;}
    }
    root.addEventListener('click',async event=>{
      const button=event.target.closest('button');if(!button)return;
      try{
        if(button.dataset.configureRolls){await configureRolls(currentStations.find(station=>station.id===button.dataset.configureRolls));await refresh();}
        if(button.dataset.renew){button.disabled=true;await pairing(await rpc('renew_print_station_pairing',{_station_id:button.dataset.renew}));}
        if(button.dataset.disconnect && confirm('Disconnect this computer and cancel its waiting labels? Any label already sent may still print.')){button.disabled=true;await rpc('disconnect_print_station',{_station_id:button.dataset.disconnect});}
        if(button.dataset.cancelJob){button.disabled=true;await rpc('cancel_label_print',{_job_id:button.dataset.cancelJob});}
        if(button.dataset.retryJob){
          const warning=['submitted','uncertain'].includes(button.dataset.jobStatus)?'This label may already have printed. Send the full quantity again to the same station and roll?':'Send a new print request to the same station and roll?';
          if(confirm(warning)){button.disabled=true;const retryKey='invsto.print.retry.'+button.dataset.retryJob;const requestId=localStorage.getItem(retryKey)||crypto.randomUUID();localStorage.setItem(retryKey,requestId);await rpc('retry_label_print',{_job_id:button.dataset.retryJob,_request_id:requestId});localStorage.removeItem(retryKey);message.textContent='New print request queued for the same computer and roll.';}
        }
        if(button.id==='print-refresh')await refresh();
        if(button.id==='print-copy-code'){await navigator.clipboard.writeText(document.getElementById('print-pair-code').textContent);message.textContent='Pairing code copied.';}
        if(button.dataset.renew||button.dataset.disconnect||button.dataset.cancelJob||button.dataset.retryJob)await refresh();
      }catch(error){report(error);}finally{if(button.isConnected)button.disabled=false;}
    });
    document.getElementById('print-register-form').addEventListener('submit',async event=>{
      event.preventDefault();const button=event.submitter;button.disabled=true;
      try{await pairing(await rpc('register_print_station',{_name:document.getElementById('print-station-name').value.trim()}));await refresh();message.textContent='Computer added. Download and pair the helper on that computer.';}catch(error){report(error);}finally{button.disabled=false;}
    });
    try{admin=Boolean(await rpc('can_manage_print_stations'));document.getElementById('print-setup').hidden=!admin;message.textContent=admin?'Ready. Pair a computer or review your print jobs.':'Choose an existing station when printing. An administrator can pair additional computers.';}catch(error){report(error);}
    await refresh();setInterval(()=>{if(!document.hidden)void refresh();},5000);
  }
  window.printStations={rpc,chooseDestination,enqueueLabel,printLabel,stationStatus,jobStatus,deliveryMessage,mountLabelButton};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',initPage);else void initPage();
})();
