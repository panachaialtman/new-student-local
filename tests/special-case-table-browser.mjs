import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {chromium} from 'playwright';

await fs.mkdir('test-results',{recursive:true});
const browser=await chromium.launch({headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
const context=await browser.newContext({viewport:{width:1440,height:1000},acceptDownloads:true,serviceWorkers:'block',permissions:['clipboard-read','clipboard-write']});
const kinds=['cancel','graduated','criminal'];
const engines={cancel:'BUICCancelLetter',graduated:'BUICGraduatedLetter',criminal:'BUICCriminalRecord'};
const forms={cancel:'cancelLetterForm',graduated:'graduatedLetterForm',criminal:'criminalLetterForm'};
const errors=[],writes=[];
await context.addInitScript(()=>{
  sessionStorage.setItem('buic-student-memory-staff-token-v1','isolated-special-case-token');
  const native=URL.createObjectURL.bind(URL);window.__qaDownloads=[];
  URL.createObjectURL=blob=>{window.__qaDownloads.push(blob);return native(blob);};
});
await context.route('https://buic-central-hub.vercel.app/**',route=>{
  const request=route.request(),path=new URL(request.url()).pathname;
  if(!['GET','HEAD','OPTIONS'].includes(request.method()))writes.push(path);
  return route.fulfill(path==='/api/staff/session'?
    {json:{ok:true,staff:{id:'special-table-qa',username:'special-table-qa'}}}:
    {status:503,json:{error:'Isolated local test'}});
});
const page=await context.newPage();page.setDefaultTimeout(15000);
page.on('pageerror',e=>errors.push(e.message));
const stored=()=>page.evaluate(()=>VisaDB.getState('workspace_v02'));
async function waitStored(predicate){
  for(let attempt=0;attempt<80;attempt++){
    const value=await stored();if(predicate(value))return value;
    await page.waitForTimeout(75);
  }
  assert.fail('The expected workspace state was not committed');
}
const rows=()=>page.locator('#caseList .case-row');
async function open(kind){
  if(await page.locator('#menuToggle').isVisible()&&!await page.locator('#sidebar').evaluate(node=>node.classList.contains('open')))await page.locator('#menuToggle').click();
  await page.locator('.nav-item[data-case-category="'+kind+'"]').click();
  await page.locator('#workspaceView.active').waitFor();
}
async function close(id){await page.locator('#'+id+' [data-close="'+id+'"]').first().click();}
const field=(id,name)=>page.locator('[data-department-id="'+id+'"][data-department-field="'+name+'"]');
try {
  await page.goto('http://127.0.0.1:8124/');
  await page.waitForFunction(()=>window.BUICWorkspaceAuth?.isAuthenticated());
  await page.locator('#emptyState').waitFor();
  await page.evaluate(()=>{
    const letterCases=['cancel','graduated','criminal'].flatMap((kind,k)=>[1,2].map(n=>({
      id:'letter_'+kind+'_'+n,kind,createdAt:'2026-11-0'+n+'T08:00:00Z',updatedAt:'2026-11-0'+n+'T08:00:00Z',
      lastGeneratedAt:n===1?'2026-11-02T08:00:00Z':'',printCount:n===1?2:0,
      values:{documentNo:String(9000+k*10+n),issueDate:'2026-12-04',fullName:'MR. '+kind.toUpperCase()+' '+(n===1?'ONE':'TWO'),
        nationalityThai:'เมียนมา',passportNo:'QA'+kind+n,studentId:kind==='cancel'&&n===1?'':'169000'+k+'00'+n,
        reason:'ลาออก',otherReason:'',cancelDate:'2026-12-15',birthDate:'2000-02-14',
        majorThai:'สาขาวิชาบริหารธุรกิจ',facultyThai:'วิทยาลัยนานาชาติ',degreeLevel:'bachelor',
        policePlace:'ศูนย์พิสูจน์หลักฐาน 1',countryFullThai:'สาธารณรัฐแห่งสหภาพเมียนมา',signatory:'somyot',
        labelId:n===1?'label_waiting':'label_review',passportExpiry:'2030-09-08',currentStayUntil:'2027-01-31',extendUntil:'2027-07-31'}
    })));
    return VisaDB.setState('workspace_v02',{cases:[{id:'normal-preserved',caseCategory:'normal',createdAt:'2026-11-01T08:00:00Z',
      fullName:'NORMAL PRESERVED',studentId:'1690999000',documentNo:'N900',labelId:'label_waiting'}],
      letterCases,drafts:[],batches:[],settings:{caseLabels:[
        {id:'label_waiting',color:'#2563eb',name:'Waiting'},{id:'label_review',color:'#0f766e',name:'Review'}]}});
  });
  await page.reload();await page.locator('[data-case-id="normal-preserved"]').waitFor();
  for(const kind of kinds){
    await open(kind);assert.equal(await rows().count(),2);
    assert.equal(await page.locator('#draftsBtn').isVisible(),true);
    await page.locator('#caseLabelFilter').selectOption('label_waiting');assert.equal(await rows().count(),1);
    await page.locator('#caseLabelFilter').selectOption('all');
    await page.locator('#searchInput').fill('ONE');assert.equal(await rows().count(),1);
    await page.locator('#selectAll').click();assert.equal(await page.locator('#selectedCount').textContent(),'1 selected');
    await page.locator('#searchInput').fill('');
    await page.locator('#selectAll').click();assert.equal(await page.locator('#selectedCount').textContent(),'2 selected');
    await page.locator('#editGroupAssignBtn').click();
    await page.locator('#groupAssignSelect').selectOption('label_review');await page.locator('#saveGroupAssignBtn').click();
    await waitStored(data=>data.letterCases.filter(c=>c.kind===kind).every(c=>c.values.labelId==='label_review'));
    await page.locator('#groupCasesToggle').check();assert.equal(await page.locator('.case-group-heading').count(),1);
    assert.match(await page.locator('.case-group-heading').innerText(),/Review/);
    await page.locator('#groupCasesToggle').uncheck();
    await page.locator('#caseLabelFilter').selectOption('label_waiting');assert.equal(await rows().count(),0);
    await page.locator('#caseLabelFilter').selectOption('all');assert.match(await rows().first().textContent(),/ONE/);
    await rows().first().locator('.student-cell').click();
    const form=page.locator('#'+forms[kind]);await page.locator('#'+kind+'LetterModal').waitFor();
    assert.equal(await form.locator('[name="labelId"]').inputValue(),'label_review');
    await form.locator('[name="passportExpiry"]').fill('2031-09-08');
    await page.locator('#'+kind+'SaveCase').click();await page.locator('#'+kind+'LetterModal').waitFor({state:'hidden'});
    await waitStored(data=>data.letterCases.find(c=>c.id==='letter_'+kind+'_1').values.passportExpiry==='2031-09-08');
    await page.locator('#selectAll').click();await page.locator('#departmentTableBtn').click();
    await page.locator('#departmentModal').waitFor();assert.equal(await page.locator('.department-table tbody tr').count(),2);
    const first='letter_'+kind+'_1';
    assert.equal(await field(first,'fullName').inputValue(),'Mr. '+kind[0].toUpperCase()+kind.slice(1)+' One');
    assert.equal(await field(first,'signDate').inputValue(),'2026-12-04');
    assert.equal(await field(first,'extendUntil').inputValue(),'2027-07-31');
    await field(first,'extendUntil').fill('2027-08-12');
    await field(first,'passportExpiry').fill('2032-09-08');
    assert.equal(await field(first,'extendUntil').inputValue(),'2027-08-12','expiry edits preserve an explicitly entered topic date');
    if(kind==='cancel')await field(first,'studentId').fill('1690000999');
    await page.locator('#copyDepartmentBtn').click();
    const text=await page.evaluate(()=>navigator.clipboard.readText());
    const copied=text.split('\n').map(row=>row.split('\t'));
    assert.equal(copied.length,2);
    for(const row of copied){assert.equal(row.length,9);assert.equal(row[3],'');assert.equal(row[6],'');}
    assert.equal(copied[0][0],'Dec 4, 2026');assert.equal(copied[0][5],'Sep 8, 2032');assert.equal(copied[0][8],'Aug 12, 2027');
    const excel=page.waitForEvent('download');await page.locator('#downloadDepartmentBtn').click();
    assert((await excel).suggestedFilename().endsWith('.xlsx'));
    await page.screenshot({path:'test-results/'+kind+'-shared-department-table.png'});
    await close('departmentModal');
    await page.locator('#prepareBatchBtn').click();
    assert.equal(await page.locator('#generateBatchBtn').isEnabled(),true);
    await page.locator('#batchIssueDate').fill('2026-12-09');
    const downloaded=page.waitForEvent('download');await page.locator('#generateBatchBtn').click();
    assert((await downloaded).suggestedFilename().includes('2_Students'));
    await page.locator('#batchModal').waitFor({state:'hidden'});
    await waitStored(data=>data.letterCases.filter(c=>c.kind===kind).every(c=>c.lastGeneratedAt&&c.values.issueDate==='2026-12-09'));
    const verified=await page.evaluate(async({kind,engineName})=>{
      const files=await ZipLite.readZip(await window.__qaDownloads.at(-1).arrayBuffer()),decoder=new TextDecoder();
      const text=xml=>[...new DOMParser().parseFromString(xml,'application/xml').getElementsByTagNameNS(
        'http://schemas.openxmlformats.org/wordprocessingml/2006/main','t')].map(node=>node.textContent);
      const xml=decoder.decode(files.get('word/document.xml').data);
      const data=await VisaDB.getState('workspace_v02');
      const cases=data.letterCases.filter(c=>c.kind===kind).sort((a,b)=>a.createdAt.localeCompare(b.createdAt));
      const expected=[];let singleStyles='';
      for(const item of cases){
        const values={...item.values};
        if(kind==='cancel')values.signatory={name:'ผู้ช่วยศาสตราจารย์ ดร. สมยศ วัฒนากมลชัย',role:'รองอธิการบดีสายนานาชาติ ปฏิบัติหน้าที่แทน'};
        const single=await window[engineName].create(values),parts=await ZipLite.readZip(await single.arrayBuffer());
        expected.push(...text(decoder.decode(parts.get('word/document.xml').data)));
        singleStyles=decoder.decode(parts.get('word/styles.xml').data);
      }
      return {actual:text(xml),expected,pageBreaks:(xml.match(/<w:pageBreakBefore/g)||[]).length,
        stylesMatch:decoder.decode(files.get('word/styles.xml').data)===singleStyles,printCounts:cases.map(item=>item.printCount)};
    },{kind,engineName:engines[kind]});
    assert.deepEqual(verified.actual,verified.expected);
    assert.equal(verified.stylesMatch,true);assert(verified.pageBreaks>=1);assert.deepEqual(verified.printCounts,[3,1]);
    await page.screenshot({path:'test-results/'+kind+'-shared-case-table.png'});
    await page.locator('#addStudentBtn').click();
    await page.locator('#'+forms[kind]+' [name="fullName"]').fill('MR. '+kind.toUpperCase()+' DRAFT');
    await page.locator('#'+kind+'SaveDraft').click();await page.locator('#draftsModal').waitFor();
    await page.locator('[data-draft-id]').filter({hasText:kind.toUpperCase()+' DRAFT'}).locator('[data-draft-open]').click();
    assert.equal(await page.locator('#'+forms[kind]+' [name="fullName"]').inputValue(),'MR. '+kind.toUpperCase()+' DRAFT');
    await close(kind+'LetterModal');
    console.log('PASS '+kind+' shared grouping, search, multi-select, department table, Excel, exact Word text/styles and draft resumption');
  }
  await page.evaluate(()=>window.dispatchEvent(new CustomEvent('buic-student-memory-selected',{detail:{
    student:{student_id:'1690123000',full_name:'Remembered Student',title:'MR',nationality_th:'เมียนมา'},
    passport:{passport_number:'MEMORY-QA',expiry_date:'2032-09-08'},visa:{visa_expiry_date:'2027-01-31'}
  }})));
  await page.locator('#criminalLetterModal').waitFor();
  assert.equal(await page.locator('#studentModal').isVisible(),false);
  assert.equal(await page.locator('#criminalLetterForm [name="studentId"]').inputValue(),'1690123000');
  assert.equal(await page.locator('#criminalLetterForm [name="fullName"]').inputValue(),'MR. Remembered Student');
  await close('criminalLetterModal');
  const before=await stored();assert.equal(before.letterCases.length,6);assert.equal(before.cases.length,1);assert.equal(before.drafts.length,3);
  await page.locator('.nav-item[data-view="settings"]').click();await page.locator('[data-settings-tab="data"]').click();
  const backupPromise=page.waitForEvent('download');await page.locator('#backupBtn').click();await backupPromise;
  const backup=await page.evaluate(()=>window.__qaDownloads.at(-1).text());assert.equal(JSON.parse(backup).letterCases.length,6);
  for(const kind of kinds){
    await open(kind);
    if(await page.locator('#selectionBar').isVisible())await page.locator('#clearSelectionBtn').click();
    await rows().first().locator('[data-case-select]').press('Space');
    page.once('dialog',dialog=>dialog.accept());await page.locator('#deleteSelectedBtn').click();
    await waitStored(data=>data.letterCases.filter(c=>c.kind===kind).length===1);
  }
  await page.locator('#restoreFileInput').setInputFiles({name:'qa-backup.visabackup',mimeType:'application/json',buffer:Buffer.from(backup)});
  await waitStored(data=>data.letterCases.length===6&&data.drafts.length===3);
  await page.reload();await page.locator('[data-case-id="normal-preserved"]').waitFor();
  await open('cancel');assert.equal(await rows().count(),2);assert.match(await rows().first().textContent(),/Last printed \/ downloaded:/);
  await page.setViewportSize({width:390,height:844});await open('graduated');assert.equal(await rows().count(),2);
  for(const row of await rows().all())await row.locator('[data-case-select]').click();
  await page.locator('#departmentTableBtn').click();
  assert.equal(await page.locator('.department-table tbody tr').count(),2);
  await page.screenshot({path:'test-results/special-case-department-mobile.png'});
  assert.deepEqual(errors,[]);assert.deepEqual(writes,[]);
  console.log('PASS existing case IDs/history, backup/restore, topic isolation, selected deletion and mobile');
}finally{await browser.close();}
