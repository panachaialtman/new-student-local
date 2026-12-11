(() => {
  'use strict';
  const engine=()=>window.BUICBatchEditEngine;
  const escape=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
  const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const model={files:[],shared:{issueDate:{enabled:false,value:today()},signatory:{enabled:false,value:'somyot'}},revision:0,prepared:null,busy:false,nextId:1};
  let root;
  const el=id=>document.getElementById(id);
  const signatoryOptions=value=>Object.entries(engine().SIGNATORIES).map(([key,p])=>'<option value="'+key+'" '+(key===value?'selected':'')+'>'+escape(p.name)+'</option>').join('');
  function control(key,value,disabled,attrs='') {
    const spec=engine().FIELDS.find(f=>f.key===key);
    if(spec.type==='signatory')return '<select '+attrs+' '+(disabled?'disabled':'')+'>'+signatoryOptions(value)+'</select>';
    return '<input type="'+(spec.type==='date'?'date':'text')+'" '+(spec.type==='number'?'inputmode="numeric" ':'')+'value="'+escape(value)+'" '+attrs+' '+(disabled?'disabled':'')+' maxlength="350" />';
  }
  function effective(file,letter,key) {
    const custom=file.overrides[letter.id]?.[key];
    if(custom)return custom;
    if(model.shared[key]?.enabled)return model.shared[key];
    const field=letter.fields[key],spec=engine().FIELDS.find(f=>f.key===key);
    let value=field?.value||'';
    if(spec.type==='date')value=engine().toIso(value);
    if(spec.type==='signatory')value=Object.entries(engine().SIGNATORIES).find(([,p])=>p.name+'\n'+p.role===field?.value)?.[0]||'somyot';
    return {enabled:false,value};
  }
  function changes(file) {
    const result={};
    for(const letter of file.doc.letters){
      result[letter.id]={};
      for(const {key} of engine().FIELDS){const state=effective(file,letter,key);if(state.enabled)result[letter.id][key]=state.value;}
    }
    return result;
  }
  function invalidate() {
    model.revision++;model.prepared=null;
    if(el('batchEditReview'))el('batchEditReview').hidden=true;
    if(el('batchEditDownload'))el('batchEditDownload').disabled=true;
    if(el('batchEditError'))el('batchEditError').textContent='';
    updateCount();
  }
  function updateCount() {
    if(!root)return;
    const files=model.files.filter(f=>f.included&&f.doc), letters=files.reduce((n,f)=>n+f.doc.letters.length,0);
    el('batchEditCount').textContent=files.length+' file'+(files.length===1?'':'s')+' · '+letters+' letter'+(letters===1?'':'s');
    el('batchEditPrepare').disabled=model.busy||!letters;
    el('batchEditClear').disabled=model.busy||!model.files.length;
  }
  function fieldRow(file,letter,spec) {
    const field=letter.fields[spec.key],state=effective(file,letter,spec.key),id='be_'+file.id+'_'+letter.id+'_'+spec.key;
    const data='data-file="'+file.id+'" data-letter="'+letter.id+'" data-field="'+spec.key+'"';
    return '<div class="be-field '+(state.enabled?'be-field-selected':'')+'"><label class="be-field-toggle" for="'+id+'"><input id="'+id+'" type="checkbox" data-edit-toggle '+data+' '+(state.enabled?'checked':'')+' '+(!field&&!state.enabled?'disabled':'')+' /><span>'+escape(spec.label)+'</span></label>'+
      '<div class="be-original"><span>Original</span>'+escape(field?.value||'Not found — left unchanged')+'</div>'+
      control(spec.key,state.value,!state.enabled||!field,'data-edit-value '+data+' aria-label="New '+escape(spec.label)+' for '+escape(letter.name)+'"')+
      (!field&&state.enabled?'<p class="be-field-error">This field was not found. Uncheck it for this letter or exclude this file.</p>':'')+'</div>';
  }
  function renderFiles() {
    const open=new Set([...root.querySelectorAll('details[open][data-detail]')].map(n=>n.dataset.detail));
    el('batchEditFiles').innerHTML=model.files.length?model.files.map((file,index)=>{
      const valid=Boolean(file.doc), count=file.doc?.letters.length||0;
      return '<article class="be-file '+(!valid?'be-file-invalid':'')+'" data-file-card="'+file.id+'"><div class="be-file-head">'+
        '<label class="be-file-select"><input type="checkbox" data-include="'+file.id+'" '+(file.included?'checked':'')+' '+(!valid?'disabled':'')+' aria-label="Include '+escape(file.name)+'" /><span class="be-order">'+(index+1)+'</span><span><strong>'+escape(file.name)+'</strong><small>'+escape(valid?count+' letter'+(count===1?'':'s')+' detected':file.error)+'</small></span></label>'+
        '<div class="be-file-actions"><button class="btn subtle" data-move="'+file.id+'" data-direction="-1" '+(index===0?'disabled':'')+' aria-label="Move '+escape(file.name)+' up">↑</button><button class="btn subtle" data-move="'+file.id+'" data-direction="1" '+(index===model.files.length-1?'disabled':'')+' aria-label="Move '+escape(file.name)+' down">↓</button><button class="btn subtle" data-remove="'+file.id+'" aria-label="Remove '+escape(file.name)+'">Remove</button></div></div>'+
        (valid?file.doc.letters.map(letter=>{
          const detail=file.id+'_'+letter.id;
          return '<details class="be-letter" data-detail="'+detail+'" '+(open.has(detail)?'open':'')+'><summary><span>'+escape(letter.name)+'</span><small>Doc '+escape(letter.documentNo)+' · Edit individual fields</small></summary><div class="be-letter-toolbar"><p>Select only the fields you want to replace in this letter.</p><button class="btn subtle" data-reset="'+file.id+'" data-letter="'+letter.id+'">Reset this letter</button></div><div class="be-fields">'+engine().FIELDS.map(spec=>fieldRow(file,letter,spec)).join('')+'</div></details>';
        }).join(''):'')+'</article>';
    }).join(''):'<div class="be-empty"><h3>Your Word files will appear here</h3><p>Add multiple normal-case letters, then choose the fields to change. You can reorder files before exporting.</p></div>';
    updateCount();
  }
  function busy(value,message='') {
    model.busy=value;root.setAttribute('aria-busy',String(value));
    el('batchEditStatus').textContent=message;
    root.querySelectorAll('button,input,select').forEach(n=>{
      if(value){n.dataset.wasDisabled=String(n.disabled);n.disabled=true;}
      else if(n.dataset.wasDisabled!==undefined){n.disabled=n.dataset.wasDisabled==='true';delete n.dataset.wasDisabled;}
    });
    updateCount();
  }
  async function addFiles(list) {
    if(model.busy)return;
    const incoming=Array.from(list||[]);if(!incoming.length)return;
    invalidate();busy(true,'Reading Word files…');
    try {
      const total=model.files.reduce((n,f)=>n+f.size,0)+incoming.reduce((n,f)=>n+f.size,0);
      if(model.files.length+incoming.length>60||total>100*1024*1024)throw new Error('Use up to 60 files and 100 MB per batch. You can export another batch afterward.');
      for(let i=0;i<incoming.length;i++) {
        const file=incoming[i],row={id:String(model.nextId++),name:file.name,size:file.size,included:false,overrides:{},doc:null,error:''};
        el('batchEditStatus').textContent='Reading '+(i+1)+' of '+incoming.length+' — '+file.name;
        try {row.doc=await engine().read(await file.arrayBuffer(),file.name);row.included=true;}
        catch(e){row.error=e.message||'This file could not be read.';}
        model.files.push(row);
      }
      renderFiles();
    } catch(e){el('batchEditError').textContent=e.message;}
    finally {busy(false);el('batchEditInput').value='';}
  }
  async function prepare() {
    if(model.busy)return;
    invalidate();const revision=model.revision;
    const files=model.files.filter(f=>f.included&&f.doc);if(!files.length)return;
    busy(true,'Checking selected changes and preparing the combined Word file…');
    try {
      const edited=[],reviews=[];
      for(const file of files) {
        try {const result=engine().editedFiles(file.doc,changes(file));edited.push(result.files);reviews.push({file,changes:result.review});}
        catch(e){throw new Error(file.name+': '+e.message);}
      }
      const blob=await engine().combine(edited);
      if(model.revision!==revision)return;
      const letters=files.reduce((n,f)=>n+f.doc.letters.length,0), count=reviews.reduce((n,r)=>n+r.changes.length,0);
      model.prepared={blob,letters};
      el('batchEditReviewBody').innerHTML=reviews.map(({file,changes:items})=>'<section class="be-review-file"><h3>'+escape(file.name)+'</h3>'+(!items.length?'<p>Included unchanged. No selected text differs from the original.</p>':'<div class="be-review-scroll"><table><thead><tr><th>Letter / field</th><th>Original</th><th>New value</th></tr></thead><tbody>'+items.map(c=>'<tr><th>'+escape(file.doc.letters.find(l=>l.id===c.letterId).name)+'<small>'+escape(c.label)+'</small></th><td>'+escape(c.before)+'</td><td class="be-new">'+escape(c.after)+'</td></tr>').join('')+'</tbody></table></div>')+'</section>').join('');
      el('batchEditReviewSummary').textContent=count+' field change'+(count===1?'':'s')+' in '+letters+' letter'+(letters===1?'':'s')+'. Files will appear in the order shown above.';
      el('batchEditReview').hidden=false;
      el('batchEditReview').scrollIntoView({behavior:'smooth',block:'start'});
      el('batchEditReviewTitle').focus({preventScroll:true});
    } catch(e) {el('batchEditError').textContent=e.message||'The Word file could not be prepared.';}
    finally {busy(false);el('batchEditDownload').disabled=!model.prepared;}
  }
  function bind() {
    el('batchEditChoose').addEventListener('click',()=>el('batchEditInput').click());
    el('batchEditInput').addEventListener('change',e=>void addFiles(e.target.files));
    const drop=el('batchEditDrop');
    for(const type of ['dragenter','dragover'])drop.addEventListener(type,e=>{e.preventDefault();if(!model.busy)drop.classList.add('be-dragging');});
    for(const type of ['dragleave','drop'])drop.addEventListener(type,e=>{e.preventDefault();drop.classList.remove('be-dragging');});
    drop.addEventListener('drop',e=>void addFiles(e.dataTransfer.files));
    el('batchEditPrepare').addEventListener('click',()=>void prepare());
    el('batchEditClear').addEventListener('click',()=>{if(model.busy)return;model.files=[];invalidate();renderFiles();});
    el('batchEditDownload').addEventListener('click',()=>{
      if(!model.prepared||model.busy)return;
      const url=URL.createObjectURL(model.prepared.blob),a=document.createElement('a');
      a.href=url;a.download='Batch_Edited_'+model.prepared.letters+'_Letters_'+today()+'.docx';document.body.appendChild(a);a.click();a.remove();
      setTimeout(()=>URL.revokeObjectURL(url),30000);
      el('batchEditStatus').textContent='Combined Word file downloaded. Your original files are unchanged.';
    });
    root.addEventListener('input',e=>{
      if(model.busy)return;
      const input=e.target;
      if(input.matches('[data-shared-value]')){model.shared[input.dataset.sharedValue].value=input.value;invalidate();}
      if(input.matches('[data-edit-value]')){
        const file=model.files.find(f=>f.id===input.dataset.file);if(!file)return;
        const record=file.overrides[input.dataset.letter]??={};
        record[input.dataset.field]={enabled:true,value:input.value};invalidate();
      }
    });
    root.addEventListener('change',e=>{
      if(model.busy)return;
      const target=e.target;
      if(target.matches('[data-shared-toggle]')){
        const key=target.dataset.sharedToggle;model.shared[key].enabled=target.checked;
        el('batchEditShared_'+key).disabled=!target.checked;invalidate();renderFiles();
      }
      if(target.matches('[data-include]')){model.files.find(f=>f.id===target.dataset.include).included=target.checked;invalidate();}
      if(target.matches('[data-edit-toggle]')){
        const file=model.files.find(f=>f.id===target.dataset.file), letter=file.doc.letters.find(l=>l.id===target.dataset.letter);
        const record=file.overrides[letter.id]??={};
        record[target.dataset.field]={...effective(file,letter,target.dataset.field),enabled:target.checked};invalidate();renderFiles();
      }
      if(target.matches('[data-shared-value]')){model.shared[target.dataset.sharedValue].value=target.value;invalidate();renderFiles();}
    });
    root.addEventListener('click',e=>{
      if(model.busy)return;
      const remove=e.target.closest('[data-remove]'),move=e.target.closest('[data-move]'),reset=e.target.closest('[data-reset]');
      if(remove){model.files=model.files.filter(f=>f.id!==remove.dataset.remove);invalidate();renderFiles();}
      if(move){const i=model.files.findIndex(f=>f.id===move.dataset.move),to=i+Number(move.dataset.direction);if(to>=0&&to<model.files.length){[model.files[i],model.files[to]]=[model.files[to],model.files[i]];invalidate();renderFiles();}}
      if(reset){const file=model.files.find(f=>f.id===reset.dataset.reset);delete file.overrides[reset.dataset.letter];invalidate();renderFiles();}
    });
  }
  function open() {
    if(root)return;
    root=el('batchEditRoot');if(!root||!engine())return;
    root.innerHTML='<div class="be-intro"><div><h2>Update existing Word letters</h2><p>Choose what changes. Review every replacement. Download one Word file.</p></div><span class="be-format">Normal-case letters · .docx</span></div>'+
      '<div class="be-drop" id="batchEditDrop"><div><strong>Drop Word files here</strong><p>One letter or an existing batch per file. Add files from more than one folder.</p></div><button class="btn primary" id="batchEditChoose">＋ Add Word files</button><input id="batchEditInput" type="file" accept=".docx,.doc" multiple hidden /><small>Files stay in this browser session. Older .doc files must first be saved as .docx in Word.</small></div>'+
      '<div class="be-layout"><aside class="be-shared"><h3>Apply across selected files</h3><p>Nothing changes until you select a field.</p>'+['issueDate','signatory'].map(key=>{
        const label=engine().FIELDS.find(f=>f.key===key).label;
        return '<div class="be-shared-field"><label><input type="checkbox" data-shared-toggle="'+key+'" /> '+escape(label)+'</label>'+control(key,model.shared[key].value,true,'id="batchEditShared_'+key+'" data-shared-value="'+key+'" aria-label="New '+escape(label)+' for selected files"')+'</div>';
      }).join('')+'<p class="be-help">Changing the date leaves the document number year, passport dates and visa dates as they are. To change other fields, expand a letter on the right.</p><p class="be-help">Signatory changes replace the printed name and position. Existing pictures stay in place.</p></aside><div><div class="be-list-title"><h3>Files & individual edits</h3><button class="btn subtle" id="batchEditClear" disabled>Clear files</button></div><div id="batchEditFiles"></div></div></div>'+
      '<div class="be-error" id="batchEditError" role="alert"></div><div class="be-status" id="batchEditStatus" role="status" aria-live="polite"></div>'+
      '<section class="be-review" id="batchEditReview" hidden><h2 id="batchEditReviewTitle" tabindex="-1">Review changes</h2><p id="batchEditReviewSummary"></p><p>Existing fonts and spacing are kept. Longer replacement text may wrap in Word.</p><div id="batchEditReviewBody"></div></section>'+
      '<div class="be-bottom"><div><strong id="batchEditCount">0 files · 0 letters</strong><small>Original Word files stay unchanged.</small></div><div class="be-bottom-actions"><button class="btn" id="batchEditPrepare" disabled>Review changes</button><button class="btn primary" id="batchEditDownload" disabled>Download one Word file</button></div></div>';
    bind();renderFiles();
  }
  window.BUICBatchEdit={open};
})();
