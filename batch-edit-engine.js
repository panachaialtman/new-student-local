/* Scoped edits to existing normal-case letters. Never regenerate imported letters. */
(() => {
  'use strict';
  const enc = new TextEncoder(), dec = new TextDecoder();
  const MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  const MONTHS = ['มกราคม','กุมภาพันธ์','มีนาคม','เมษายน','พฤษภาคม','มิถุนายน','กรกฎาคม','สิงหาคม','กันยายน','ตุลาคม','พฤศจิกายน','ธันวาคม'];
  const DATE = '(\\d{1,2}\\s+(?:' + MONTHS.join('|') + ')\\s+\\d{4})';
  const SIGNATORIES = {
    somyot: {name:'ผู้ช่วยศาสตราจารย์ ดร. สมยศ วัฒนากมลชัย',role:'รองอธิการบดีสายนานาชาติ ปฏิบัติหน้าที่แทน'},
    duangthida: {name:'ผู้ช่วยศาสตราจารย์ ดร. ดวงธิดา นันทาภิรัตน์',role:'ผู้ช่วยอธิการบดีสายนานาชาติ ปฏิบัติหน้าที่แทน'}
  };
  const FIELDS = [
    ['issueDate','Sign / document date','date'], ['signatory','Signatory','signatory'],
    ['documentNo','Document number','text'], ['documentYear','Document number year (B.E.)','number'],
    ['fullName','Full name, including Mr. / Miss','text'], ['nationalityThai','Nationality (Thai)','text'],
    ['studentId','Student ID','text'], ['passportNo','Passport number','text'],
    ['passportExpiry','Passport expiry','date'], ['currentStayUntil','Visa expiry','date'],
    ['facultyThai','Faculty (Thai)','text'], ['programThai','Major (Thai)','text'],
    ['totalCredits','Total credits','number'], ['graduationYear','Graduation year (B.E.)','number'],
    ['studyYear','Study year','number'], ['registeredCredits','Registered credits','number'],
    ['creditHours','Study hours','number'], ['extendUntil','Extend until','date']
  ].map(([key,label,type]) => ({key,label,type}));
  const escape = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&apos;');
  const decode = value => value.replace(/&#x([\da-f]+);|&#(\d+);|&(amp|lt|gt|quot|apos);/gi, (_,h,n,k) => h ? String.fromCodePoint(parseInt(h,16)) : n ? String.fromCodePoint(+n) : ({amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"})[k]);
  const xmlOf = (files,path) => files.has(path) ? dec.decode(files.get(path).data) : '';
  const put = (files,path,xml) => files.set(path,{name:path,data:enc.encode(xml)});
  const attr = (xml,name) => decode(new RegExp('(?:^|\\s)' + name + '=["\']([^"\']*)["\']').exec(xml)?.[1] || '');
  const replaceAttr = (xml,name,value) => xml.replace(new RegExp('(' + name + '=["\'])[^"\']*(["\'])'), (_,a,b) => a+escape(value)+b);
  function validateXml(xml) {
    if (typeof DOMParser !== 'undefined' && new DOMParser().parseFromString(xml,'application/xml').getElementsByTagName('parsererror').length) {
      throw new Error('This Word file contains invalid XML. Open it in Word and save a new .docx copy.');
    }
  }
  function paragraphs(xml) {
    const out=[], stack=[];
    const re=/<w:p(?=[\s>])[^>]*>|<\/w:p>|<w:t(?=[\s>])([^>]*)>([\s\S]*?)<\/w:t>/g;
    for (const m of xml.matchAll(re)) {
      if (m[0].startsWith('</w:p')) {stack.pop();continue;}
      if (m[0].startsWith('<w:p')) {const p={start:m.index,text:'',tokens:[]};out.push(p);stack.push(p);continue;}
      const p=stack.at(-1);if(!p)continue;
      const text=decode(m[2]), open=m[0].indexOf('>')+1;
      p.tokens.push({start:m.index,end:m.index+m[0].length,open:m[0].slice(0,open),raw:m[0],text,at:p.text.length});
      p.text+=text;
    }
    return out;
  }
  function locate(ps,pattern,group=1,predicate=()=>true) {
    const found=[];
    for(const p of ps) if(predicate(p)) for(const m of p.text.matchAll(new RegExp(pattern,'gd'))) {
      if(!m[group]?.trim())continue;
      let [start,end]=m.indices[group];
      start+=m[group].length-m[group].trimStart().length;
      end-=m[group].length-m[group].trimEnd().length;
      found.push({p,start,end,value:p.text.slice(start,end)});
    }
    return found.length===1 ? found[0] : null;
  }
  function detect(xml) {
    if(!/<w:document\b/.test(xml))throw new Error('Use a standard Word .docx file with the normal-case letter layout.');
    validateXml(xml);
    if(/<w:(?:ins|del|moveFrom|moveTo|sdt|fldSimple|fldChar|instrText|footnoteReference|endnoteReference|commentReference|commentRangeStart|commentRangeEnd|altChunk|object)\b/.test(xml)) {
      throw new Error('This file contains tracked changes, linked fields, comments or embedded content. Save a plain .docx copy in Word before batch editing it.');
    }
    const ps=paragraphs(xml), starts=ps.filter(p=>/^\s*ที่\s*มกท\s*\/\s*ศนช\./.test(p.text));
    if(!starts.length)throw new Error('No normal-case visa extension letter was found. Use the original .docx, rather than a scan or an older .doc file.');
    return starts.map((first,index)=>{
      const end=starts[index+1]?.start??Infinity, part=ps.filter(p=>p.start>=first.start&&p.start<end);
      const full=part.map(p=>p.text).join('\n');
      if(!['ข้อมูลนักศึกษา','ข้อมูลการศึกษา','จำนวนหน่วยกิตรวม','ขออยู่ต่อเพื่อการศึกษาถึง'].every(label=>full.includes(label)) ||
          (full.match(/ข้อมูลนักศึกษา/g)||[]).length!==1)throw new Error('This file does not match the normal-case letter layout. Other letter topics are not supported in Batch edit yet.');
      const fields={};
      const add=(key,re,group=1,filter)=>{const field=locate(part,re,group,filter);if(field)fields[key]=field;};
      add('documentNo','มกท\\s*\\/\\s*ศนช\\.\\s*(.+?)\\s*\\/\\s*\\d{4}');
      add('documentYear','มกท\\s*\\/\\s*ศนช\\.[^\\n]+?\\/\\s*(\\d{4})');
      const subject=part.find(p=>p.text.includes('เรื่อง'));
      add('issueDate','^\\s*'+DATE+'\\s*$',1,p=>!subject||p.start<subject.start);
      add('fullName','ชื่อ\\s*[-–]\\s*นามสกุล\\s*([\\s\\S]+?)\\s*สัญชาติ');
      add('nationalityThai','สัญชาติ\\s*([\\s\\S]+?)\\s*รหัสนักศึกษา');
      add('studentId','รหัสนักศึกษา\\s*(\\d+)');
      add('passportNo','หมายเลขหนังสือเดินทาง\\s*([A-Za-z0-9-]+)');
      add('passportExpiry','วันหมดอายุ\\s*'+DATE);
      add('currentStayUntil','การขออยู่ต่อสิ้นสุด\\s*'+DATE);
      add('facultyThai','หลักสูตรปริญญา(?:ตรี|โท|เอก)\\s*([\\s\\S]+?)\\s*สาขาวิชา');
      add('programThai','(สาขาวิชา[\\s\\S]+?)\\s*ระยะเวลาหลักสูตร');
      add('totalCredits','จำนวนหน่วยกิตรวม\\s*([\\d,]+)');
      add('graduationYear','สำเร็จการศึกษาในปีการศึกษา\\s*(\\d{4})');
      add('studyYear','(?:ศึกษาอยู่|เริ่มศึกษา)ชั้นปีที่\\s*(\\d+)');
      add('registeredCredits','ลงทะเบียนจำนวน\\s*([\\d,]+)');
      add('creditHours','จำนวน\\s+([\\d,]+)\\s*ชั่วโมง');
      add('extendUntil','ขออยู่ต่อเพื่อการศึกษาถึง\\s*'+DATE);
      const after=part.find(p=>p.text.includes('ขอแสดงความนับถือ'));
      if(after){
        const sig=part.filter(p=>p.start>after.start);
        const name=locate(sig,'\\(\\s*([^()]+?)\\s*\\)');
        const role=locate(sig,'((?:รอง|ผู้ช่วย)อธิการบดี[^()\\n]*?ปฏิบัติหน้าที่แทน)');
        if(name&&role)fields.signatory={value:name.value+'\n'+role.value,name,role};
      }
      return {id:String(index),fields,name:fields.fullName?.value||'Letter '+(index+1),documentNo:fields.documentNo?.value||''};
    });
  }
  function isoDate(raw) {
    const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(String(raw));
    if(!m||+m[1]<1900||+m[1]>2199)throw new Error('Enter a valid date.');
    const d=new Date(Date.UTC(+m[1],+m[2]-1,+m[3]));
    if(d.getUTCFullYear()!==+m[1]||d.getUTCMonth()!==+m[2]-1||d.getUTCDate()!==+m[3])throw new Error('Enter a valid date.');
    return {year:+m[1],month:+m[2],day:+m[3]};
  }
  function dateValue(old,value) {
    const d=isoDate(value), m=/^\d{1,2}(\s+)\S+(\s+)\d{4}$/.exec(old);
    if(!m)throw new Error('The existing date could not be located precisely.');
    return d.day+m[1]+MONTHS[d.month-1]+m[2]+(d.year+543);
  }
  function toIso(value) {
    const m=/^(\d{1,2})\s+(\S+)\s+(\d{4})$/.exec(value);
    if(!m||!MONTHS.includes(m[2]))return '';
    return `${+m[3]-543}-${String(MONTHS.indexOf(m[2])+1).padStart(2,'0')}-${m[1].padStart(2,'0')}`;
  }
  function replacement(field,key,value) {
    const spec=FIELDS.find(f=>f.key===key);
    if(!spec)throw new Error('Unknown field.');
    if(!field)throw new Error(spec.label+' could not be located unambiguously. Leave it unselected for this letter.');
    if(spec.type==='date')return dateValue(field.value,value);
    const text=String(value??'').trim();
    if(!text||text.length>350||/[\r\n\t]/.test(text))throw new Error('Enter a single-line value for '+spec.label+'.');
    if(spec.type==='number'&&!/^\d[\d,]*$/.test(text))throw new Error('Enter a number for '+spec.label+'.');
    if(['documentYear','graduationYear'].includes(key)&&!/^2\d{3}$/.test(text))throw new Error('Enter a four-digit B.E. year.');
    if(key==='studentId'&&!/^\d+$/.test(text))throw new Error('Student ID must contain digits.');
    return text;
  }
  function plan(doc,changes) {
    const edits=[], review=[];
    for(const letter of doc.letters)for(const [key,value] of Object.entries(changes[letter.id]||{})) {
      if(key==='signatory'){
        const field=letter.fields.signatory, signer=SIGNATORIES[value];
        if(!field||!signer)throw new Error('The selected signatory cannot be applied to '+letter.name+'.');
        edits.push({...field.name,value:signer.name},{...field.role,value:signer.role});
        if(field.value!==signer.name+'\n'+signer.role)review.push({letterId:letter.id,key,label:'Signatory',before:field.value,after:signer.name+'\n'+signer.role});
      } else {
        const field=letter.fields[key], after=replacement(field,key,value);
        edits.push({...field,value:after});
        if(field.value!==after)review.push({letterId:letter.id,key,label:FIELDS.find(f=>f.key===key).label,before:field.value,after});
      }
    }
    return {edits:edits.filter(e=>e.p.text.slice(e.start,e.end)!==e.value),review};
  }
  function patch(xml,edits) {
    const values=new Map(), ranges=new Map();
    for(const edit of edits){
      let spans=ranges.get(edit.p)||[];
      if(spans.some(r=>r.start<edit.end&&r.end>edit.start))throw new Error('Two selected edits overlap.');
      spans.push(edit);ranges.set(edit.p,spans);
    }
    for(const [p,spans] of ranges) {
      for(const e of spans.sort((a,b)=>b.start-a.start)) {
        let remaining=e.value;
        const tokens=p.tokens.filter(t=>t.at+t.text.length>e.start&&t.at<e.end);
        for(let i=0;i<tokens.length;i++) {
          const t=tokens[i], current=values.get(t)??t.text;
          const a=Math.max(0,e.start-t.at), b=Math.min(t.text.length,e.end-t.at);
          const insert=i===tokens.length-1?remaining:remaining.slice(0,b-a);
          remaining=remaining.slice(insert.length);
          values.set(t,current.slice(0,a)+insert+current.slice(b));
        }
      }
    }
    const changes=[...values].filter(([t,v])=>t.text!==v).map(([t,v])=>{
      const open=/^\s|\s$/.test(v)&&!t.open.includes('xml:space=')?t.open.slice(0,-1)+' xml:space="preserve">':t.open;
      return {start:t.start,end:t.end,xml:open+escape(v)+'</w:t>'};
    });
    for(const c of changes.sort((a,b)=>b.start-a.start))xml=xml.slice(0,c.start)+c.xml+xml.slice(c.end);
    validateXml(xml);return xml;
  }
  async function read(buffer,name='Letter.docx') {
    if(!/\.docx$/i.test(name))throw new Error('Choose .docx files. For an older .doc file, use Word → Save As → .docx first.');
    if(buffer.byteLength>25*1024*1024)throw new Error('This file is larger than 25 MB. Use a smaller .docx copy.');
    const files=await ZipLite.readZip(buffer);
    if([...files.keys()].some(p=>p.startsWith('_xmlsignatures/')||/vbaProject\.bin$/i.test(p)))throw new Error('Signed or macro-enabled files are not supported. Use an unsigned .docx copy.');
    const xml=xmlOf(files,'word/document.xml');
    if(!xml||!files.has('[Content_Types].xml'))throw new Error('This is not a readable Word .docx file.');
    return {name,files,xml,letters:detect(xml)};
  }
  function editedFiles(doc,changes) {
    const {edits,review}=plan(doc,changes), files=new Map(doc.files);
    if(edits.length)put(files,'word/document.xml',patch(doc.xml,edits));
    return {files,review};
  }

  // Each input keeps its own part graph. Shared Word defaults must be compatible;
  // conflicting named styles are copied under fresh IDs instead of overwritten.
  function canonical(xml) {return xml.replace(/>\s+</g,'><').replace(/\s+w:rsid\w+="[^"]*"/g,'').trim();}
  function element(xml,name) {return new RegExp('<'+name+'\\b[^>]*(?:\\/>|>[\\s\\S]*?<\\/'+name+'>)').exec(xml)?.[0]||'';}
  function relationships(xml) {return [...xml.matchAll(/<Relationship\b[^>]*\/>/g)].map(m=>m[0]);}
  function resolve(part,target) {
    const segments=(target.startsWith('/')?target:part.slice(0,part.lastIndexOf('/')+1)+target).split('/'),out=[];
    for(const s of segments) {if(!s||s==='.')continue;if(s==='..'){if(!out.length)throw new Error('Invalid Word resource path.');out.pop();}else out.push(s);}
    return out.join('/');
  }
  const relType = re => attr(re,'Type').split('/').at(-1);
  function compatible(base,other) {
    const defaults=files=>element(xmlOf(files,'word/styles.xml'),'w:docDefaults');
    if(canonical(defaults(base))!==canonical(defaults(other)))throw new Error('The files use different default fonts or paragraph settings. Combine files from the same normal-case Word layout.');
    for(const path of ['word/theme/theme1.xml']) {
      if(canonical(xmlOf(base,path))!==canonical(xmlOf(other,path)))throw new Error('The files use different Word themes or font definitions. Combine files from the same normal-case Word layout.');
    }
    // Word records different coverage/substitution metadata for the same
    // installed font in the approved bachelor and master templates.
    const fontProfile=files=>canonical(xmlOf(files,'word/fontTable.xml').replace(/<w:(?:panose1|sig)\b[^>]*\/>/g,''));
    if(fontProfile(base)!==fontProfile(other))throw new Error('The files use different font definitions. Combine files from the same normal-case Word layout.');
    for(const tag of ['w:compat','w:defaultTabStop','w:evenAndOddHeaders','w:mirrorMargins','w:gutterAtTop']) {
      if(canonical(element(xmlOf(base,'word/settings.xml'),tag))!==canonical(element(xmlOf(other,'word/settings.xml'),tag)))throw new Error('The files have incompatible Word page or compatibility settings. Combine files from the same normal-case Word layout.');
    }
  }
  function body(xml) {
    const m=/<w:body\b[^>]*>([\s\S]*)<\/w:body>/.exec(xml);
    const sections=[...(m?.[1]||'').matchAll(/<w:sectPr\b[^>]*>(?:(?!<w:sectPr\b|<\/w:sectPr>)[\s\S])*<\/w:sectPr>/g)];
    const section=sections.at(-1);
    if(section&&(m[1].slice(section.index+section[0].length).trim()))throw new Error('The final Word section settings could not be preserved.');
    if(!m||!section)throw new Error('The Word page settings could not be preserved. Save a normal-case .docx copy in Word.');
    return {content:m[1].slice(0,section.index),section:section[0].trim()};
  }
  function sectionEnd(content,section) {
    const m=/<w:p\b[^>]*>(?:(?!<w:p\b)[\s\S])*?<\/w:p>\s*$/.exec(content);
    if(m&&!/<w:sectPr\b/.test(m[0])) {
      let p=m[0];
      if(/<w:pPr\b[^>]*>/.test(p))p=p.replace('</w:pPr>',section+'</w:pPr>');
      else if(/<w:pPr\s*\/>/.test(p))p=p.replace(/<w:pPr\s*\/>/,'<w:pPr>'+section+'</w:pPr>');
      else p=p.replace(/(<w:p\b[^>]*>)/,'$1<w:pPr>'+section+'</w:pPr>');
      return content.slice(0,m.index)+p;
    }
    return content+'<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="1" w:lineRule="exact"/>'+section+'</w:pPr></w:p>';
  }
  function remapStyles(base,source,prefix) {
    let styles=xmlOf(base,'word/styles.xml');const incoming=xmlOf(source,'word/styles.xml'),map={};
    const all=xml=>[...xml.matchAll(/<w:style\b[^>]*>[\s\S]*?<\/w:style>/g)].map(m=>m[0]);
    const existing=new Map(all(styles).map(s=>[attr(s,'w:styleId'),s]));
    for(const s of all(incoming)) {
      const id=attr(s,'w:styleId');
      if(!existing.has(id))map[id]=prefix+id;
      else if(canonical(s)!==canonical(existing.get(id))) {
        if(attr(s,'w:default')==='1'||attr(s,'w:default')==='true')throw new Error('The files have different default Word styles. Combine files using the same normal-case layout.');
        map[id]=prefix+id;
      }
    }
    const update=xml=>xml.replace(/<w:(?:pStyle|rStyle|tblStyle|basedOn|next|link|styleLink|numStyleLink)\b[^>]*\/?\s*>/g,t=>map[attr(t,'w:val')]?replaceAttr(t,'w:val',map[attr(t,'w:val')]):t);
    const additions=all(incoming).filter(s=>map[attr(s,'w:styleId')]).map(s=>{
      s=replaceAttr(s,'w:styleId',map[attr(s,'w:styleId')]);
      return update(s.replace(/<w:name\b[^>]*\/>/,t=>replaceAttr(t,'w:val',prefix+attr(t,'w:val'))));
    }).join('');
    if(additions){styles=styles.replace('</w:styles>',additions+'</w:styles>');put(base,'word/styles.xml',styles);}
    return update;
  }
  function remapNumbering(base,source,prefix) {
    const src=xmlOf(source,'word/numbering.xml');
    if(!src)return x=>x;
    let dest=xmlOf(base,'word/numbering.xml');
    if(!dest)throw new Error('A file uses a different numbered-list layout. Combine letters with matching Word list settings.');
    if(canonical(src)===canonical(dest))return x=>x;
    // A different numbering graph can change inherited style numbering. Refuse
    // rather than silently reformat a student letter.
    throw new Error('The files have different numbered-list definitions. Combine letters with matching Word list settings.');
  }
  function rootNamespaces(baseXml,sourceXml) {
    const base=/<w:document\b[^>]*>/.exec(baseXml)[0], source=/<w:document\b[^>]*>/.exec(sourceXml)[0];
    let root=base;
    for(const m of source.matchAll(/\s(xmlns(?::[\w-]+)?)="([^"]*)"/g)) {
      const known=attr(base,m[1]);
      if(known&&known!==m[2])throw new Error('The Word files use incompatible document namespaces.');
      if(!known)root=root.slice(0,-1)+' '+m[1]+'="'+m[2]+'">';
    }
    const ignorable=[...new Set((attr(base,'mc:Ignorable')+' '+attr(source,'mc:Ignorable')).trim().split(/\s+/))].filter(Boolean).join(' ');
    if(ignorable)root=attr(root,'mc:Ignorable')?replaceAttr(root,'mc:Ignorable',ignorable):root.slice(0,-1)+' mc:Ignorable="'+ignorable+'">';
    return baseXml.replace(base,root);
  }
  function resetHeaderLinks(section,rels,files,prefix) {
    let add='';const existing=[...section.matchAll(/<w:(?:header|footer)Reference\b[^>]*\/>/g)].map(m=>m[0]);
    for(const kind of ['header','footer'])for(const type of ['default','first','even']) {
      const known=existing.find(r=>r.startsWith('<w:'+kind+'Reference')&&attr(r,'w:type')===type);
      if(known){add+=known;continue;}
      const id=prefix+kind+type, path='word/'+id+'.xml', tag=kind==='header'?'hdr':'ftr';
      put(files,path,'<?xml version="1.0" encoding="UTF-8"?><w:'+tag+' xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p/></w:'+tag+'>');
      rels.push('<Relationship Id="'+id+'" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/'+kind+'" Target="/'+path+'"/>');
      add+='<w:'+kind+'Reference w:type="'+type+'" r:id="'+id+'"/>';
    }
    return section.replace(/<w:(?:header|footer)Reference\b[^>]*\/>/g,'').replace(/(<w:sectPr\b[^>]*>)/,'$1'+add);
  }
  async function combine(inputs) {
    if(!inputs.length)throw new Error('Select at least one readable Word file.');
    const base=new Map(inputs[0]), firstXml=xmlOf(base,'word/document.xml');
    if(inputs.length===1)return new Blob([await ZipLite.writeZip(base)],{type:MIME});
    let xml=firstXml, current=body(xml), content='', relXml=xmlOf(base,'word/_rels/document.xml.rels');
    if(!relXml)throw new Error('Word resource relationships are missing.');
    const addedRels=[], typeAdd=[], baseTypes=xmlOf(base,'[Content_Types].xml');
    let uid=Math.max(100000,...[...firstXml.matchAll(/\b(?:w:)?id="(\d+)"/g)].map(m=>+m[1]+1));
    for(let i=1;i<inputs.length;i++) {
      const source=inputs[i];let resourceId=i;
      while([...base.keys()].some(p=>p.startsWith('batch_edit_'+resourceId+'/'))||relXml.includes('Id="BE'+resourceId+'_'))resourceId++;
      const prefix='BE'+resourceId+'_', folder='batch_edit_'+resourceId+'/';
      compatible(inputs[0],source);
      const updateStyles=remapStyles(base,source,prefix), updateNumbers=remapNumbering(base,source,prefix);
      const sourceXml=xmlOf(source,'word/document.xml');xml=rootNamespaces(xml,sourceXml);
      const next=body(sourceXml), ids={}, sourceRels=relationships(xmlOf(source,'word/_rels/document.xml.rels'));
      const sourceTypes=xmlOf(source,'[Content_Types].xml');
      const globals=new Set(['styles','settings','theme','fontTable','webSettings','numbering','footnotes','endnotes']);
      // Copy the referenced resource graph, rather than adding duplicate main
      // documents, core properties or inactive global Word parts to the package.
      const resources=new Set();
      const visit=path=>{
        if(resources.has(path))return;
        if(!source.has(path))throw new Error('A Word resource is missing: '+path);
        resources.add(path);
        const slash=path.lastIndexOf('/'), relPath=path.slice(0,slash+1)+'_rels/'+path.slice(slash+1)+'.rels';
        if(source.has(relPath)){
          resources.add(relPath);
          for(const re of relationships(xmlOf(source,relPath)))if(attr(re,'TargetMode')!=='External')visit(resolve(path,attr(re,'Target')));
        }
      };
      for(const re of sourceRels)if(!globals.has(relType(re))&&attr(re,'TargetMode')!=='External')visit(resolve('word/document.xml',attr(re,'Target')));
      for(const path of resources) {
        const file=source.get(path);
        const name=folder+path;
        if(base.has(name))throw new Error('The document already contains a batch with conflicting resource names. Export this selection as separate batches.');
        let data=file.data;
        if(path.endsWith('.xml'))data=enc.encode(updateNumbers(updateStyles(dec.decode(data))));
        if(path.endsWith('.rels')) {
          let rel=dec.decode(data);
          rel=rel.replace(/<Relationship\b[^>]*\/>/g,t=>attr(t,'TargetMode')!=='External'&&attr(t,'Target').startsWith('/')?replaceAttr(t,'Target','/'+folder+attr(t,'Target').slice(1)):t);
          data=enc.encode(rel);
        }
        base.set(name,{name,data});
        const own=[...sourceTypes.matchAll(/<Override\b[^>]*\/>/g)].find(m=>attr(m[0],'PartName')==='/'+path)?.[0];
        const extension=path.split('.').at(-1);
        const fallback=[...sourceTypes.matchAll(/<Default\b[^>]*\/>/g)].find(m=>attr(m[0],'Extension')===extension)?.[0];
        const type=attr(own||fallback||'','ContentType');
        if(!type)throw new Error('A Word resource has no content type: '+path);
        typeAdd.push('<Override PartName="/'+name+'" ContentType="'+escape(type)+'"/>');
      }
      for(const rel of sourceRels) {
        const oldId=attr(rel,'Id');ids[oldId]=prefix+oldId;
        const type=relType(rel);
        if(globals.has(type)) {
          const existing=relationships(relXml).find(r=>relType(r)===type);
          if(existing)ids[oldId]=attr(existing,'Id');
          continue;
        }
        let re=replaceAttr(rel,'Id',ids[oldId]);
        if(attr(rel,'TargetMode')!=='External')re=replaceAttr(re,'Target','/'+folder+resolve('word/document.xml',attr(rel,'Target')));
        addedRels.push(re);
      }
      const idMap=new Map(), nameMap=new Map();
      let combined=next.content+next.section;
      const shapes=new Map();
      for(const m of combined.matchAll(/<v:(?:shape|shapetype|group)\b[^>]*\bid="([^"]+)"/g))shapes.set(m[1],prefix+m[1]);
      combined=combined.replace(/\b(id|o:spid|type|shapeid)="([^"]+)"/g,(all,key,id)=>{
        const hash=id.startsWith('#'),bare=hash?id.slice(1):id;
        return shapes.has(bare)?key+'="'+(hash?'#':'')+shapes.get(bare)+'"':all;
      });
      combined=combined.replace(/<w:bookmarkStart\b[^>]*>/g,t=>{
        const old=attr(t,'w:id'), name=attr(t,'w:name');idMap.set(old,String(uid++));nameMap.set(name,prefix+name);
        return replaceAttr(replaceAttr(t,'w:id',idMap.get(old)),'w:name',nameMap.get(name));
      }).replace(/<w:bookmarkEnd\b[^>]*>/g,t=>replaceAttr(t,'w:id',idMap.get(attr(t,'w:id'))||String(uid++)))
        .replace(/<w:hyperlink\b[^>]*>/g,t=>nameMap.has(attr(t,'w:anchor'))?replaceAttr(t,'w:anchor',nameMap.get(attr(t,'w:anchor'))):t)
        .replace(/<(?:wp:docPr|pic:cNvPr)\b[^>]*>/g,t=>replaceAttr(t,'id',String(uid++)))
        .replace(/\br:(id|embed|link)="([^"]+)"/g,(all,key,id)=>ids[id]?'r:'+key+'="'+ids[id]+'"':all);
      combined=updateNumbers(updateStyles(combined));
      const split=body('<w:body>'+combined+'</w:body>');
      // The incoming section starts on a new page and cannot inherit a previous
      // student's header/footer when its own file has none.
      let started=false;
      const resetFirst=s=>{if(started)return s;started=true;return resetHeaderLinks(s,addedRels,base,prefix);};
      split.content=split.content.replace(/<w:sectPr\b[^>]*>[\s\S]*?<\/w:sectPr>/,resetFirst);
      if(!started)split.section=resetFirst(split.section);
      // An omitted section type already means nextPage in Word.
      const startNext=s=> /<w:type\b[^>]*\/>/.test(s)?s.replace(/<w:type\b[^>]*\/>/,'<w:type w:val="nextPage"/>'):s;
      if(/<w:sectPr\b/.test(split.content))split.content=split.content.replace(/<w:sectPr\b[^>]*>[\s\S]*?<\/w:sectPr>/,startNext);
      else split.section=startNext(split.section);
      content+=sectionEnd(current.content,current.section);current=split;
    }
    xml=xml.replace(/(<w:body\b[^>]*>)[\s\S]*(<\/w:body>)/,(_,open,close)=>open+content+current.content+current.section+close);
    put(base,'word/document.xml',xml);
    put(base,'word/_rels/document.xml.rels',relXml.replace('</Relationships>',addedRels.join('')+'</Relationships>'));
    const existingTypes=new Set([...baseTypes.matchAll(/<Override\b[^>]*\/>/g)].map(m=>attr(m[0],'PartName')));
    for(const [path] of base)if(/^word\/BE\d+_(?:header|footer)/.test(path)&&!existingTypes.has('/'+path))typeAdd.push('<Override PartName="/'+path+'" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.'+(path.includes('_header')?'header':'footer')+'+xml"/>');
    put(base,'[Content_Types].xml',baseTypes.replace('</Types>',typeAdd.join('')+'</Types>'));
    for(const [path,file] of base)if(path.endsWith('.xml')||path.endsWith('.rels'))validateXml(dec.decode(file.data));
    return new Blob([await ZipLite.writeZip(base)],{type:MIME});
  }
  window.BUICBatchEditEngine={FIELDS,SIGNATORIES,read,plan,editedFiles,combine,toIso};
})();
