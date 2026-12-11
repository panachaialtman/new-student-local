(() => {
  'use strict';

  const STORAGE_KEY = 'buic_new_student_visa_workspace_v01';
  const BATCH_KEY = 'buic_new_student_visa_batches_v01';
  const SETTINGS_KEY = 'buic_new_student_visa_settings_v01';

  const STATUS_META = {
    all: { label: 'All' },
    ready: { label: 'Ready', className: 'status-ready' },
    missing_info: { label: 'Needs attention', className: 'status-missing' },
    generated: { label: 'Generated', className: 'status-generated' },
    completed: { label: 'Completed', className: 'status-completed' },
    draft: { label: 'Draft', className: 'status-draft' },
  };

  const SIGNATORY_PROFILES = {
    somyot: {
      name: 'ผู้ช่วยศาสตราจารย์ ดร. สมยศ วัฒนากมลชัย',
      role: 'รองอธิการบดีสายนานาชาติ ปฏิบัติหน้าที่แทน',
    },
    duangthida: {
      name: 'ผู้ช่วยศาสตราจารย์ ดร. ดวงธิดา นันทาภิรัตน์',
      role: 'ผู้ช่วยอธิการบดีสายนานาชาติ ปฏิบัติหน้าที่แทน',
    },
  };

  const BUILTIN_TEMPLATE_NAMES = {
    letter16: 'Visa Extension Letter 16',
    letter76: 'Visa Extension Letter 76',
    studentList: 'Student List',
    exchange: 'Exchange Student Visa Letter',
    non_o: 'Non-O to ED Transfer Letter',
    transfer: 'Transfer letter (ย้ายสถาบัน)',
  };

  const CASE_TYPES = {
    normal: { label: 'Normal cases', entry: 'Normal student', icon: '▦', heading: 'NEW & CURRENT STUDENTS' },
    exchange: { label: 'Exchange students', entry: 'Exchange student', icon: '⇄', heading: 'EXCHANGE LETTERS' },
    transfer: { label: 'Transfer', entry: 'Transfer student', icon: '⇥', heading: 'ย้ายสถาบัน' },
    non_o: { label: 'Non-O → ED transfer', entry: 'Non-O transfer', icon: '↗', heading: 'NON-O TRANSFER LETTERS' },
    cancel: { label: 'Cancel', entry: 'Cancellation', icon: '×', heading: 'STUDENT VISA CANCELLATION' },
    graduated: { label: 'Graduated', entry: 'Graduated student', icon: '✓', heading: 'GRADUATED · ED PLUS' },
    criminal: { label: 'Criminal Record', entry: 'Criminal Record', icon: '◇', heading: 'CRIMINAL RECORD LETTER' },
  };

  const PROGRAM_TYPE_OPTIONS = [
    ['international', 'International program'],
    ['chinese_international', 'Chinese International program'],
    ['thai', 'Thai program'],
    ['graduate', 'Graduate School'],
  ];

  const DEFAULT_STUDENT_LIST_COLUMNS = ['หน.บน.', 'ผศ.ดร.ธรรญธร', 'อ.เนาวกานต์'];
  const MAX_STUDENT_LIST_COLUMNS = 6;
  const CASE_LABEL_COLORS = ['#2563eb','#0f766e','#e58a16','#be3a46','#8b5cf6','#0f8ba7','#64748b','#db4a91'];
  const MAX_CASE_LABELS = CASE_LABEL_COLORS.length;

  const state = {
    programs: [],
    nationalities: [],
    cases: [],
    drafts: [],
    activeDraftId: null,
    batches: [],
    letterCases: [],
    activeLetterCaseIds: {cancel:null,graduated:null,criminal:null},
    selected: new Set(),
    activeCategory: 'normal',
    activeStatus: 'all',
    activeLabelId: 'all',
    groupByLabel: false,
    search: '',
    programTypeFilter: 'all',
    activeCaseId: null,
    editing: false,
    settings: {
      signatory: 'somyot',
      newStudentPrefixes: '169, 769, 869, 969',
      studentListColumns: [...DEFAULT_STUDENT_LIST_COLUMNS],
      letterReviewBoxEnabled: false,
      caseLabels: [],
      exchangeUniversities: [],
      lastExchangeAcademicYear: null,
    },
    templates: { letter16: null, letter76: null, studentList: null, exchange: null, non_o: null, transfer: null },
  };

  const el = (id) => document.getElementById(id);
  const escapeHtml = (value = '') => String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');

  function uid(prefix = 'case') {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  }

  function normalizeDrafts(rows) {
    if(!Array.isArray(rows))return [];
    const seen=new Set();
    return rows.filter(draft=>draft&&typeof draft==='object'&&
      typeof draft.id==='string'&&draft.id.startsWith('draft_')&&
      draft.values&&typeof draft.values==='object'&&!Array.isArray(draft.values)&&
      !seen.has(draft.id)&&seen.add(draft.id)
    ).map(draft=>({
      id:draft.id,createdAt:String(draft.createdAt||''),updatedAt:String(draft.updatedAt||''),
      values:{...draft.values}
    }));
  }

  function renderDraftsButton() {
    const button=el('draftsBtn'),count=state.drafts.length;
    if(!button)return;
    el('draftsCount').textContent=String(count);
    button.setAttribute('aria-label','Open '+count+' saved student draft'+(count===1?'':'s'));
  }
  function renderDraftsModal() {
    const list=el('draftsList');if(!list)return;
    renderDraftsButton();
    const drafts=[...state.drafts].sort((a,b)=>String(b.updatedAt||'').localeCompare(String(a.updatedAt||'')));
    list.innerHTML=drafts.length?drafts.map(draft=>{
      const name=String(draft.values.fullName||'').trim()||'Untitled student draft';
      const id=String(draft.values.studentId||draft.values.documentNo||'').trim();
      const cat=CASE_TYPES[draft.values.caseCategory]?.label||'Normal cases';
      const stamp=draft.updatedAt?new Date(draft.updatedAt).toLocaleString():'';
      return `<div class="student-draft-card" data-draft-id="${escapeHtml(draft.id)}">
        <div class="student-draft-info">
          <strong>${escapeHtml(name)}</strong>
          <span>${escapeHtml(cat)}${id?' · '+escapeHtml(id):''}</span>
          <small>Saved ${escapeHtml(stamp)} · Not added to active cases</small>
        </div>
        <div class="student-draft-actions">
          <button type="button" class="btn subtle" data-draft-open="${escapeHtml(draft.id)}">Edit draft</button>
          <button type="button" class="btn subtle draft-delete-btn" data-draft-delete="${escapeHtml(draft.id)}">Delete</button>
        </div>
      </div>`;
    }).join(''):'<div class="drafts-empty"><strong>No student drafts yet.</strong><span>Start a new student, enter any available details, then select Save draft.</span></div>';
  }
  function readDraftValues(form) {
    const values=Object.fromEntries(new FormData(form).entries());
    values.currentStudent=Boolean(form.elements.currentStudent?.checked);
    values.enabledOverrides={};
    for(const name of ['studyYearOverride','graduationYearOverride']){
      values.enabledOverrides[name]=Boolean(form.querySelector('[data-unlock-target="new_'+name+'"]')?.checked);
    }
    return values;
  }
  function restoreDraftValues(form,values) {
    if(!values||typeof values!=='object')return;
    // Respect dependency order: type -> faculty -> major, then restore all
    // other fields without triggering student-ID auto-guessing on saved drafts.
    for(const name of ['programType','facultyKey','programKey']){
      const control=form.elements[name];
      if(!control || typeof values[name]!=='string')continue;
      control.value=values[name];
      if(name!=='programKey')control.dispatchEvent(new Event('change',{bubbles:true}));
    }
    Object.entries(values).forEach(([name,value])=>{
      if(['programType','facultyKey','programKey','caseCategory','enabledOverrides'].includes(name))return;
      const control=form.elements[name];
      if(!control)return;
      if(control.type==='checkbox')control.checked=Boolean(value);
      else control.value=String(value??'');
    });
    for(const name of ['studyYearOverride','graduationYearOverride']){
      const enabled=Boolean(values.enabledOverrides?.[name]);
      const checkbox=form.querySelector('[data-unlock-target="new_'+name+'"]');
      if(checkbox){checkbox.checked=enabled;checkbox.dispatchEvent(new Event('change',{bubbles:true}));}
      if(enabled && form.elements[name])form.elements[name].value=String(values[name]??'');
    }
    form.querySelector('[data-request-rule="new"]')?.dispatchEvent(new Event('change',{bubbles:true}));
    updateAutomaticStudyFields(form);
    const nationality=form.querySelector('[data-nationality-input]');
    if(nationality)nationality.dataset.confirmedThai=
      state.nationalities.some(row=>row.thai===nationality.value)?nationality.value:'';
  }
  // Snapshots belong to the currently open Add Student dialog, not active
  // student cases. They retain category-specific fields while shared details
  // follow the user across each case-type switch.
  let entryCategorySnapshots={};
  function resetEntryCategorySnapshots(saved={}) {
    entryCategorySnapshots={};
    for(const category of Object.keys(CASE_TYPES)){
      const values=saved[category];
      if(values && typeof values==='object' && !Array.isArray(values))
        entryCategorySnapshots[category]={...values};
    }
  }
  function valuesForSwitchedCaseType(current,nextCategory,snapshots) {
    return {...(snapshots[nextCategory]||{}),...current,caseCategory:nextCategory};
  }
  function switchEntryCaseType(form,nextCategory,currentCategory) {
    if(nextCategory===currentCategory)return;
    const current=readDraftValues(form);
    const confirmedThai=form.querySelector('[data-nationality-input]')?.dataset.confirmedThai||'';
    entryCategorySnapshots[currentCategory]=current;
    // The currently visible shared fields take precedence, but form fields
    // belonging only to the destination category are loaded from its snapshot.
    const nextValues=valuesForSwitchedCaseType(current,nextCategory,entryCategorySnapshots);
    renderStudentForm(nextCategory);
    restoreDraftValues(el('studentForm'),nextValues);
    if(state.activeDraftId)el('studentModalTitle').textContent='Edit draft · Add student';
    const restored=el('studentForm').querySelector('[data-nationality-input]');
    if(restored)restored.dataset.confirmedThai=confirmedThai;
    // Avoid resetting the scroll position or displaying a destructive warning.
  }
  function openNewStudentForm() {
    resetEntryCategorySnapshots();
    state.activeDraftId=null;
    renderStudentForm();
    el('saveStudentDraftBtn').textContent='Save draft';
    openModal('studentModal');
  }
  function openDraft(id) {
    const draft=state.drafts.find(row=>row.id===id);
    if(!draft)return;
    closeModal('draftsModal');
    if(LETTER_CASES[draft.values.caseCategory]){openLetterDraft(draft);return;}
    state.activeDraftId=draft.id;
    resetEntryCategorySnapshots(draft.values.caseTypeSnapshots);
    renderStudentForm(draft.values.caseCategory);
    restoreDraftValues(el('studentForm'),draft.values);
    el('studentModalTitle').textContent='Edit draft · Add student';
    el('saveStudentDraftBtn').textContent='Update draft';
    openModal('studentModal');
  }
  async function saveStudentDraft() {
    const values=readDraftValues(el('studentForm'));
    values.caseTypeSnapshots={...entryCategorySnapshots,
      [values.caseCategory]:{...values}};
    const now=new Date().toISOString();
    const existing=state.drafts.find(draft=>draft.id===state.activeDraftId);
    if(existing){existing.values=values;existing.updatedAt=now;}
    else{
      const draft={id:uid('draft'),createdAt:now,updatedAt:now,values};
      state.drafts.push(draft);
      state.activeDraftId=draft.id;
    }
    const saved=await persist();
    if(!saved){
      toast('Draft not saved','Browser storage is unavailable. Keep this window open and try again.',true);
      return;
    }
    renderDraftsButton();renderDraftsModal();
    closeModal('studentModal');openModal('draftsModal');
    toast('Draft saved','This unfinished student is stored locally and is not an active case.');
  }

  function todayIso() {
    const d = new Date();
    return toIsoDate(d);
  }

  function toIsoDate(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function parseIsoDate(value) {
    if (!value) return null;
    const [y, m, d] = value.split('-').map(Number);
    if (!y || !m || !d) return null;
    return new Date(y, m - 1, d);
  }

  function addMonths(value, count) {
    const source = parseIsoDate(value);
    if (!source) return '';
    const day = source.getDate();
    const target = new Date(source.getFullYear(), source.getMonth() + count, 1);
    const last = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
    // BU operational rule: if the same calendar day does not exist in the
    // target month, use the FIRST day of the following month, not the last
    // day of the target month. E.g. 2026-10-31 + 6m -> 2027-05-01.
    target.setDate(day > last ? last + 1 : day);
    return toIsoDate(target);
  }

  function endOfMonth(value) {
    const source = parseIsoDate(value);
    if (!source) return '';
    const end = new Date(source.getFullYear(), source.getMonth() + 1, 0);
    return toIsoDate(end);
  }

  function formatDate(value, options = {}) {
    const d = parseIsoDate(value);
    if (!d) return '—';
    return new Intl.DateTimeFormat('en-GB', {
      day: '2-digit', month: 'short', year: 'numeric', ...options,
    }).format(d);
  }

  function caseCreatedTime(item) {
    const value = Date.parse(item?.createdAt || '');
    return Number.isFinite(value) ? value : 0;
  }

  function sortCasesOldestFirst(items) {
    return [...items].sort((a, b) => {
      const diff = caseCreatedTime(a) - caseCreatedTime(b);
      if (diff) return diff;
      return String(a.id || '').localeCompare(String(b.id || ''));
    });
  }

  function migrateCaseOrder(items) {
    const list = Array.isArray(items) ? items.map(normalizeCase) : [];
    if (!list.length) return list;

    const missing = list.filter((item) => !item.createdAt);
    if (missing.length === list.length) {
      // Legacy builds inserted every new case at the top, so the stored order is
      // newest -> oldest. Assign timestamps that preserve that history, then sort.
      const base = Date.now();
      list.forEach((item, index) => {
        item.createdAt = new Date(base - index * 1000).toISOString();
      });
    } else if (missing.length) {
      const existing = list.map(caseCreatedTime).filter(Boolean);
      let cursor = (existing.length ? Math.min(...existing) : Date.now()) - missing.length * 1000;
      list.forEach((item) => {
        if (!item.createdAt) {
          item.createdAt = new Date(cursor).toISOString();
          cursor += 1000;
        }
      });
    }
    return sortCasesOldestFirst(list);
  }

  function inferRule(caseItem) {
    const rule = caseItem.requestRuleOverride;
    return ['six_months', 'one_year', 'manual'].includes(rule) ? rule : 'six_months';
  }

  function calculateRequestedUntil(caseItem) {
    const rule = inferRule(caseItem);
    if (rule === 'six_months') return addMonths(caseItem.currentStayUntil, 6);
    if (rule === 'one_year') return addMonths(caseItem.currentStayUntil, 12);
    if (rule === 'manual') return caseItem.manualRequestUntil || '';
    return '';
  }

  // The passport expiration date is a hard ceiling for every letter, even
  // when a staff member dismisses the separate on-screen warning.
  function calculateRequestUntil(caseItem) {
    const requested = calculateRequestedUntil(caseItem);
    const expiry = String(caseItem.passportExpiry || '').trim();
    return requested && expiry && expiry < requested ? expiry : requested;
  }

  function isPassportCapped(caseItem) {
    const requested = calculateRequestedUntil(caseItem);
    const expiry = String(caseItem.passportExpiry || '').trim();
    return Boolean(requested && expiry && expiry < requested);
  }

  function ruleLabel(caseItem) {
    const labels = { six_months: '+6 months', one_year: '+1 year', manual: 'Manual Date' };
    return labels[inferRule(caseItem)] || '+6 months';
  }

  function normalizeSignatoryKey(value) {
    const raw = String(value || '').trim();
    if (SIGNATORY_PROFILES[raw]) return raw;
    if (raw.includes('ดวงธิดา')) return 'duangthida';
    return 'somyot';
  }

  function signatoryProfile(value) {
    return SIGNATORY_PROFILES[normalizeSignatoryKey(value)];
  }

  function signatoryOptions(selected) {
    const key = normalizeSignatoryKey(selected);
    return Object.entries(SIGNATORY_PROFILES).map(([id, profile]) =>
      `<option value="${id}" ${id === key ? 'selected' : ''}>${escapeHtml(profile.name)}</option>`
    ).join('');
  }

  function signatoryPreview(value) {
    const profile = signatoryProfile(value);
    return `<div class="signature-preview"><strong>(${escapeHtml(profile.name)})</strong><span>${escapeHtml(profile.role)}</span><span>อธิการบดี</span></div>`;
  }


  function studentListColumns() {
    const saved = state.settings.studentListColumns;
    if (!Array.isArray(saved)) state.settings.studentListColumns = [...DEFAULT_STUDENT_LIST_COLUMNS];
    else state.settings.studentListColumns = saved.slice(0, MAX_STUDENT_LIST_COLUMNS)
      .map(value => String(value ?? '').trim().slice(0, 70)).filter(Boolean);
    return state.settings.studentListColumns;
  }

  function renderListColumnSettings() {
    const root = el('studentListColumnsEditor');
    if (!root) return;
    const labels = studentListColumns();
    root.innerHTML = labels.length ? labels.map((name, i) => `
      <div class="list-column-item" data-column-index="${i}">
        <span class="list-column-index">${i + 1}.</span>
        <input class="list-column-name" type="text" maxlength="70" aria-label="Letter checker name ${i + 1}" value="${escapeHtml(name)}" />
        <button type="button" class="list-column-control" data-action="up" aria-label="Move up" ${i === 0 ? 'disabled' : ''}>↑</button>
        <button type="button" class="list-column-control" data-action="down" aria-label="Move down" ${i === labels.length - 1 ? 'disabled' : ''}>↓</button>
        <button type="button" class="list-column-control list-column-remove" data-action="remove" aria-label="Delete column">×</button>
      </div>`).join('') : '<div class="list-column-empty">No letter checkers configured. The list will contain only the date and student details.</div>';
    el('addStudentListColumnBtn').disabled = labels.length >= MAX_STUDENT_LIST_COLUMNS;
    el('studentListColumnCount').textContent = `${labels.length} letter checker${labels.length === 1 ? '' : 's'} · Saved locally`;
  }

  function bindListColumnSettings() {
    const root = el('studentListColumnsEditor');
    root?.addEventListener('change', event => {
      const input = event.target.closest('.list-column-name');
      if (!input) return;
      const idx = Number(input.closest('[data-column-index]').dataset.columnIndex);
      const name = input.value.trim();
      if (!name) {
        input.value = studentListColumns()[idx];
        toast('Checker name required', 'Give the letter checker a name or use × to remove it.', true);
        return;
      }
      studentListColumns()[idx] = name;
      input.value = name;
      persist();
    });
    root?.addEventListener('keydown', event => {
      if (event.key === 'Enter' && event.target.matches('.list-column-name')) {
        event.preventDefault();
        event.target.blur();
      }
    });
    root?.addEventListener('click', event => {
      const button = event.target.closest('[data-action]');
      if (!button) return;
      const idx = Number(button.closest('[data-column-index]').dataset.columnIndex);
      const list = studentListColumns();
      if (button.dataset.action === 'remove') list.splice(idx, 1);
      if (button.dataset.action === 'up' && idx > 0) [list[idx - 1], list[idx]] = [list[idx], list[idx - 1]];
      if (button.dataset.action === 'down' && idx < list.length - 1) [list[idx + 1], list[idx]] = [list[idx], list[idx + 1]];
      persist();
      renderListColumnSettings();
    });
    el('addStudentListColumnBtn')?.addEventListener('click', () => {
      const list = studentListColumns();
      if (list.length >= MAX_STUDENT_LIST_COLUMNS) return;
      list.push('New checker');
      persist();
      renderListColumnSettings();
      const input = root.querySelector('.list-column-item:last-child .list-column-name');
      input?.focus();
      input?.select();
    });
    el('resetStudentListColumnsBtn')?.addEventListener('click', () => {
      state.settings.studentListColumns = [...DEFAULT_STUDENT_LIST_COLUMNS];
      persist();
      renderListColumnSettings();
    });
  }


  function caseLabels() {
    if (!Array.isArray(state.settings.caseLabels)) state.settings.caseLabels = [];
    const usedColors = new Set(), usedIds = new Set();
    state.settings.caseLabels = state.settings.caseLabels.slice(0, MAX_CASE_LABELS).filter(entry => {
      if (!entry || typeof entry !== 'object') return false;
      const id = String(entry.id || '');
      const color = String(entry.color || '').toLowerCase();
      if (!/^label_[a-z0-9_-]{4,50}$/.test(id) || usedIds.has(id) ||
          !CASE_LABEL_COLORS.includes(color) || usedColors.has(color)) return false;
      usedIds.add(id); usedColors.add(color); return true;
    }).map(entry => ({ id:String(entry.id), color:String(entry.color).toLowerCase(),
      name:String(entry.name || '').trim().slice(0, 42) || 'Untitled group' }));
    return state.settings.caseLabels;
  }
  function labelForCase(item) {
    return caseLabels().find(label => label.id === item.labelId) || null;
  }
  function renderCaseLabelSettings() {
    const root = el('caseLabelSettings');
    if (!root) return;
    root.innerHTML = caseLabels().map(label => `
      <div class="case-label-setting" data-label-id="${escapeHtml(label.id)}">
        <span class="case-label-swatch" style="--case-label-color:${label.color}"></span>
        <input class="case-label-name" maxlength="42" value="${escapeHtml(label.name)}" aria-label="Group name for ${escapeHtml(label.color)}" />
        <span class="case-label-count">${workspaceCaseRows().filter(c => c.labelId === label.id).length} cases</span>
        <button type="button" class="btn subtle case-label-remove" data-remove-case-label="${escapeHtml(label.id)}">Remove</button>
      </div>`).join('') || '<div class="small-muted">No custom groups. Create a named color to organize cases.</div>';
    const picker = el('newCaseLabelColor');
    if (picker) picker.innerHTML = CASE_LABEL_COLORS.map(color =>
      `<option value="${color}" ${caseLabels().some(label => label.color === color) ? 'disabled' : ''}>${({
        '#2563eb':'Blue','#0f766e':'Teal','#e58a16':'Amber','#be3a46':'Red','#8b5cf6':'Purple',
        '#0f8ba7':'Cyan','#64748b':'Slate','#db4a91':'Pink'
      })[color]}</option>`).join('');
    if (el('addCaseLabelBtn')) el('addCaseLabelBtn').disabled = caseLabels().length >= MAX_CASE_LABELS;
    if (picker) picker.value = CASE_LABEL_COLORS.find(c => !caseLabels().some(label => label.color === c)) || '';
  }
  function bindCaseLabelSettings() {
    el('addCaseLabelBtn')?.addEventListener('click', () => {
      const name = el('newCaseLabelName').value.trim().slice(0,42);
      const color = el('newCaseLabelColor').value;
      if (!name || !CASE_LABEL_COLORS.includes(color) || caseLabels().some(l => l.color===color)) {
        toast('Group not created', 'Enter a name and select an unused color.', true); return;
      }
      caseLabels().push({id:uid('label'),name,color});
      el('newCaseLabelName').value = '';
      persist();renderCaseLabelSettings();renderCaseList();
    });
    el('caseLabelSettings')?.addEventListener('change', event => {
      const input = event.target.closest('.case-label-name');
      if (!input) return;
      const label = caseLabels().find(l => l.id === input.closest('[data-label-id]').dataset.labelId);
      if (!label) return;
      const name=input.value.trim().slice(0,42);
      if (!name) {input.value=label.name; toast('Group name required','Enter a group name.',true);return;}
      label.name=name;input.value=name;persist();renderCaseList();
    });
    el('caseLabelSettings')?.addEventListener('click', event => {
      const button=event.target.closest('[data-remove-case-label]');if(!button)return;
      const id=button.dataset.removeCaseLabel;
      const label=caseLabels().find(l=>l.id===id);if(!label)return;
      const count=workspaceCaseRows().filter(item=>item.labelId===id).length;
      if(count && !confirm('Remove group "'+label.name+'"? Its '+count+' case(s) will become Unlabeled; no student cases are deleted.'))return;
      state.settings.caseLabels=caseLabels().filter(l=>l.id!==id);
      workspaceCaseRows().forEach(item=>{if(item.labelId===id)setWorkspaceCaseGroup(item,'');});
      if(state.activeLabelId===id)state.activeLabelId='all';
      persist();renderCaseLabelSettings();renderCaseList();
    });
  }

  function normalizeExchangeUniversities(value) {
    if (!Array.isArray(value)) return [];
    const names = [];
    for (const entry of value) {
      const name = String(entry ?? '').trim().slice(0, 180);
      if (name && !names.some(saved => saved.toLocaleLowerCase() === name.toLocaleLowerCase())) names.push(name);
    }
    return names.slice(-200);
  }

  function rememberedAcademicYear() {
    const saved = Number(state.settings.lastExchangeAcademicYear);
    if (Number.isInteger(saved) && saved >= 2500 && saved <= 2700) return saved;
    const last = [...state.cases].reverse().find(item =>
      item.caseCategory === 'exchange' && Number.isInteger(Number(item.exchangeAcademicYear)) &&
      Number(item.exchangeAcademicYear) >= 2500 && Number(item.exchangeAcademicYear) <= 2700);
    if (last) return Number(last.exchangeAcademicYear);
    const prefix = newStudentPrefixes().find(value => /^[0-9]{3}$/.test(value));
    return 2500 + (prefix ? Number(prefix.slice(1, 3)) : 69);
  }

  function showPartnerUniversitySuggestions() {
    const list = el('partnerUniversitySuggestions');
    if (list) list.innerHTML = normalizeExchangeUniversities(state.settings.exchangeUniversities)
      .map(name => '<option value="' + escapeHtml(name) + '"></option>').join('');
  }

  function renderSavedUniversities() {
    const list = el('savedUniversitiesList');
    if (!list) return;
    const names = normalizeExchangeUniversities(state.settings.exchangeUniversities);
    list.innerHTML = names.length
      ? names.map((name, index) => '<div class="saved-university-row"><span>' + escapeHtml(name)
        + '</span><button type="button" class="btn subtle" data-remove-university="' + index
        + '" aria-label="Remove ' + escapeHtml(name) + '">Remove</button></div>').join('')
      : '<div class="list-column-empty">No schools or universities remembered yet.</div>';
    el('clearSavedUniversitiesBtn').disabled = names.length === 0;
  }

  function rememberSchoolDetails(item) {
    if (!['exchange', 'transfer'].includes(item.caseCategory)) return;
    const school = item.caseCategory === 'transfer' ? item.transferSchool : item.exchangeUniversity;
    const name = String(school || '').trim().slice(0, 180);
    if (name) {
      const names = normalizeExchangeUniversities(state.settings.exchangeUniversities);
      if (!names.some(saved => saved.toLocaleLowerCase() === name.toLocaleLowerCase())) names.push(name);
      state.settings.exchangeUniversities = names.slice(-200);
    }
    const year = Number(item.exchangeAcademicYear);
    if (item.caseCategory === 'exchange' && Number.isInteger(year) && year >= 2500 && year <= 2700) state.settings.lastExchangeAcademicYear = year;
    showPartnerUniversitySuggestions();
    renderSavedUniversities();
  }

  function countryOptions() {
    const records = new Map();
    for (const item of state.nationalities) {
      // Partner country is a COUNTRY, not a student's nationality. Prefer
      // the full official Thai country name supplied by the public reference
      // dataset, falling back to the country name where no full form exists.
      const shortName=String(item.countryThai||item.thai||'').trim();
      const fullName=String(item.countryOfficialThai||shortName).trim();
      if(!fullName)continue;
      const english=String(item.countryEnglish||item.english||'').trim();
      // The visible/selected datalist value must be the FULL country name.
      // Keep English and short Thai names only as search hints, not as
      // competing short-form choices.
      const hint=[english,shortName!==fullName?shortName:''].filter(Boolean).join(' · ');
      records.set(fullName,hint);
    }
    return [...records.entries()].map(([fullName,hint]) =>
      '<option value="' + escapeHtml(fullName) + '" label="' + escapeHtml(hint) + '"></option>').join('');
  }

  function inferredAcademicYearFields(studentId, programType, caseCategory) {
    const id = String(studentId || '').trim();
    const intakePrefix = newStudentPrefixes().find(prefix => /^[0-9]{3}$/.test(prefix));
    const cohort = intakePrefix ? Number(intakePrefix.slice(1, 3)) : null;
    const valid = /^[0-9]{3}/.test(id);
    return {
      studyYear: valid && cohort !== null ? ((cohort - Number(id.slice(1, 3)) + 100) % 100) + 1 : '',
      graduationYear: valid && (programType !== 'graduate' || caseCategory === 'transfer') ? 2504 + Number(id.slice(1, 3)) : '',
    };
  }

  function lockedField(label, field, value, type = 'text', isDrawer = false, extra = '', initiallyEnabled = false) {
    const key = (isDrawer ? 'edit_' : 'new_') + field;
    const valueAttribute = value === null || value === undefined ? '' : String(value);
    return '<div class="' + (isDrawer ? 'drawer-field' : 'form-field') + ' lockable-field" data-lock-field="' + field + '">'
      + '<div class="locked-field-heading"><label for="' + key + '">' + escapeHtml(label) + '</label>'
      + '<label class="unlock-field-check"><input type="checkbox" data-unlock-target="' + key + '" '
      + (initiallyEnabled ? 'checked' : '') + '/><span>Enable edit</span></label></div>'
      + '<input id="' + key + '" class="locked-input" ' + (isDrawer ? 'data-edit-field="' : 'name="') + field
      + '" type="' + type + '" value="' + escapeHtml(valueAttribute) + '" '
      + (initiallyEnabled ? '' : 'readonly ') + extra + '/></div>';
  }

  function bindLockedFields(root) {
    root.querySelectorAll('[data-unlock-target]').forEach(toggle => {
      const input = root.querySelector('#' + toggle.dataset.unlockTarget);
      if (!input) return;
      input.readOnly = !toggle.checked;
      toggle.addEventListener('change', () => {
        input.readOnly = !toggle.checked;
        if (toggle.checked) input.focus();
        if (!toggle.checked) updateAutomaticStudyFields(root);
      });
    });
  }

  function updateAutomaticStudyFields(root) {
    const studentId = root.querySelector('[name="studentId"],[data-edit-field="studentId"]')?.value || '';
    const programType = root.querySelector('[name="programType"],[data-edit-field="programType"]')?.value || '';
    const category = root.querySelector('[name="caseCategory"],[data-edit-field="caseCategory"]')?.value;
    const auto = inferredAcademicYearFields(studentId, programType, category);
    for (const [field, value] of [['studyYearOverride', auto.studyYear], ['graduationYearOverride', auto.graduationYear]]) {
      const input = root.querySelector('[name="' + field + '"],[data-edit-field="' + field + '"]');
      if (input && input.readOnly) input.value = value;
    }
  }

  function cleanNewStudentPrefixes(value) {
    const items = String(value || '')
      .split(/[\s,;]+/)
      .map((item) => item.trim())
      .filter(Boolean)
      .filter((item) => /^\d+$/.test(item));
    return [...new Set(items)].join(', ');
  }

  function newStudentPrefixes() {
    const cleaned = cleanNewStudentPrefixes(state.settings.newStudentPrefixes);
    return cleaned ? cleaned.split(',').map((item) => item.trim()) : [];
  }

  function inferCurrentStudentFromId(studentId) {
    const id = String(studentId || '').trim();
    if (!id) return false;
    return !newStudentPrefixes().some((prefix) => id.startsWith(prefix));
  }

  function normalizedProgramSearch(value) {
    return String(value || '')
      .toLowerCase()
      .replace(/\[[^\]]*\]\s*$/g, '')
      .replace(/\((?:international|bilingual|thai|english) program\)/g, '')
      .replace(/\b(?:program|programme)\b/g, '')
      .replace(/[^a-z0-9ก-๙]+/g, ' ')
      .trim()
      .replace(/\s+/g, ' ');
  }

  function programByKey(key) {
    const exact = state.programs.find((p) => p.key === key);
    if (exact) return exact;

    const raw = String(key || '').trim();
    if (!raw) return undefined;
    const suffixMatch = raw.match(/\[([^\]]+)\]\s*$/);
    const suffix = suffixMatch ? suffixMatch[1].trim() : '';
    const majorPart = raw.replace(/\s*\[[^\]]+\]\s*$/, '');
    const wantedMajor = normalizedProgramSearch(majorPart);
    const wantedFaculty = normalizedProgramSearch(suffix);

    const candidates = state.programs.filter((p) => normalizedProgramSearch(p.programEnglish) === wantedMajor);
    if (candidates.length === 1) return candidates[0];

    if (wantedFaculty) {
      const matched = candidates.find((p) =>
        normalizedProgramSearch(p.facultyCode) === wantedFaculty ||
        normalizedProgramSearch(p.facultyEnglish) === wantedFaculty ||
        normalizedProgramSearch(p.facultyThai) === wantedFaculty
      );
      if (matched) return matched;
    }

    return candidates[0] || state.programs.find((p) =>
      normalizedProgramSearch(p.programThai) === wantedMajor
    );
  }

  function normalizeCase(caseItem) {
    const item = { ...caseItem };
    if (typeof item.currentStudent !== 'boolean') {
      item.currentStudent = inferCurrentStudentFromId(item.studentId);
    }
    if (!Object.hasOwn(CASE_TYPES, item.caseCategory)) item.caseCategory = 'normal';
    item.attachment43 = item.currentStudent && item.caseCategory !== 'transfer' ? 'transcript' : 'application';
    if (item.caseCategory === 'transfer') {
      item.transferSchool = String(item.transferSchool || '').trim();
      item.transferProvince = String(item.transferProvince || '').trim().replace(/^(?:จังหวัด|จ\.)\s*/, '').trim();
    }
    // Configurable current intake: 169/769/869/969 -> 69; next year 170/770/870/970 -> 70.
    const intakePrefix = newStudentPrefixes().find((prefix) => /^[0-9]{3}$/.test(prefix));
    item.academicCohortYear = intakePrefix ? Number(intakePrefix.slice(1, 3)) : null;
    const program = programByKey(item.programKey);
    if (program) {
      item.programKey = program.key;
      item.programType = program.programType || item.programType;
      item.facultyEnglish = program.facultyEnglish || item.facultyEnglish || '';
      item.facultyThai = program.facultyThai || item.facultyThai || '';
      item.programEnglish = program.programEnglish || item.programEnglish || '';
      item.programThai = program.programThai || item.programThai || '';
      const referenceCredits = program.credits?.['2026'];
      const creditsBlank = item.totalCredits === undefined || item.totalCredits === null || String(item.totalCredits).trim() === '';
      if (creditsBlank && referenceCredits !== null && referenceCredits !== undefined && referenceCredits !== '-') item.totalCredits = referenceCredits;
    }
    if (!PROGRAM_TYPE_OPTIONS.some(([value]) => value === item.programType)) item.programType = 'international';
    if (!['six_months', 'one_year', 'manual'].includes(item.requestRuleOverride)) item.requestRuleOverride = 'six_months';
    item.studyHours = item.registeredCredits ? Number(item.registeredCredits) * 14 : '';
    item.requestUntil = calculateRequestUntil(item);
    return item;
  }

  function validationFor(caseItem) {
    if (['cancel','graduated','criminal'].includes(caseItem.caseCategory)) return letterCaseValidation(caseItem);
    const item = normalizeCase(caseItem);
    const missing = [];
    const requiredFields = [
      ['documentNo', 'document number'],
      ['fullName', 'student name'],
      ['studentId', 'student ID'],
      ['title', 'title'],
      ['nationalityThai', 'Thai nationality'],
      ['passportNo', 'passport number'],
      ['passportExpiry', 'passport expiry'],
      ['currentStayUntil', 'current stay date'],
      ['programKey', 'major'],
      ['totalCredits', 'total credits'],
      ['registeredCredits', 'registered credits'],
    ];
    requiredFields.forEach(([field, label]) => {
      if (item[field] === undefined || item[field] === null || String(item[field]).trim() === '') missing.push(label);
    });
    if (!item.facultyThai) missing.push('faculty');
    if (!item.programThai) missing.push('Thai major name');
    if (inferRule(item) === 'manual' && !item.manualRequestUntil) missing.push('manual request-until date');
    if (item.caseCategory === 'exchange') {
      for (const [field, label] of [
        ['exchangeUniversity','partner university'],
        ['exchangeCountryThai','partner country in Thai'],
        ['exchangeTerm','exchange semester'],
        ['exchangeAcademicYear','exchange academic year'],
        ['exchangeDurationSemesters','exchange duration'],
      ]) if (!String(item[field] ?? '').trim()) missing.push(label);
    }
    if (item.caseCategory === 'transfer') {
      if (!item.transferSchool) missing.push('previous school');
      if (!item.transferProvince) missing.push('province of previous school');
      if (!/^[0-9]{3}/.test(String(item.studentId || '')) && !item.graduationYearOverride) {
        missing.push('student ID with intake year or graduation year override');
      }
    }
    if (item.caseCategory === 'non_o') {
      if (!String(item.nonOVisaPurpose || '').trim()) missing.push('current Non-O visa purpose');
      if (!String(item.programDurationYears || '').trim()) missing.push('program duration');
      if (item.programType === 'graduate' && !String(item.graduationYearOverride || '').trim()) {
        missing.push('graduate expected graduation year (B.E.) override');
      }
    }
    return { missing, valid: missing.length === 0 };
  }

  function deriveStatus(caseItem) {
    if (caseItem.completedAt) return 'completed';
    if (caseItem.generatedAt) return 'generated';
    return validationFor(caseItem).missing.length ? 'missing_info' : 'ready';
  }

  function programTypeLabel(type) {
    return ({
      international: 'International',
      chinese_international: 'Chinese International',
      thai: 'Thai',
      graduate: 'Graduate School',
    })[type] || 'Program';
  }

  function facultyKeyFor(program) {
    if (!program) return '';
    return `${program.facultyEnglish || ''}|||${program.facultyThai || ''}`;
  }

  function facultyLabelForType(type, program) {
    if (!program) return '';
    if (type === 'international' || type === 'chinese_international') return program.facultyEnglish || program.facultyThai || '';
    return program.facultyThai || program.facultyEnglish || '';
  }

  function majorLabelForType(type, program) {
    if (!program) return '';
    if (type === 'thai') return program.programThai || program.programEnglish || '';
    return program.programEnglish || program.programThai || '';
  }

  function programsForType(type) {
    return state.programs.filter((program) => program.programType === type);
  }

  function facultyOptionsForType(type) {
    const seen = new Map();
    programsForType(type).forEach((program) => {
      const key = facultyKeyFor(program);
      if (key && !seen.has(key)) seen.set(key, facultyLabelForType(type, program));
    });
    return [...seen.entries()].sort((a, b) => a[1].localeCompare(b[1], type === 'thai' || type === 'graduate' ? 'th' : 'en'));
  }

  function programsForFaculty(type, facultyKey) {
    return programsForType(type)
      .filter((program) => facultyKeyFor(program) === facultyKey)
      .sort((a, b) => majorLabelForType(type, a).localeCompare(majorLabelForType(type, b), type === 'thai' ? 'th' : 'en'));
  }

  function displayProgramName(item, program) {
    if (program) return majorLabelForType(item.programType, program);
    return item.programEnglish || item.programThai || item.programKey || 'Program not selected';
  }

  function buildSeedCases() {
    // Demo-only data. No real passport/student records from the uploaded ZIP are embedded here.
    return [
      {
        id: uid(), documentNo: '3371', title: 'MISS', fullName: 'Demo Student A', nationalityThai: 'เมียนมา', studentId: '1691000001',
        passportNo: 'DEMO0001', passportExpiry: '2028-05-24', currentStayUntil: '2026-08-28',
        programKey: 'Creative Communication Design [BUI]', programType: 'international', registeredCredits: 51,
        requestRuleOverride: 'six_months', attachment43: 'transcript',
      },
      {
        id: uid(), documentNo: '3372', title: 'MR', fullName: 'Demo Student B', nationalityThai: 'จีน', studentId: '1691000002',
        passportNo: 'DEMO0002', passportExpiry: '2029-01-12', currentStayUntil: '2026-09-04',
        programKey: 'Business Administration [BUI]', programType: 'international', registeredCredits: 18,
        requestRuleOverride: 'one_year',
      },
      {
        id: uid(), documentNo: '3373', title: 'MISS', fullName: 'Demo Student C', nationalityThai: 'เวียดนาม', studentId: '1691000003',
        passportNo: 'DEMO0003', passportExpiry: '2030-02-03', currentStayUntil: '2026-09-12',
        programKey: 'Marketing [BUI]', programType: 'international', registeredCredits: 129,
        requestRuleOverride: 'six_months',
      },
      {
        id: uid(), documentNo: '3374', title: 'MR', fullName: 'Demo Graduate Student', nationalityThai: 'เมียนมา', studentId: '7690300004',
        passportNo: 'DEMO0004', passportExpiry: '2028-05-06', currentStayUntil: '2026-08-11',
        programKey: 'Master of Business Administration Program (English Program) [คณะบริหารธุรกิจ]', programType: 'graduate',
        totalCredits: 42, registeredCredits: 12, requestRuleOverride: 'six_months',
      },
    ].map(normalizeCase);
  }

  async function loadLocalState() {
    try {
      const stored = await VisaDB.getState('workspace_v02');
      if (stored && typeof stored === 'object') {
        state.cases = migrateCaseOrder(stored.cases);
        state.drafts = normalizeDrafts(stored.drafts);
        state.batches = Array.isArray(stored.batches) ? stored.batches : [];
        state.letterCases = normalizeLetterCases(stored.letterCases);
        state.settings = { ...state.settings, ...(stored.settings || {}) };
      } else {
        // Same-origin migration for development builds. GitHub Pages uses a new
        // origin, so portable users should use Backup data -> Restore instead.
        const legacyCases = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
        const legacyBatches = JSON.parse(localStorage.getItem(BATCH_KEY) || '[]');
        const legacySettings = JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null');
        state.cases = migrateCaseOrder(legacyCases);
        state.drafts = [];
        state.letterCases = [];
        state.batches = Array.isArray(legacyBatches) ? legacyBatches : [];
        if (legacySettings) state.settings = { ...state.settings, ...legacySettings };
        if (state.cases.length || state.batches.length || legacySettings) persist();
      }
      delete state.settings.nextDocumentNumber;
      state.settings.signatory = normalizeSignatoryKey(state.settings.signatory);
      state.settings.newStudentPrefixes = cleanNewStudentPrefixes(state.settings.newStudentPrefixes) || '169, 769, 869, 969';
      studentListColumns();
      caseLabels();
      state.settings.exchangeUniversities = normalizeExchangeUniversities(state.settings.exchangeUniversities);
    } catch (err) {
      console.warn('Could not load browser state', err);
      state.cases = [];
      state.drafts = [];
      state.batches = [];
      state.letterCases = [];
    }
  }

  function workspaceSaveStatus(message,needsRetry=false){
    let node=document.getElementById('workspacePersistentSaveStatus');
    if(!node){node=document.createElement('div');node.id='workspacePersistentSaveStatus';
      node.setAttribute('role','status');node.style.cssText='position:fixed;z-index:99999;bottom:12px;left:12px;background:#fff7ed;color:#9a3412;border:1px solid #fdba74;border-radius:9px;padding:10px 12px;font-size:12px';
      document.body.appendChild(node);}
    node.textContent=message;
    if(needsRetry){const retry=document.createElement('button');retry.type='button';
      retry.textContent='Retry local save';retry.style.marginLeft='8px';
      retry.addEventListener('click',()=>void persist());node.appendChild(retry);}
    else if(node.dataset.failed!=='true')node.remove();
    node.dataset.failed=String(needsRetry);
  }
  function persist() {
    return VisaDB.setState('workspace_v02', {
      cases: state.cases,
      drafts: state.drafts,
      batches: state.batches,
      letterCases: state.letterCases,
      settings: state.settings,
      savedAt: new Date().toISOString(),
    }).then(()=>{
      document.getElementById('workspacePersistentSaveStatus')?.remove();
      return true;
    }).catch(err=>{
      console.error('Local storage save failed',err);
      workspaceSaveStatus('Local save failed ('+(err?.name||'storage error')+'). Keep this tab open; retry or export a backup.',true);
      return false;
    });
  }

  // Offline-only fallback for the eight country/nationality distinctions in
  // published Hub V3. Online Hub data always overrides this small snapshot.
  const OFFLINE_THAI_NATIONALITIES=Object.freeze({
    'DR Congo':'คองโก',
    Germany:'เยอรมนี',
    'Hong Kong':'จีน',
    Macao:'จีน',
    Netherlands:'เนเธอร์แลนด์',
    'Republic of the Congo':'คองโก',
    'United Kingdom':'อังกฤษ',
    'United States':'อเมริกา',
    Taiwan:'จีน'
  });
  async function loadReferenceData() {
    const programFiles = [
      'data/programs-1.json',
      'data/programs-2.json',
      'data/programs-3.json',
      'data/programs-4.json',
      'data/programs-5.json',
    ];
    const nationalityFiles = [
      'data/nationalities-1.json',
      'data/nationalities-2.json',
      'data/nationalities-3.json',
      'data/nationalities-4.json',
    ];
    const loadChunks = async (files, label) => {
      const responses = await Promise.all(files.map((path) => fetch(path, { cache: 'no-store' })));
      const failed = responses.findIndex((response) => !response.ok);
      if (failed !== -1) throw new Error(`Could not load ${label} reference data (${files[failed]})`);
      const chunks = await Promise.all(responses.map((response) => response.json()));
      return chunks.flat();
    };
    [state.programs, state.nationalities] = await Promise.all([
      loadChunks(programFiles, 'program'),
      loadChunks(nationalityFiles, 'nationality'),
    ]);
    if (state.programs.length !== 86) throw new Error(`Program reference data incomplete: ${state.programs.length}/86 records loaded`);
    if (state.nationalities.length !== 250) throw new Error(`Nationality reference data incomplete: ${state.nationalities.length}/250 records loaded`);
    state.nationalities=state.nationalities.map(item=>({
      ...item,
      countryThai:item.thai,
      countryEnglish:item.english,
      // Bundled countryOfficialThai comes from approved public Hub aliases.
      // It allows full-name suggestions even when the Hub is unreachable.
      countryOfficialThai:item.countryOfficialThai||item.thai,
      thai:OFFLINE_THAI_NATIONALITIES[item.english]||item.thai,
      nationalityThai:OFFLINE_THAI_NATIONALITIES[item.english]||item.thai
    }));
  }

  let hubRefreshInProgress = false;
  function hubStatus(message, isError = false) {
    const node = el('hubReferenceStatus');
    if (node) {
      node.textContent = message;
      node.title = message;
      node.style.color = isError ? '#b45309' : '';
    }
  }
  async function syncHubReferences(force = false) {
    if (hubRefreshInProgress || !window.BUICReferenceHub) return;
    hubRefreshInProgress = true;
    const button = el('refreshHubReferencesBtn');
    if (button) button.disabled = true;
    try {
      const result = await window.BUICReferenceHub.update(state.programs, state.nationalities, force);
      if (result.status === 'updated') {
        state.programs = result.programs;
        state.nationalities = result.nationalities;
        ensureNationalityDatalist();
        el('partnerCountrySuggestions').innerHTML = countryOptions();
        renderProgramTable();
        refreshGraduatedReferences();
        refreshCriminalReferences();
        // Student cases, imported Word templates, history and local settings are untouched.
        hubStatus('Hub v' + result.version + ' · updated ' + (result.counts?.programs ?? result.programs.length) + ' programs, ' + (result.counts?.nationalities ?? result.nationalities.length) + ' nationalities');
      } else if (result.status === 'unchanged') {
        hubStatus('Hub v' + result.version + ' · up to date');
      } else {
        hubStatus('Hub: no published dataset · bundled references active');
      }
    } catch (error) {
      console.warn('Central Hub reference refresh failed; retaining current local references', error);
      hubStatus('Hub refresh failed · ' + String(error?.message || 'Unknown error').slice(0,160), true);
    } finally {
      hubRefreshInProgress = false;
      if (button) button.disabled = false;
    }
  }

  // Suggestions use approved short Thai labels; manual Thai values are also valid.
  // Keep legacy demonyms searchable without forcing them as the saved label.
  const EXTRA_NATIONALITY_TERMS={
    Myanmar:['Burmese','Burma','พม่า'],
    Thailand:['Thai','ประเทศไทย'],
    China:['Chinese','ประเทศจีน'],
    Japan:['Japanese','ประเทศญี่ปุ่น'],
    India:['Indian','ประเทศอินเดีย'],
    Philippines:['Filipino','Filipina','Philippine'],
    'United Kingdom':['British','Briton','UK','สหราชอาณาจักร','บริติช'],
    Netherlands:['Dutch','ดัตช์'],Taiwan:['Taiwanese','ไต้หวัน'],
    'Hong Kong':['ฮ่องกง'],Macao:['มาเก๊า'],
    'United States':['American','USA','สหรัฐอเมริกา','อเมริกัน'],
    Vietnam:['Vietnamese'],Cambodia:['Cambodian','Khmer'],
    Laos:['Lao','Laotian'],Malaysia:['Malaysian'],
    Indonesia:['Indonesian'],Singapore:['Singaporean'],
    Australia:['Australian'],Canada:['Canadian'],
    France:['French'],Germany:['German','เยอรมัน'],Russia:['Russian']
  };
  function nationalitySearchKey(value) {
    return String(value??'').normalize('NFKC').toLocaleLowerCase()
      .replace(/[^a-z0-9ก-๙]+/g,' ').trim().replace(/\s+/g,' ');
  }
  function nationalityMatches(item,search) {
    const tokens=nationalitySearchKey(search).split(' ').filter(Boolean);
    const terms=[
      item.thai,item.english,item.countryThai,item.countryEnglish,
      item.nationalityThai,item.nationalityEnglish,
      ...(Array.isArray(item.aliases)?item.aliases:[]),
      ...(EXTRA_NATIONALITY_TERMS[item.english]||[])
    ].map(nationalitySearchKey).filter(Boolean);
    return tokens.every(token=>terms.some(term=>term.includes(token)));
  }
  function nationalityField(value='',isDrawer=false) {
    const id=isDrawer?'drawerNationality':'newNationality';
    const field=isDrawer?'data-edit-field="nationalityThai"':'name="nationalityThai"';
    return `<div class="${isDrawer?'drawer-field':'form-field'} nationality-field">
      <label for="${id}">Nationality Thai</label>
      <div class="nationality-combobox">
        <input id="${id}" ${field} data-nationality-input type="text" required
          value="${escapeHtml(value)}" autocomplete="off" spellcheck="false"
          placeholder="Search country or nationality · ไทย / English"
          role="combobox" aria-autocomplete="list" aria-expanded="false"
          aria-controls="${id}Options" aria-haspopup="listbox" />
        <div class="nationality-results hidden" id="${id}Options" role="listbox"
          aria-label="Select Thai nationality"></div>
      </div>
      <small class="nationality-help">Type a nationality in Thai, or choose a suggestion. Suggestions are optional.</small>
    </div>`;
  }
  function bindNationalityPicker(root) {
    const input=root.querySelector('[data-nationality-input]');
    if (!input) return;
    const popup=root.querySelector('#'+input.getAttribute('aria-controls'));
    // An existing saved value is preserved until edited, without changing
    // historical student records or guessing a translation.
    input.dataset.confirmedThai=input.value;
    input.dataset.originalThai=input.hasAttribute('data-edit-field')?input.value:'';
    let matches=[],active=0;
    const hide=()=>{
      popup.classList.add('hidden');input.setAttribute('aria-expanded','false');
      input.removeAttribute('aria-activedescendant');
    };
    const select=index=>{
      const item=matches[index];if(!item)return;
      input.value=item.thai;input.dataset.confirmedThai=item.thai;
      input.setCustomValidity('');hide();input.focus();
      input.dispatchEvent(new Event('change',{bubbles:true}));
    };
    const open=()=>{
      // Several countries can share one nationality. Display each Thai
      // nationality only once instead of repeating identical selectable labels.
      const unique=new Map();
      state.nationalities.filter(item=>nationalityMatches(item,input.value))
        .forEach(item=>{if(!unique.has(item.thai))unique.set(item.thai,item);});
      matches=[...unique.values()].slice(0,12);
      active=0;
      popup.innerHTML=matches.length?matches.map((item,i)=>
        `<button type="button" class="nationality-option${i===0?' active':''}"
          role="option" aria-selected="${i===0}" id="${popup.id}Row${i}"
          data-nationality-index="${i}">${escapeHtml(item.thai)}</button>`).join('')
        :'<div class="nationality-empty">No matching nationality. Try another country or nationality name.</div>';
      popup.classList.remove('hidden');input.setAttribute('aria-expanded','true');
      if(matches.length)input.setAttribute('aria-activedescendant',popup.id+'Row0');
      else input.removeAttribute('aria-activedescendant');
    };
    input.addEventListener('focus',open);
    input.addEventListener('input',()=>{
      input.dataset.confirmedThai='';input.setCustomValidity('');open();
    });
    input.addEventListener('keydown',event=>{
      if(event.key==='Escape'&&input.getAttribute('aria-expanded')==='true'){
        event.preventDefault();hide();return;
      }
      if(event.key==='ArrowDown'||event.key==='ArrowUp'){
        event.preventDefault();
        if(input.getAttribute('aria-expanded')!=='true')open();
        else if(matches.length){
          active=(active+(event.key==='ArrowDown'?1:-1)+matches.length)%matches.length;
          popup.querySelectorAll('[data-nationality-index]').forEach((button,i)=>{
            const selected=i===active;button.classList.toggle('active',selected);
            button.setAttribute('aria-selected',String(selected));
            if(selected)button.scrollIntoView({block:'nearest'});
          });
          input.setAttribute('aria-activedescendant',popup.id+'Row'+active);
        }
      }else if(event.key==='Enter'&&input.getAttribute('aria-expanded')==='true'){
        event.preventDefault();select(active);
      }
    });
    popup.addEventListener('pointerdown',event=>{
      if(event.target.closest('[data-nationality-index]'))event.preventDefault();
    });
    popup.addEventListener('click',event=>{
      const choice=event.target.closest('[data-nationality-index]');
      if(choice)select(Number(choice.dataset.nationalityIndex));
    });
    input.addEventListener('blur',hide);
  }
  function nationalitySelectionValid(root) {
    const input=root.querySelector('[data-nationality-input]');
    if(!input)return true;
    // Autocomplete is an optional convenience. A manually typed Thai nationality
    // is valid even if it is absent from the Hub and was never selected.
    // Keep the field in Thai; no text is ever sent to the public Hub.
    const value=String(input.value||'').trim();
    if(value && /[ก-๙]/.test(value) && !/[A-Za-z]/.test(value)){
      input.setCustomValidity('');return true;
    }
    input.setCustomValidity('Enter the nationality in Thai. You may type it manually without choosing a suggestion.');
    input.reportValidity();input.focus();return false;
  }
  function ensureNationalityDatalist() {
    // Compatibility with existing Hub refresh calls. Active pickers search
    // state.nationalities directly; a datalist must never expose English options.
    const list=el('nationalitySuggestions');
    if(list)list.innerHTML='';
  }

  function filteredCases() {
    const q = state.search.trim().toLowerCase();
    return workspaceCaseRows().filter((item) => {
      if (item.caseCategory !== state.activeCategory) return false;
      if (state.activeLabelId !== 'all' && (labelForCase(item)?.id || 'unlabeled') !== state.activeLabelId) return false;
      if (!q) return true;
      return [item.fullName, item.studentId, item.documentNo, item.passportNo, item.programKey]
        .some((v) => String(v || '').toLowerCase().includes(q));
    });
  }

  function renderStats() {
    const counts = { total: state.cases.length, ready: 0, generated: 0, attention: 0 };
    state.cases.forEach((item) => {
      const status = deriveStatus(item);
      if (status === 'ready') counts.ready++;
      if (status === 'generated' || status === 'completed') counts.generated++;
      if (status === 'missing_info') counts.attention++;
    });
    el('statsGrid').innerHTML = [
      ['Active cases', counts.total, 'Current local workspace', 'stat-blue'],
      ['Ready to prepare', counts.ready, 'Validated and complete', 'stat-green'],
      ['Generated', counts.generated, 'Letters already prepared', 'stat-amber'],
      ['Needs attention', counts.attention, 'Missing required information', 'stat-red'],
    ].map(([label, value, foot, klass]) => `
      <article class="stat-card ${klass}">
        <div class="stat-label">${label}</div><div class="stat-value">${value}</div><div class="stat-foot">${foot}</div>
      </article>`).join('');
  }

  function renderTabs() {
    const counts = {};
    Object.keys(STATUS_META).forEach((k) => counts[k] = 0);
    counts.all = state.cases.length;
    state.cases.forEach((item) => { const s = deriveStatus(item); counts[s] = (counts[s] || 0) + 1; });
    const order = ['all', 'ready', 'missing_info', 'generated', 'completed'];
    el('statusTabs').innerHTML = order.map((key) => `
      <button class="tab-btn ${state.activeStatus === key ? 'active' : ''}" data-status="${key}">
        ${STATUS_META[key].label}<span class="tab-count">${counts[key] || 0}</span>
      </button>`).join('');
    el('statusTabs').querySelectorAll('[data-status]').forEach((btn) => btn.addEventListener('click', () => {
      state.activeStatus = btn.dataset.status;
      renderWorkspace();
    }));
  }

  function statusChip(status) {
    const meta = STATUS_META[status] || STATUS_META.draft;
    return `<span class="status-chip ${meta.className || 'status-draft'}">${escapeHtml(meta.label)}</span>`;
  }

  function renderCaseGroupFilter() {
    const select=el('caseLabelFilter');if(!select)return;
    const labels=caseLabels();
    const options=[['all','All groups'],['unlabeled','Unlabeled'],
      ...labels.map(label=>[label.id,label.name+' ('+workspaceCaseRows().filter(c=>c.labelId===label.id&&c.caseCategory===state.activeCategory).length+')'])];
    if(!options.some(([value])=>value===state.activeLabelId))state.activeLabelId='all';
    select.innerHTML=options.map(([value,name])=>`<option value="${escapeHtml(value)}" ${state.activeLabelId===value?'selected':''}>${escapeHtml(name)}</option>`).join('');
    if(el('groupCasesToggle')) el('groupCasesToggle').checked=state.groupByLabel;
  }
  // Group numbers follow the order of the existing named color groups.
  // Stable group IDs, not display numbers, remain the value stored on cases.
  function caseGroupNumber(item) {
    const group=labelForCase(item);
    if (!group) return '—';
    return String(caseLabels().findIndex(label=>label.id===group.id)+1);
  }
  function caseGroupSelectLabel(item,selected) {
    const group=labelForCase(item);
    return (selected?'Deselect ':'Select ')+(item.fullName||'student')+
      '. '+(group?'Group '+caseGroupNumber(item)+': '+group.name:'Unlabeled')+'.';
  }
  function groupedCaseRows(items) {
    if(!state.groupByLabel)return items.map(renderCaseRow).join('');
    const buckets=new Map(caseLabels().map(label=>[label.id,[]]));
    buckets.set('unlabeled',[]);
    items.forEach(item=>(buckets.get(labelForCase(item)?.id||'unlabeled')||buckets.get('unlabeled')).push(item));
    return [...caseLabels().map(l=>[l.id,l.name,l.color]),['unlabeled','Unlabeled','#94a3b8']].map(([id,name,color])=>{
      const group=buckets.get(id)||[];if(!group.length)return'';
      return `<div class="case-group-heading" role="heading" aria-level="3" style="--case-label-color:${color}"><span class="case-group-heading-swatch"></span><strong>${escapeHtml(name)}</strong><span>${group.length} case${group.length===1?'':'s'}</span></div>${group.map(renderCaseRow).join('')}`;
    }).join('');
  }

  function renderCaseRow(item) {
    const selected = state.selected.has(item.id);
    const special=Boolean(LETTER_CASES[item.caseCategory]);
    const requestUntil = special ? (item.caseCategory==='cancel'?item.cancelDate:item.issueDate) : calculateRequestUntil(item);
    const capped = !special && isPassportCapped(item);
    const program = programByKey(item.programKey);
    const programName = special ? (item.caseCategory==='cancel'?(item.reason==='others'?item.otherReason:item.reason):[item.programThai,item.facultyThai].filter(Boolean).join(' · ')) : displayProgramName(item, program);
    const group = labelForCase(item);
    return `
      <div class="case-row ${selected ? 'selected' : ''} ${group ? 'has-case-label' : ''}" data-case-id="${escapeHtml(item.id)}" style="--case-label-color:${group?.color || '#e2e8f0'}">
        <button class="case-select-rail" type="button" data-case-select aria-pressed="${selected}" aria-label="${escapeHtml(caseGroupSelectLabel(item,selected))}" title="${escapeHtml((group?'Group '+caseGroupNumber(item)+' · '+group.name:'Unlabeled')+' · click to '+(selected?'deselect':'select')+' case')}">
          <span class="case-rail-number" aria-hidden="true">${caseGroupNumber(item)}</span>
        </button>
        <div class="case-click student-cell">
          <div class="student-name">${escapeHtml(item.fullName || 'Unnamed student')}${item.isTestCase ? ' <span class="tester-case-pill" title="Fictional demonstration case">TEST ONLY</span>' : ''}</div>
          <div class="student-meta"><span class="meta-strong">${escapeHtml(item.studentId || 'No ID')}</span><span>•</span><span>Doc ${escapeHtml(item.documentNo || '—')}</span></div>
        </div>
        <div class="case-click program-cell">
          <div class="program-name">${escapeHtml(programName)}</div>
          <div class="program-sub"><span class="type-chip">${special ? CASE_TYPES[item.caseCategory].label : programTypeLabel(item.programType)}</span><span>${special ? '' : escapeHtml(ruleLabel(item))}</span></div>
        </div>
        <div class="case-click visa-cell">
          <div class="visa-primary">${requestUntil ? formatDate(requestUntil) : '—'}</div>
          <div class="visa-secondary">${special ? 'Passport ' : 'Stay: '}${special ? escapeHtml(item.passportNo || '—') : formatDate(item.currentStayUntil)}${capped ? ' · Passport cap' : ''}</div>
          <div class="visa-secondary">Last printed / downloaded: ${escapeHtml(letterPrintStamp(item.generatedAt))}</div>
        </div>
        <div class="case-click row-chevron">›</div>
      </div>`;
  }

  function renderCaseList() {
    renderCaseGroupFilter();
    el('programRuleHeader').textContent=LETTER_CASES[state.activeCategory]?'Topic / details':'Program / rule';
    el('caseDatesHeader').textContent=LETTER_CASES[state.activeCategory]?'Letter / dates':'Visa request';
    const items = filteredCases();
    el('caseList').innerHTML = groupedCaseRows(items);
    el('emptyState').classList.toggle('hidden', items.length > 0);
    items.forEach((item) => {
      const row = el('caseList').querySelector(`[data-case-id="${CSS.escape(item.id)}"]`);
      row.querySelector('[data-case-select]').addEventListener('click', event => {
        event.stopPropagation();
        toggleSelection(item.id,!state.selected.has(item.id));
      });
      row.querySelectorAll('.case-click').forEach((cell) => cell.addEventListener('click', () => LETTER_CASES[item.caseCategory] ? openLetterCase(item.caseCategory,item.id) : openDrawer(item.id)));
    });
    const allVisible = items.length > 0 && items.every((i) => state.selected.has(i.id));
    const selectAll=el('selectAll');
    selectAll.setAttribute('aria-pressed',String(allVisible));
    selectAll.textContent=allVisible?'None':'All';
    selectAll.setAttribute('aria-label',allVisible?'Deselect all visible cases':'Select all visible cases');
    selectAll.title=selectAll.getAttribute('aria-label');
  }

  function renderWorkspace() {
    state.cases = sortCasesOldestFirst(state.cases.map(normalizeCase));
    renderCaseList();
    renderSelectionBar();
    persist();
  }

  function toggleSelection(id, checked) {
    if (checked) state.selected.add(id); else state.selected.delete(id);
    renderCaseList();
    renderSelectionBar();
  }

  function renderSelectionBar() {
    const count = state.selected.size;
    el('selectionBar').classList.toggle('hidden', count === 0);
    el('selectedCount').textContent = `${count} selected`;
  }

  function getActiveCase() {
    return state.cases.find((item) => item.id === state.activeCaseId);
  }

  function openDrawer(id) {
    state.activeCaseId = id;
    state.editing = false;
    renderDrawer();
    el('drawerBackdrop').classList.remove('hidden');
    el('detailDrawer').classList.add('open');
  }

  function closeDrawer() {
    el('drawerBackdrop').classList.add('hidden');
    el('detailDrawer').classList.remove('open');
    state.editing = false;
  }

  function fieldItem(label, value, strong = false) {
    return `<div class="field-item"><label>${label}</label><div class="field-value ${strong ? 'strong' : ''}">${escapeHtml(value || '—')}</div></div>`;
  }


  function arrangeCaseFields(root, isDrawer) {
    const attribute = isDrawer ? 'data-edit-field' : 'name';
    const fieldFor = name => root.querySelector('[' + attribute + '="' + name + '"]')?.closest('.drawer-field, .form-field');
    const move = (grid, specs) => {
      if (!grid) return;
      grid.classList.add('ordered-case-grid');
      for (const [name, width] of specs) {
        const field = fieldFor(name);
        if (!field) continue;
        field.classList.remove('full');
        field.classList.add('case-col-' + width);
        grid.appendChild(field);
      }
    };
    const personal = root.querySelector('.drawer-section:first-child .field-grid');
    const academic = root.querySelector('.drawer-section:nth-child(2) .field-grid');
    let personalGrid = personal;
    let academicGrid = academic;
    if (!isDrawer) {
      const form = root;
      const header = [...form.querySelectorAll('.entry-section-title')].find(x => x.textContent.includes('Student and passport'));
      const academicHeader = [...form.querySelectorAll('.entry-section-title')].find(x => x.textContent.includes('Academic information'));
      if (!header || !academicHeader) return;
      personalGrid = document.createElement('div');
      personalGrid.className = 'ordered-case-grid entry-order-grid';
      academicGrid = document.createElement('div');
      academicGrid.className = 'ordered-case-grid entry-order-grid';
      header.after(personalGrid);
      academicHeader.after(academicGrid);
    }
    if (personalGrid) personalGrid.classList.add('personal-case-grid');
    move(personalGrid, [
      ['documentNo', 3], ['nationalityThai', 3], ['passportNo', 3],
      ['passportExpiry', 3], ['currentStayUntil', 3],
      ['title', 2], ['fullName', 7], ['studentId', 6],
    ]);
    move(academicGrid, [
      ['programType', 12],
      ['facultyKey', 6], ['programKey', 6],
      ['totalCredits', 4], ['registeredCredits', 4], ['requestRuleOverride', 4],
      ['studyYearOverride', 6], ['graduationYearOverride', 6],
    ]);
    if (!isDrawer && academicGrid) {
      const manual = fieldFor('manualRequestUntil');
      if (manual) { manual.classList.add('case-col-12'); academicGrid.appendChild(manual); }
    }
    // Faculty has no data-edit-field because its key is a UI-only selector.
    if (isDrawer && academicGrid) {
      const faculty = root.querySelector('#drawerFacultySelect')?.closest('.drawer-field');
      if (faculty) {
        faculty.classList.add('case-col-6');
        const major = fieldFor('programKey');
        academicGrid.insertBefore(faculty, major || null);
      }
    }
    const idField = fieldFor('studentId');
    if (idField) {
      const input = idField.querySelector('[' + attribute + '="studentId"]');
      const checkbox = idField.querySelector('.current-student-check');
      const label = idField.querySelector('label:not(.current-student-check)');
      if (input && checkbox && label) {
        const line = document.createElement('div');
        line.className = 'case-inline-label';
        label.before(line);
        line.append(label, checkbox);
        // Remove the now-empty former input/checkbox row after relocation.
        const oldRow = input.parentElement;
        if (oldRow !== idField) {
          idField.append(input);
          if (oldRow.classList.contains('student-id-current-row')) oldRow.remove();
        }
      }
    }
  }

  function editableField(label, field, value, type = 'text', extra = '') {
    return `<div class="drawer-field"><label>${label}</label><input data-edit-field="${field}" type="${type}" value="${escapeHtml(value || '')}" ${extra}/></div>`;
  }

  function editableSelect(label, field, value, options, extra = '') {
    return `<div class="drawer-field"><label>${label}</label><select data-edit-field="${field}" ${extra}>${options.map(([v,l]) => `<option value="${escapeHtml(v)}" ${value === v ? 'selected' : ''}>${escapeHtml(l)}</option>`).join('')}</select></div>`;
  }

  function renderDrawer() {
    const source = getActiveCase();
    if (!source) return;
    const item = normalizeCase(source);
    const status = deriveStatus(item);
    const validation = validationFor(item);
    const program = programByKey(item.programKey);
    el('drawerName').textContent = item.fullName || 'Unnamed student';
    el('drawerId').textContent = `${item.studentId || 'No student ID'} · Document ${item.documentNo || 'not assigned'} · Last printed/downloaded: ${letterPrintStamp(item.generatedAt)}`;
    el('editStudentBtn').classList.toggle('hidden', state.editing);
    el('saveStudentBtn').classList.toggle('hidden', !state.editing);
    el('printIndividualBtn').classList.toggle('hidden', state.editing);
    el('detailDrawer').classList.toggle('editing', state.editing);

    if (state.editing) {
      const rule = inferRule(item);
      const typeOptions = PROGRAM_TYPE_OPTIONS;
      const currentFacultyKey = facultyKeyFor(program) || `${item.facultyEnglish || ''}|||${item.facultyThai || ''}`;
      const facultyOptions = facultyOptionsForType(item.programType);
      const majorOptions = programsForFaculty(item.programType, currentFacultyKey);
      el('drawerContent').innerHTML = `
        <div class="drawer-section"><div class="drawer-section-head"><h3>Personal information</h3></div>
          <div class="field-grid">
            ${editableField('Document no.', 'documentNo', item.documentNo)}
            ${editableSelect('Title', 'title', item.title, [['MISS','MISS'],['MR','MR'],['MS','MS'],['MRS','MRS']])}
            ${editableField('Full name', 'fullName', item.fullName)}
            <div class="drawer-field"><label>Student ID</label>
              <div class="student-id-current-row">
                <input data-edit-field="studentId" type="text" value="${escapeHtml(item.studentId || '')}" />
                <label class="current-student-check"><input data-edit-field="currentStudent" type="checkbox" ${item.currentStudent ? 'checked' : ''} /> <span>Current student</span></label>
              </div>
            </div>
            ${nationalityField(item.nationalityThai,true)}
            ${editableField('Passport no.', 'passportNo', item.passportNo)}
            ${editableField('Passport expiry', 'passportExpiry', item.passportExpiry, 'date')}
            ${editableField('Current stay until', 'currentStayUntil', item.currentStayUntil, 'date')}
          </div>
        </div>
        <div class="drawer-section"><div class="drawer-section-head"><h3>Academic information</h3></div>
          <div class="field-grid">
            ${editableSelect('Program type', 'programType', item.programType, typeOptions, 'data-academic-type="drawer"')}
            <div class="drawer-field"><label>Faculty</label><select id="drawerFacultySelect" data-academic-faculty="drawer">${facultyOptions.map(([v,l]) => `<option value="${escapeHtml(v)}" ${v === currentFacultyKey ? 'selected' : ''}>${escapeHtml(l)}</option>`).join('')}</select></div>
            <div class="drawer-field full"><label>Major</label><select data-edit-field="programKey" id="drawerProgramSelect" data-academic-program="drawer">${majorOptions.map((p) => `<option value="${escapeHtml(p.key)}" ${p.key === item.programKey ? 'selected' : ''}>${escapeHtml(majorLabelForType(item.programType, p))}</option>`).join('')}</select></div>
            ${editableField('Total credits', 'totalCredits', item.totalCredits, 'number')}
            ${editableField('Registered credits', 'registeredCredits', item.registeredCredits, 'number')}
            ${lockedField('Study year override (optional)', 'studyYearOverride', item.studyYearOverride || '', 'number', true, 'min="1" max="20" placeholder="Automatic from Student ID"', Boolean(item.studyYearOverride))}
            ${lockedField('Graduation year B.E. override (optional)', 'graduationYearOverride', item.graduationYearOverride || '', 'number', true, 'min="2500" max="2700" placeholder="Automatic from Student ID"', Boolean(item.graduationYearOverride))}
          </div>
        </div>
        <div class="drawer-section"><div class="drawer-section-head"><h3>Visa request</h3></div>
          <div class="field-grid">
            ${editableSelect('Request option', 'requestRuleOverride', rule, [['six_months','+6 months'],['one_year','+1 year'],['manual','Manual Date']], 'data-request-rule="drawer"')}
            <div class="drawer-field manual-request-field ${rule === 'manual' ? '' : 'hidden'}"><label>Manual request until</label><input data-edit-field="manualRequestUntil" type="date" value="${escapeHtml(item.manualRequestUntil || '')}" /></div>
            ${editableSelect('Case type · move to another section', 'caseCategory', item.caseCategory, Object.entries(CASE_TYPES).filter(([key])=>!LETTER_CASES[key]).map(([key, type]) => [key, type.label]), 'id="editCaseCategory"')}
            ${editableSelect('Case group', 'labelId', item.labelId || '', [['','Unlabeled'],...caseLabels().map((group,index)=>[group.id,(index+1)+' · '+group.name])])}
            <div class="case-move-hint">Change the case type and save to move this student. The new letter template will be used.</div>
          </div>
        </div>
        <div class="drawer-section case-special-section ${item.caseCategory === 'exchange' ? '' : 'hidden'}" data-case-specific="exchange">
          <div class="drawer-section-head"><h3>Exchange details</h3></div><div class="field-grid">
            ${editableField('Partner university (English)', 'exchangeUniversity', item.exchangeUniversity, 'text', 'list="partnerUniversitySuggestions" autocomplete="off"')}
            ${editableField('Partner country (Thai)', 'exchangeCountryThai', item.exchangeCountryThai, 'text', 'list="partnerCountrySuggestions" autocomplete="off"')}
            <div class="exchange-trio">
              ${editableSelect('Exchange semester', 'exchangeTerm', String(item.exchangeTerm || 2), [['1','1'],['2','2'],['3','3']])}
              ${editableField('Academic year (B.E.)', 'exchangeAcademicYear', item.exchangeAcademicYear || rememberedAcademicYear(), 'number', 'min="2500" max="2700"')}
              ${editableField('Duration (semesters)', 'exchangeDurationSemesters', item.exchangeDurationSemesters || 1, 'number', 'min="1" max="12"')}
            </div>
          </div>
        </div>
        <div class="drawer-section case-special-section ${item.caseCategory === 'transfer' ? '' : 'hidden'}" data-case-specific="transfer">
          <div class="drawer-section-head"><h3>Previous institution</h3></div><div class="field-grid">
            ${editableField('Previous school', 'transferSchool', item.transferSchool, 'text', 'list="partnerUniversitySuggestions" autocomplete="off" maxlength="180"')}
            ${editableField('Province (จังหวัด)', 'transferProvince', item.transferProvince, 'text', 'list="transferProvinceSuggestions" maxlength="100"')}
          </div>
        </div>
        <div class="drawer-section case-special-section ${item.caseCategory === 'non_o' ? '' : 'hidden'}" data-case-specific="non_o">
          <div class="drawer-section-head"><h3>Non-O transfer details</h3></div><div class="field-grid">
            ${lockedField('Current Non-O visa purpose (Thai)', 'nonOVisaPurpose', item.nonOVisaPurpose || 'ติดตามธุรกิจ', 'text', true, '', false)}
            ${lockedField('Program duration (years)', 'programDurationYears', item.programDurationYears || (item.programType === 'graduate' ? 2 : 4), 'number', true, 'min="1" max="10"', false)}
          </div>
        </div>
`;
      const ruleSelect = el('drawerContent').querySelector('[data-request-rule="drawer"]');
      ruleSelect?.addEventListener('change', () => {
        el('drawerContent').querySelector('.manual-request-field')?.classList.toggle('hidden', ruleSelect.value !== 'manual');
      });
      arrangeCaseFields(el('drawerContent'), true);
      bindNationalityPicker(el('drawerContent'));
      const caseSelector = el('drawerContent').querySelector('#editCaseCategory');
      const updateCaseFields = () => {
        el('drawerContent').querySelectorAll('[data-case-specific]').forEach(section => {
          const active = section.dataset.caseSpecific === caseSelector.value;
          section.classList.toggle('hidden', !active);
          section.querySelectorAll('[data-edit-field]').forEach(input => { input.disabled = !active; });
        });
      };
      caseSelector.addEventListener('change', () => {
        updateCaseFields();
        updateAutomaticStudyFields(el('drawerContent'));
      });
      updateCaseFields();
      bindLockedFields(el('drawerContent'));
      updateAutomaticStudyFields(el('drawerContent'));
      const editRoot = el('drawerContent');
      editRoot.querySelector('[data-edit-field="studentId"]')?.addEventListener('input', () => updateAutomaticStudyFields(editRoot));
      editRoot.querySelector('[data-edit-field="programType"]')?.addEventListener('change', () => updateAutomaticStudyFields(editRoot));
      bindAcademicSelectors({
        root: el('drawerContent'),
        typeSelector: '[data-academic-type="drawer"]',
        facultySelector: '#drawerFacultySelect',
        programSelector: '#drawerProgramSelect',
        totalCreditsSelector: '[data-edit-field="totalCredits"]',
        studentIdSelector: '[data-edit-field="studentId"]',
        currentStudentSelector: '[data-edit-field="currentStudent"]',
      });
    } else {
      const facultyDisplay = program ? facultyLabelForType(item.programType, program) : (item.facultyThai || item.facultyEnglish);
      const studentType = item.currentStudent ? 'Current student' : 'New student';
      const attachment = item.caseCategory === 'transfer' ? 'สำเนาหลักฐานการศึกษาที่ใช้สมัครเรียน'
        : item.attachment43 === 'transcript' ? 'Transcript' : 'Admission education document';
      el('drawerContent').innerHTML = `
        <div class="drawer-section"><div class="drawer-section-head"><h3>Personal information</h3></div>
          <div class="field-grid">
            ${fieldItem('Title', item.title)}${fieldItem('Nationality', item.nationalityThai)}${fieldItem('Passport', item.passportNo, true)}${fieldItem('Passport expiry', formatDate(item.passportExpiry))}
            ${fieldItem('Student type', studentType + ' · 4.3 ' + attachment)}
          </div>
        </div>
        <div class="drawer-section"><div class="drawer-section-head"><h3>Academic information</h3></div>
          <div class="field-grid">
            ${fieldItem('Program type', programTypeLabel(item.programType))}
            ${fieldItem('Faculty', facultyDisplay)}
            ${fieldItem('Major', displayProgramName(item, program))}
            ${fieldItem('Thai major name', item.programThai || program?.programThai)}
            ${fieldItem('Total credits', item.totalCredits || program?.credits?.['2026'])}
            ${fieldItem('Registered credits', item.registeredCredits)}
            ${fieldItem('Study year', item.currentStudent ? (item.studyYearOverride || ((item.academicCohortYear !== null && /^[0-9]{3}/.test(String(item.studentId || ''))) ? (((item.academicCohortYear - Number(String(item.studentId).slice(1, 3)) + 100) % 100) + 1) : 'Verify')) : 1)}
            ${fieldItem('Graduation year B.E.', item.graduationYearOverride || (item.programType === 'graduate' && item.caseCategory !== 'transfer' ? 'Graduate template value' : (/^[0-9]{3}/.test(String(item.studentId || '')) ? 2504 + Number(String(item.studentId).slice(1, 3)) : 'Verify')))}
            ${fieldItem('Study hours', item.studyHours ? `${Number(item.studyHours).toLocaleString()} hours` : '—', true)}
          </div>
        </div>
        ${item.caseCategory === 'exchange' ? `
        <div class="drawer-section"><div class="drawer-section-head"><h3>Exchange details</h3></div><div class="field-grid">
          ${fieldItem('Partner university', item.exchangeUniversity)}
          ${fieldItem('Partner country (Thai)', item.exchangeCountryThai)}
          ${fieldItem('Exchange semester', item.exchangeTerm)}
          ${fieldItem('Academic year (B.E.)', item.exchangeAcademicYear)}
          ${fieldItem('Duration (semesters)', item.exchangeDurationSemesters)}
        </div></div>` : ''}
        ${item.caseCategory === 'transfer' ? `
        <div class="drawer-section"><div class="drawer-section-head"><h3>Previous institution</h3></div><div class="field-grid">
          ${fieldItem('Previous school', item.transferSchool)}
          ${fieldItem('Province (จังหวัด)', item.transferProvince)}
        </div></div>` : ''}
        ${item.caseCategory === 'non_o' ? `
        <div class="drawer-section"><div class="drawer-section-head"><h3>Non-O transfer details</h3></div><div class="field-grid">
          ${fieldItem('Current Non-O visa purpose', item.nonOVisaPurpose)}
          ${fieldItem('Program duration (years)', item.programDurationYears)}
        </div></div>` : ''}
        <div class="drawer-section"><div class="drawer-section-head"><h3>Visa request</h3></div>
          <div class="field-grid">
            ${fieldItem('Current stay', formatDate(item.currentStayUntil))}
            ${fieldItem('Case group', labelForCase(item) ? 'Group '+caseGroupNumber(item)+' · '+labelForCase(item).name : 'Unlabeled')}
            ${fieldItem('Request option', ruleLabel(item))}
            <div class="field-item"><label>Case type</label><div class="field-value">${escapeHtml(CASE_TYPES[item.caseCategory]?.label || 'Normal cases')}</div><button type="button" class="btn subtle case-move-button" id="moveCaseTypeBtn">Move to another case type →</button></div>
            ${fieldItem(isPassportCapped(item) ? 'Extend until (passport cap)' : 'Request until', item.requestUntil ? formatDate(item.requestUntil) : '—', true)}
          </div>
        </div>`;
    }
    el('moveCaseTypeBtn')?.addEventListener('click', () => {
      state.editing = true;
      renderDrawer();
      const selector = el('drawerContent').querySelector('#editCaseCategory');
      selector?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      selector?.focus();
    });
  }

  function ruleExplanation(item) {
    const rule = inferRule(item);
    const requested = calculateRequestedUntil(item);
    const capped = isPassportCapped(item);
    const description = rule === 'six_months' ? 'Six-month request' : rule === 'one_year' ? 'One-year request' : 'Manual request';
    return capped
      ? `${description}: ${formatDate(requested)}. Passport expires ${formatDate(item.passportExpiry)}, so the letter and table use the passport expiry date.`
      : `${description}: ${formatDate(calculateRequestUntil(item))}.`;
    return '';
  }

  function bindAcademicSelectors({ root, typeSelector, facultySelector, programSelector, totalCreditsSelector, studentIdSelector = '', currentStudentSelector = '' }) {
    const typeSelect = root.querySelector(typeSelector);
    const facultySelect = root.querySelector(facultySelector);
    const programSelect = root.querySelector(programSelector);
    const creditsInput = totalCreditsSelector ? root.querySelector(totalCreditsSelector) : null;
    const studentIdInput = studentIdSelector ? root.querySelector(studentIdSelector) : null;
    const currentStudentInput = currentStudentSelector ? root.querySelector(currentStudentSelector) : null;
    if (!typeSelect || !facultySelect || !programSelect) return;

    const refreshPrograms = (preferredProgramKey = '') => {
      const type = typeSelect.value;
      const facultyKey = facultySelect.value;
      const programs = programsForFaculty(type, facultyKey);
      programSelect.innerHTML = `<option value="">Select a major</option>` + programs.map((program) =>
        `<option value="${escapeHtml(program.key)}" ${program.key === preferredProgramKey ? 'selected' : ''}>${escapeHtml(majorLabelForType(type, program))}</option>`
      ).join('');
      if (preferredProgramKey && programs.some((program) => program.key === preferredProgramKey)) programSelect.value = preferredProgramKey;
      const selected = programByKey(programSelect.value);
      if (creditsInput && selected?.credits?.['2026'] !== null && selected?.credits?.['2026'] !== undefined) creditsInput.value = selected.credits['2026'];
    };

    const refreshFaculties = (preferredFacultyKey = '', preferredProgramKey = '') => {
      const type = typeSelect.value;
      const faculties = facultyOptionsForType(type);
      facultySelect.innerHTML = `<option value="">Select a faculty</option>` + faculties.map(([key, label]) =>
        `<option value="${escapeHtml(key)}" ${key === preferredFacultyKey ? 'selected' : ''}>${escapeHtml(label)}</option>`
      ).join('');
      if (preferredFacultyKey && faculties.some(([key]) => key === preferredFacultyKey)) facultySelect.value = preferredFacultyKey;
      refreshPrograms(preferredProgramKey);
    };

    typeSelect.addEventListener('change', () => refreshFaculties());
    facultySelect.addEventListener('change', () => refreshPrograms());
    studentIdInput?.addEventListener('input', () => {
      const studentId = String(studentIdInput.value || '').trim();
      if (studentId.startsWith('7') && typeSelect.value !== 'graduate') {
        typeSelect.value = 'graduate';
        refreshFaculties();
      }
      if (currentStudentInput) {
        currentStudentInput.checked = inferCurrentStudentFromId(studentId);
      }
    });
    programSelect.addEventListener('change', () => {
      const selected = programByKey(programSelect.value);
      if (creditsInput) creditsInput.value = selected?.credits?.['2026'] ?? '';
    });
  }

  function saveDrawerChanges() {
    const item = getActiveCase();
    if (!item) return;
    if(!nationalitySelectionValid(el('drawerContent')))return;
    const originalCategory = item.caseCategory;
    const category = el('drawerContent').querySelector('#editCaseCategory')?.value || item.caseCategory;
    if (category !== item.caseCategory &&
        !confirm('Move this student to ' + CASE_TYPES[category].label + '? The case will use the corresponding Word letter template.')) return;
    el('drawerContent').querySelectorAll('[data-edit-field]').forEach((input) => {
      if (input.disabled) return;
      const field = input.dataset.editField;
      if (['studyYearOverride', 'graduationYearOverride'].includes(field)) {
        const enabled = document.querySelector('[data-unlock-target="edit_' + field + '"]')?.checked;
        if (!enabled) { item[field] = ''; return; }
      }
      let value = input.type === 'checkbox' ? input.checked : input.value;
      if (input.type === 'number' && value !== '') value = Number(value);
      item[field] = value;
    });
    const program = programByKey(item.programKey);
    if (program) {
      item.programType = program.programType;
      item.facultyEnglish = program.facultyEnglish;
      item.facultyThai = program.facultyThai;
      item.programEnglish = program.programEnglish;
      item.programThai = program.programThai;
    }
    if (item.requestRuleOverride !== 'manual') item.manualRequestUntil = '';
    if (originalCategory !== item.caseCategory) {
      // Historical batch records are untouched. The new category needs a new
      // letter generated using its own template.
      item.generatedAt = null;
      item.completedAt = null;
      state.selected.delete(item.id);
    }
    Object.assign(item, normalizeCase(item));
    rememberSchoolDetails(item);
    persist();
    state.editing = false;
    // An edited Current student checkbox can move an ordinary case between
    // the New and Current sections. Keep the user on the case's new section.
    if (item.caseCategory !== state.activeCategory) {
      closeDrawer();
      switchView('workspace', item.caseCategory);
    } else {
      renderDrawer();
    }
    renderWorkspace();
    const missing = validationFor(item).missing;
    toast('Case saved', missing.length ? 'Complete missing information before generating Word: ' + missing.join(', ')
      : 'Student information and visa calculations were updated.');
  }

  function renderStudentForm(category = state.activeCategory) {
    if (!Object.hasOwn(CASE_TYPES, category) || LETTER_CASES[category]) category = 'normal';
    el('studentModalTitle').textContent = 'Add ' + CASE_TYPES[category].entry;
    const typePanel = el('studentCaseTypePanel');
    typePanel.innerHTML = `
      <p class="type-panel-eyebrow">STEP 1 · CASE TYPE</p>
      <h3>Select student type</h3>
      <div class="type-option-list" role="group" aria-label="Student case type">
        ${Object.entries(CASE_TYPES).filter(([key])=>!LETTER_CASES[key]).map(([value, { icon, label }]) => `
            <button class="type-option" type="button" data-entry-category="${value}" aria-pressed="${category === value}">
              <span class="type-option-icon" aria-hidden="true">${icon}</span>
              <span>${label}</span>
            </button>`).join('')}
      </div>
      <p class="type-panel-help">The form on the right changes to match your selection. Your existing cases are not affected.</p>`;
    el('studentForm').innerHTML = `
      <input type="hidden" name="caseCategory" value="${category}" />
      ${category === 'exchange' ? `
        <div class="entry-section-title entry-priority">Exchange student information · complete before adding</div>
        <div class="exchange-partners">
          <div class="form-field"><label>Partner university (English)</label><input name="exchangeUniversity" list="partnerUniversitySuggestions" autocomplete="off" required placeholder="Enter a university name; previous entries will be suggested" /></div>
          <div class="form-field"><label>Partner country (Thai)</label><input name="exchangeCountryThai" list="partnerCountrySuggestions" autocomplete="off" required placeholder="พิมพ์ชื่อประเทศภาษาไทยเพื่อค้นหา" /></div>
        </div>
        <div class="exchange-trio">
          <div class="form-field"><label>Exchange semester</label><select name="exchangeTerm" required><option value="1">1</option><option value="2" selected>2</option><option value="3">3</option></select></div>
          <div class="form-field"><label>Academic year (B.E.)</label><input type="number" name="exchangeAcademicYear" min="2500" max="2700" value="${rememberedAcademicYear()}" required /></div>
          <div class="form-field"><label>Duration (semesters)</label><input type="number" name="exchangeDurationSemesters" min="1" max="12" value="1" required /></div>
        </div>
      ` : ''}
      ${category === 'transfer' ? `
        <div class="entry-section-title entry-priority">Previous institution</div>
        <div class="exchange-partners">
          <div class="form-field"><label for="newTransferSchool">Previous school</label><input id="newTransferSchool" name="transferSchool" list="partnerUniversitySuggestions" autocomplete="off" maxlength="180" required /></div>
          <div class="form-field"><label for="newTransferProvince">Province (จังหวัด)</label><input id="newTransferProvince" name="transferProvince" list="transferProvinceSuggestions" placeholder="เลือกหรือพิมพ์ชื่อจังหวัด" maxlength="100" required /></div>
        </div>
      ` : ''}
      ${category === 'non_o' ? `
        <div class="entry-section-title entry-priority">Non-O transfer information · complete before adding</div>
        ${lockedField('Current Non-O visa purpose (Thai)', 'nonOVisaPurpose', 'ติดตามธุรกิจ', 'text', false, 'required', false)}
        ${lockedField('Program duration (years)', 'programDurationYears', 4, 'number', false, 'min="1" max="10" required', false)}
      ` : ''}

      <div class="entry-section-title first">Student and passport information</div>
      <div class="form-field"><label>Document no.</label><input name="documentNo" value="" required /></div>
      <div class="form-field"><label>Title</label><select name="title"><option>MISS</option><option>MR</option><option>MS</option><option>MRS</option></select></div>
      <div class="form-field full"><label>Full name</label><input name="fullName" required placeholder="Student full name" /></div>
      <div class="form-field student-id-field"><label>Student ID</label>
        <div class="student-id-current-row">
          <input name="studentId" required />
          <label class="current-student-check"><input type="checkbox" name="currentStudent" /> <span>Current student</span></label>
        </div>
      </div>
      ${nationalityField()}
      <div class="form-field"><label>Passport no.</label><input name="passportNo" /></div>
      <div class="form-field"><label>Passport expiry</label><input type="date" name="passportExpiry" /></div>
      <div class="form-field"><label>Current stay until</label><input type="date" name="currentStayUntil" required /></div>
      <div class="entry-section-title">Academic information and visa request</div>

      <div class="form-field"><label>Program type</label><select name="programType" data-academic-type="new">${PROGRAM_TYPE_OPTIONS.map(([v,l]) => `<option value="${v}">${escapeHtml(l)}</option>`).join('')}</select></div>
      <div class="form-field"><label>Faculty</label><select name="facultyKey" data-academic-faculty="new" required></select></div>
      <div class="form-field full"><label>Major</label><select name="programKey" data-academic-program="new" required></select></div>
      <div class="form-field"><label>Total credits</label><input type="number" min="0" name="totalCredits" data-total-credits="new" /></div>
      <div class="form-field"><label>Registered credits</label><input type="number" min="0" name="registeredCredits" /></div>
      ${lockedField('Study year override (optional)', 'studyYearOverride', '', 'number', false, 'min="1" max="20" placeholder="Automatic from Student ID"', false)}
      ${lockedField('Graduation year B.E. override (optional)', 'graduationYearOverride', '', 'number', false, 'min="2500" max="2700" placeholder="Automatic from Student ID"', false)}
      <div class="form-field"><label>Request option</label><select name="requestRuleOverride" data-request-rule="new"><option value="six_months">+6 months</option><option value="one_year">+1 year</option><option value="manual">Manual Date</option></select></div>
      <div class="form-field manual-request-field hidden"><label>Manual request until</label><input type="date" name="manualRequestUntil" /></div>`;
    const form = el('studentForm');
    typePanel.querySelectorAll('[data-entry-category]').forEach(button => button.addEventListener('click', () => {
      switchEntryCaseType(form,button.dataset.entryCategory,category);
    }));
    arrangeCaseFields(form, false);
    bindNationalityPicker(form);
    bindLockedFields(form);
    updateAutomaticStudyFields(form);
    form.elements.studentId.addEventListener('input', () => updateAutomaticStudyFields(form));
    form.elements.programType.addEventListener('change', () => {
      updateAutomaticStudyFields(form);
      const duration = form.elements.programDurationYears;
      if (duration && duration.readOnly) duration.value = form.elements.programType.value === 'graduate' ? 2 : 4;
    });
    // New/current classification is determined by the editable checkbox and
    // ID-prefix rules within Normal cases; it is not a separate sidebar category.
    const typeSelect = form.querySelector('[data-academic-type="new"]');
    const initialFaculty = facultyOptionsForType(typeSelect.value)[0]?.[0] || '';
    const facultySelect = form.querySelector('[data-academic-faculty="new"]');
    facultySelect.innerHTML = `<option value="">Select a faculty</option>` + facultyOptionsForType(typeSelect.value).map(([key,label], idx) => `<option value="${escapeHtml(key)}" ${idx === 0 ? 'selected' : ''}>${escapeHtml(label)}</option>`).join('');
    const initialPrograms = programsForFaculty(typeSelect.value, initialFaculty);
    const programSelect = form.querySelector('[data-academic-program="new"]');
    programSelect.innerHTML = `<option value="">Select a major</option>` + initialPrograms.map((program) => `<option value="${escapeHtml(program.key)}">${escapeHtml(majorLabelForType(typeSelect.value, program))}</option>`).join('');
    bindAcademicSelectors({
      root: form,
      typeSelector: '[data-academic-type="new"]',
      facultySelector: '[data-academic-faculty="new"]',
      programSelector: '[data-academic-program="new"]',
      totalCreditsSelector: '[data-total-credits="new"]',
      studentIdSelector: '[name="studentId"]',
      currentStudentSelector: '[name="currentStudent"]',
    });
    const ruleSelect = form.querySelector('[data-request-rule="new"]');
    ruleSelect?.addEventListener('change', () => {
      form.querySelector('.manual-request-field')?.classList.toggle('hidden', ruleSelect.value !== 'manual');
    });
  }


  function nationalityRecordForCase(item) {
    const thai=String(item?.nationalityThai||'').trim();
    return state.nationalities.find(row=>String(row.thai||row.nationalityThai||'').trim()===thai)
      || state.nationalities.find(row=>String(row.nationalityThai||'').trim()===thai)
      || null;
  }

  function currentLetterMemoryPayload(caseItem, action, issueDate='', signatory='') {
    const item=normalizeCase(caseItem),nationality=nationalityRecordForCase(item),program=programByKey(item.programKey);
    const studentId=String(item.studentId||'').trim(),fullName=String(item.fullName||'').trim();
    if(!studentId||!fullName)return null;
    const exchangeData={
      exchangeUniversity:item.exchangeUniversity||'',exchangeCountryThai:item.exchangeCountryThai||'',
      exchangeTerm:item.exchangeTerm||'',exchangeAcademicYear:item.exchangeAcademicYear||'',
      exchangeDurationSemesters:item.exchangeDurationSemesters||''
    };
    const studentExtra={
      caseCategory:item.caseCategory,currentStudent:Boolean(item.currentStudent),recipientLocation:item.recipientLocation||'',
      attachment43:item.attachment43||'',requestRuleOverride:item.requestRuleOverride||'',
      manualRequestUntil:item.manualRequestUntil||'',nonOVisaPurpose:item.nonOVisaPurpose||'',
      programDurationYears:item.programDurationYears||'',...exchangeData,
      ...(item.caseCategory === 'transfer' ? {transferSchool:item.transferSchool,transferProvince:item.transferProvince} : {})
    };
    const academicExtra={
      programKey:item.programKey||'',programType:item.programType||'',studyYearOverride:item.studyYearOverride||'',
      graduationYearOverride:item.graduationYearOverride||'',academicCohortYear:item.academicCohortYear??null,
      ...exchangeData
    };
    const payload={
      action,source_app:'current_letter',
      student:{
        student_id:studentId,full_name:fullName,title:item.title||null,
        nationality_code:nationality?.recordId||null,
        nationality_en:nationality?.nationalityEnglish||nationality?.english||null,
        nationality_th:item.nationalityThai||nationality?.nationalityThai||nationality?.thai||null,
        country_en:nationality?.countryEnglish||nationality?.english||null,
        country_th:nationality?.countryThai||null,
        degree_level_id:item.programType||null,major_id:item.programKey||null,faculty_id:program?.facultyCode||program?.facultyEnglish||null,
        extra_data:studentExtra
      },
      passport:item.passportNo?{passport_number:String(item.passportNo).trim(),expiry_date:item.passportExpiry||null,extra_data:{}}:null,
      visa:{
        visa_type:item.caseCategory==='non_o'?'NON-O → ED':'NON-ED',visa_expiry_date:item.currentStayUntil||null,effective_date:null,
        extra_data:{requestRuleOverride:item.requestRuleOverride||'',requestedUntil:calculateRequestUntil(item)||''}
      },
      academic:{
        degree_level_id:item.programType||null,major_id:item.programKey||null,faculty_id:program?.facultyCode||program?.facultyEnglish||null,
        major_en:item.programEnglish||program?.programEnglish||null,major_th:item.programThai||program?.programThai||null,
        faculty_en:item.facultyEnglish||program?.facultyEnglish||null,faculty_th:item.facultyThai||program?.facultyThai||null,
        required_credits:item.totalCredits===''?null:Number(item.totalCredits),achieved_credits:item.registeredCredits===''?null:Number(item.registeredCredits),
        study_period:item.caseCategory==='exchange'?[item.exchangeTerm,item.exchangeAcademicYear].filter(Boolean).join('/')||null:null,
        current_year:null,studied_hours:item.studyHours===''?null:Number(item.studyHours),effective_date:null,source:'current_letter',extra_data:academicExtra
      }
    };
    if(action==='create_letter'){
      const documentNo=String(item.documentNo||'').trim();
      if(!documentNo||!issueDate)return null;
      payload.document={
        document_number:documentNo,document_type:item.caseCategory||'normal',
        template_key:templateKeyForCase(item),template_version:item.caseCategory==='transfer'?'transfer-v1':'current-letter-v054',
        letter_date:issueDate,proposed_extension_date:calculateRequestUntil(item)||null,signatory_id:signatory||null
      };
      payload.snapshot={...item,issueDate,signatory,requestUntil:calculateRequestUntil(item),templateKey:templateKeyForCase(item),sourceApp:'current_letter'};
    }
    return payload;
  }

  async function rememberCurrentLetterCases(items, action, issueDate='', signatory='', {quiet=false}={}) {
    const memory=window.BUICStudentMemory;
    if(!memory?.remember){
      if(!quiet)toast('Student DB unavailable','The local action completed, but shared student memory is unavailable.',true);
      return {saved:0,failed:items.length,lastError:'Student DB unavailable'};
    }
    let saved=0,failed=0,lastError='';
    for(const item of items){
      const payload=currentLetterMemoryPayload(item,action,issueDate,signatory);
      if(!payload){failed++;lastError='Student ID, name, document number, or letter date is missing.';continue;}
      try{await memory.remember(payload,{interactive:true});saved++;}
      catch(err){failed++;lastError=err?.message||String(err);}
    }
    if(!quiet){
      if(failed)toast('Student DB not fully updated',saved+' saved · '+failed+' not saved'+(lastError?' · '+lastError:''),true);
      else toast(action==='add_student'?'Student remembered':'Letter history remembered',saved+' student record'+(saved===1?'':'s')+' saved to the shared Student DB.');
    }
    return {saved,failed,lastError};
  }

  function rememberedProgramKey(record) {
    const a=record?.academic||{},ax=a.extra_data&&typeof a.extra_data==='object'?a.extra_data:{};
    if(ax.programKey&&programByKey(ax.programKey))return programByKey(ax.programKey).key;
    const major=String(a.major_en||'').trim().toLowerCase(),faculty=String(a.faculty_en||'').trim().toLowerCase();
    const hit=state.programs.find(p=>String(p.programEnglish||'').trim().toLowerCase()===major &&
      (!faculty||String(p.facultyEnglish||'').trim().toLowerCase()===faculty))
      || state.programs.find(p=>String(p.programEnglish||'').trim().toLowerCase()===major);
    return hit?.key||'';
  }

  function applyRememberedStudentToEntry(record) {
    const s=record?.student||{},p=record?.passport||{},v=record?.visa||{},a=record?.academic||{};
    const sx=s.extra_data&&typeof s.extra_data==='object'?s.extra_data:{},ax=a.extra_data&&typeof a.extra_data==='object'?a.extra_data:{};
    if(LETTER_CASES[state.activeCategory]){
      const kind=state.activeCategory;
      openNewLetterCase(kind);
      queueMicrotask(()=>{
        const form=el(LETTER_CASES[kind].form);
        const name=String(s.full_name || '').trim();
        const hasTitle=/^(MR\.?|MRS\.?|MISS|MS\.?)\s+/i.test(name);
        const prefix=s.title?BrowserDocx.formattedTitle(s.title):'';
        const values={fullName:hasTitle?name:[prefix,name].filter(Boolean).join(' '),
          studentId:s.student_id || '',nationalityThai:s.nationality_th || '',
          passportNo:p.passport_number || '',passportExpiry:p.expiry_date || '',
          currentStayUntil:v.visa_expiry_date || '',birthDate:s.birth_date || '',
          majorThai:a.major_th || '',facultyThai:a.faculty_th || ''};
        for(const [field,value] of Object.entries(values))if(value&&form.elements[field])form.elements[field].value=value;
        LETTER_CASES[kind].preview();
      });
      return;
    }
    const entryOpen = !el('studentModal').classList.contains('hidden');
    const openingTransfer = entryOpen ? el('studentForm').elements.caseCategory?.value === 'transfer'
      : el('workspaceView').classList.contains('active') && state.activeCategory === 'transfer';
    const rememberedCategory = Object.hasOwn(CASE_TYPES, sx.caseCategory) && !LETTER_CASES[sx.caseCategory] ? sx.caseCategory : 'normal';
    const category = openingTransfer ? 'transfer' : rememberedCategory;
    const program = programByKey(rememberedProgramKey(record));
    state.activeDraftId=null;resetEntryCategorySnapshots();renderStudentForm(category);
    const values={
      caseCategory:category,title:s.title||'MISS',fullName:s.full_name||'',studentId:s.student_id||'',
      currentStudent:Boolean(sx.currentStudent),nationalityThai:s.nationality_th||'',
      passportNo:p.passport_number||'',passportExpiry:p.expiry_date||'',currentStayUntil:v.visa_expiry_date||'',
      programKey:program?.key||'',facultyKey:facultyKeyFor(program),
      programType:program?.programType||ax.programType||a.degree_level_id||'international',
      totalCredits:a.required_credits??'',registeredCredits:a.achieved_credits??'',
      requestRuleOverride:sx.requestRuleOverride||'six_months',manualRequestUntil:sx.manualRequestUntil||'',
      studyYearOverride:ax.studyYearOverride||'',graduationYearOverride:ax.graduationYearOverride||'',
      enabledOverrides:{studyYearOverride:Boolean(ax.studyYearOverride),graduationYearOverride:Boolean(ax.graduationYearOverride)},
      exchangeUniversity:sx.exchangeUniversity||ax.exchangeUniversity||'',exchangeCountryThai:sx.exchangeCountryThai||ax.exchangeCountryThai||'',
      exchangeTerm:sx.exchangeTerm||ax.exchangeTerm||'',exchangeAcademicYear:sx.exchangeAcademicYear||ax.exchangeAcademicYear||'',
      exchangeDurationSemesters:sx.exchangeDurationSemesters||ax.exchangeDurationSemesters||'',
      transferSchool:sx.transferSchool||'',transferProvince:sx.transferProvince||'',
      nonOVisaPurpose:sx.nonOVisaPurpose||'',programDurationYears:sx.programDurationYears||''
    };
    restoreDraftValues(el('studentForm'),values);
    el('saveStudentDraftBtn').textContent='Save draft';
    openModal('studentModal');
    toast('Student loaded','Remembered information was loaded for review. It will not be saved back until Add Student or Create Letter.');
  }

  async function addStudentFromForm(form) {
    if(!nationalitySelectionValid(form))return;
    const fd = new FormData(form);
    const obj = Object.fromEntries(fd.entries());
    obj.currentStudent = Boolean(form.elements.currentStudent?.checked);
    // Locked study/graduation values are previews; only checked overrides
    // may replace the student-ID calculations in official Word letters.
    for (const field of ['studyYearOverride', 'graduationYearOverride']) {
      const control = form.elements[field];
      const checkbox = form.querySelector('[data-unlock-target="new_' + field + '"]');
      if (control && checkbox && !checkbox.checked) obj[field] = '';
    }
    const program = programByKey(obj.programKey);
    if (obj.requestRuleOverride !== 'manual') obj.manualRequestUntil = '';
    const item = normalizeCase({
      id: uid(), createdAt: new Date().toISOString(), ...obj, caseCategory: obj.caseCategory || state.activeCategory,
      totalCredits: obj.totalCredits ? Number(obj.totalCredits) : (program?.credits?.['2026'] ?? ''),
      registeredCredits: obj.registeredCredits ? Number(obj.registeredCredits) : '',
      programType: program?.programType || obj.programType || 'international',
      facultyEnglish: program?.facultyEnglish || '',
      facultyThai: program?.facultyThai || '',
      programEnglish: program?.programEnglish || '',
      programThai: program?.programThai || '',
    });
    delete item.facultyKey;
    state.cases.push(item);
    state.cases = sortCasesOldestFirst(state.cases);
    if(state.activeDraftId){
      state.drafts=state.drafts.filter(draft=>draft.id!==state.activeDraftId);
      state.activeDraftId=null;
      renderDraftsButton();
    }
    rememberSchoolDetails(item);
    if (item.caseCategory !== state.activeCategory) switchView('workspace', item.caseCategory);
    persist();
    closeModal('studentModal');
    renderWorkspace();
    openDrawer(item.id);
    toast('Student added', 'Faculty and major were linked to the supplied reference data.');
    await rememberCurrentLetterCases([item],'add_student','','',{quiet:false});
  }

  // Group assignment is a local-only action: never touches student data or the Hub.
  let groupAssignmentIds=[];
  function openGroupAssignmentModal() {
    const items=selectedCases();
    if (!items.length) return;
    groupAssignmentIds=items.map(item=>item.id);
    const first=items[0].labelId||'';
    const shared=items.every(item=>(item.labelId||'')===first);
    el('groupAssignSummary').textContent=items.length+' selected case'+(items.length===1?'':'s')+
      ' · Set one group for these cases without changing their visa information.';
    const root=el('groupAssignCaseList');
    root.innerHTML=items.slice(0,8).map(item=>{
      const group=labelForCase(item);
      return `<div class="group-assign-case"><strong>${escapeHtml(item.fullName||'Unnamed student')}</strong>
        <span>${escapeHtml(group?'Group '+caseGroupNumber(item)+' · '+group.name:'Unlabeled')}</span></div>`;
    }).join('')+(items.length>8?
      '<div class="group-assign-extra">+ '+(items.length-8)+' more selected cases</div>':'');
    const select=el('groupAssignSelect');
    select.innerHTML=(shared?'':'<option value="__choose__">Choose a group…</option>')+
      '<option value="">Unlabeled · remove assignment</option>'+
      caseLabels().map((group,index)=>`<option value="${escapeHtml(group.id)}">Group ${index+1} · ${escapeHtml(group.name)}</option>`).join('');
    select.value=shared?first:'__choose__';
    openModal('groupAssignModal');
    select.focus();
  }
  function saveGroupAssignment() {
    const id=el('groupAssignSelect').value;
    if (id==='__choose__' || (id && !caseLabels().some(group=>group.id===id))) {
      toast('Choose a group','Select a named group or Unlabeled before saving.',true);
      return;
    }
    const ids=new Set(groupAssignmentIds.filter(caseId=>state.selected.has(caseId)));
    const items=workspaceCaseRows().filter(item=>ids.has(item.id) && item.caseCategory===state.activeCategory);
    if (!items.length) {
      closeModal('groupAssignModal');
      toast('Selection changed','Select the cases again and reopen Edit group assign.',true);
      return;
    }
    items.forEach(item=>setWorkspaceCaseGroup(item,id));
    persist();
    groupAssignmentIds=[];
    closeModal('groupAssignModal');
    state.selected.clear();
    renderWorkspace();
    renderCaseLabelSettings();
    if (state.activeCaseId && !state.editing && el('detailDrawer').classList.contains('open'))renderDrawer();
    toast('Group assignment saved',items.length+' case'+(items.length===1?'':'s')+
      ' updated locally. No student or visa information was changed.');
  }

  function openModal(id) {
    el('modalBackdrop').classList.remove('hidden');
    el(id).classList.remove('hidden');
  }

  function closeModal(id,completed=false) {
    if(!completed&&el(id).getAttribute('aria-busy')==='true')return;
    el(id).classList.add('hidden');
    const letterModals=['cancelLetterModal','graduatedLetterModal','criminalLetterModal'];
    const anyOpen = ['studentModal', 'batchModal', 'individualModal', 'departmentModal', 'groupAssignModal', 'draftsModal',...letterModals].some((modalId) => !el(modalId).classList.contains('hidden'));
    if (!anyOpen) el('modalBackdrop').classList.add('hidden');
    if(!letterModals.some(modalId=>!el(modalId).classList.contains('hidden')))
      document.body.classList.remove('letter-dialog-open');
    if(letterModals.includes(id)){
      const target=letterDialogReturnFocus?.isConnected?letterDialogReturnFocus:el('addStudentBtn');
      target?.focus({preventScroll:true});
    }
  }

  function selectedCases() {
    return sortCasesOldestFirst(workspaceCaseRows().filter((item) => state.selected.has(item.id) && item.caseCategory === state.activeCategory));
  }

  // Table-only edits do not change the underlying student or letter records.
  // Keep them when reopening this dialog during the current browser session.
  const departmentEdits = new Map();
  const departmentFields = new Set(['signDate', 'studentId', 'fullName', 'passportNo', 'passportExpiry', 'visaExpiry', 'extendUntil']);

  function departmentSignDate(item) {
    if(LETTER_CASES[item.caseCategory])return item.issueDate || '';
    const studentId = String(item.studentId || '').trim();
    const documentNo = String(item.documentNo || '').trim();
    if (studentId && documentNo) {
      const matches = state.batches.filter(batch =>
        ['letters', 'individual_letter'].includes(batch.outputType) &&
        (!batch.category || batch.category === item.caseCategory) &&
        ExcelExport.formatDepartmentDate(batch.issueDate) && Array.isArray(batch.students) &&
        batch.students.some(student => String(student.studentId || '').trim() === studentId &&
          String(student.documentNo || '').trim() === documentNo));
      matches.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
      if (matches.length) return matches[0].issueDate;
    }
    return todayIso();
  }

  function departmentFullName(item) {
    return ExcelExport.departmentFullName(item.title, item.fullName);
  }

  function departmentRows(items = selectedCases()) {
    return items.map((item) => {
      const id = String(item.id), edits = departmentEdits.get(id) || {};
      const visaExpiry = Object.hasOwn(edits, 'visaExpiry') ? edits.visaExpiry : String(item.currentStayUntil || '').trim();
      const passportExpiry = Object.hasOwn(edits, 'passportExpiry') ? edits.passportExpiry : String(item.passportExpiry || '').trim();
      return {
        id,
        signDate: departmentSignDate(item),
        studentId: String(item.studentId || '').trim(),
        fullName: departmentFullName(item),
        passportNo: String(item.passportNo || '').trim(),
        passportExpiry,
        visaExpiry,
        extendUntil: LETTER_CASES[item.caseCategory] ? String(item.manualRequestUntil || '') : calculateRequestUntil({ ...item, currentStayUntil: visaExpiry, passportExpiry }),
        ...edits,
      };
    });
  }

  function renderDepartmentModal() {
    const rows = departmentRows();
    const input = (row, field, label, type = 'text') => {
      const control = `<input type="${type}" data-department-id="${escapeHtml(row.id)}" data-department-field="${field}" aria-label="${escapeHtml(label)} for ${escapeHtml(row.fullName || row.studentId || 'student')}" value="${escapeHtml(row[field])}" autocomplete="off" />`;
      return type === 'date' ? `<div class="department-date">${control}<small aria-hidden="true">${escapeHtml(ExcelExport.formatDepartmentDate(row[field]) || 'Select date')}</small></div>` : control;
    };
    el('departmentModalBody').innerHTML = `
      <div class="department-summary">
        <strong>${rows.length} selected case${rows.length === 1 ? '' : 's'}</strong>
        <span>Oldest case first — the same order used by Generate letters and Generate list.</span>
      </div>
      <p class="department-help" id="departmentHelp">Edit or fill missing details before copying. Copy produces nine Excel columns without headings. Dates use MMM D, YYYY. These edits apply to this table while the page is open.</p>
      <div class="department-table-wrap" tabindex="0" role="region" aria-label="Editable department table">
        <table class="department-table" aria-describedby="departmentHelp">
          <thead><tr>${ExcelExport.departmentHeaders.map(header => `<th scope="col">${escapeHtml(header)}</th>`).join('')}</tr></thead>
          <tbody>
            ${rows.map((row) => `<tr>
              <td>${input(row, 'signDate', 'Sign date', 'date')}</td>
              <td>${input(row, 'studentId', 'Student ID')}</td>
              <td>${input(row, 'fullName', 'Full name')}</td>
              <td aria-label="Intentionally blank"></td>
              <td>${input(row, 'passportNo', 'Passport number')}</td>
              <td>${input(row, 'passportExpiry', 'Passport Expiry date', 'date')}</td>
              <td aria-label="Intentionally blank"></td>
              <td>${input(row, 'visaExpiry', 'Visa Expire date', 'date')}</td>
              <td>${input(row, 'extendUntil', 'Extend until', 'date')}</td>
            </tr>`).join('')}
          </tbody>
        </table>
      </div>
      <p class="department-copy-status" id="departmentCopyStatus" role="status" aria-live="polite"></p>
      <label class="department-copy-fallback hidden" id="departmentCopyFallback"><span>Automatic copy is unavailable. Select and copy these rows, then paste into Excel.</span><textarea id="departmentCopyText" readonly rows="3" aria-label="Department rows to copy" spellcheck="false"></textarea></label>`;
    el('copyDepartmentBtn').disabled = !rows.length;
    el('downloadDepartmentBtn').disabled = !rows.length;
  }

  function updateDepartmentEdit(event) {
    const input = event.target.closest('[data-department-id][data-department-field]');
    if (!input || !departmentFields.has(input.dataset.departmentField)) return;
    const id = input.dataset.departmentId, field = input.dataset.departmentField;
    const item = workspaceCaseRows().find(candidate => String(candidate.id) === id);
    const recalculate = (field === 'visaExpiry' || field === 'passportExpiry') && item && !LETTER_CASES[item.caseCategory];
    const edits = { ...(departmentEdits.get(id) || {}), [field]: input.value };
    if (recalculate) delete edits.extendUntil;
    departmentEdits.set(id, edits);
    if (input.type === 'date') input.parentElement.querySelector('small').textContent = ExcelExport.formatDepartmentDate(input.value) || 'Select date';
    if (recalculate) {
      const extension = input.closest('tr').querySelector('[data-department-field="extendUntil"]');
      if (item && extension) {
        extension.value = departmentRows([item])[0].extendUntil;
        extension.parentElement.querySelector('small').textContent = ExcelExport.formatDepartmentDate(extension.value) || 'Select date';
      }
    }
    el('departmentCopyStatus').textContent = '';
    el('departmentCopyFallback').classList.add('hidden');
  }

  function formatDepartmentName(event) {
    const input = event.target.closest('[data-department-field="fullName"]');
    if (!input) return;
    input.value = ExcelExport.capitalizeDepartmentName(input.value);
    updateDepartmentEdit({ target: input });
  }

  async function copyDepartmentTable() {
    const rows = departmentRows();
    if (!rows.length) return;
    const text = ExcelExport.departmentTsv(rows);
    let copied = false;
    try {
      await navigator.clipboard.writeText(text);
      copied = true;
    } catch {
      const area = el('departmentCopyText');
      area.value = text;
      el('departmentCopyFallback').classList.remove('hidden');
      area.focus();
      area.select();
      try { copied = document.execCommand('copy'); } catch {}
    }
    if (copied) {
      el('departmentCopyFallback').classList.add('hidden');
      el('departmentCopyStatus').textContent = 'Rows copied. Paste them into Excel.';
      toast('Rows copied', 'Paste directly into your department spreadsheet; columns will stay separated.');
    } else {
      el('departmentCopyStatus').textContent = 'Automatic copy is unavailable. Copy the selected rows below.';
    }
  }

  async function downloadDepartmentExcel() {
    const rows = departmentRows();
    if (!rows.length) return;
    try {
      const blob = await ExcelExport.createDepartmentWorkbook(rows);
      downloadBlob(blob, `New_Student_Visa_Table_${todayIso()}.xlsx`);
      toast('Excel downloaded', `${rows.length} rows exported oldest to newest.`);
    } catch (err) {
      toast('Excel export failed', err.message || String(err), true);
    }
  }

  function listValidationFor(caseItem) {
    caseItem = studentListCase(caseItem);
    const missing = [];
    [
      ['documentNo', 'document number'],
      ['studentId', 'student ID'],
      ['title', 'title'],
      ['fullName', 'student name'],
    ].forEach(([field, label]) => {
      if (caseItem[field] === undefined || caseItem[field] === null || String(caseItem[field]).trim() === '') missing.push(label);
    });
    return { missing, valid: missing.length === 0 };
  }

  function historyStudentSnapshot(items) {
    return items.map((item) => ({
      documentNo: String(item.documentNo || '').trim(),
      studentId: String(item.studentId || '').trim(),
      fullName: String(item.fullName || '').trim(),
    }));
  }

  function templateKeyForCase(item) {
    if (LETTER_CASES[item.caseCategory]) return item.caseCategory;
    if (['exchange', 'transfer', 'non_o'].includes(item.caseCategory)) return item.caseCategory;
    return item.programType === 'graduate' ? 'letter76' : 'letter16';
  }

  function reviewerBoxOptionMarkup(id) {
    const names=studentListColumns().slice(0,3);
    return `<label class="review-box-option">
      <input type="checkbox" id="${id}" ${state.settings.letterReviewBoxEnabled?'checked':''} ${names.length?'':'disabled'} />
      <span><strong>Add review table at top-right of Word letter</strong>
        <small>Same names as Letter checkers (first three): ${escapeHtml(names.join(' | ') || 'No columns configured')}.
        Right-hand cells stay blank for handwritten notes. Optional, and applied to each generated letter.</small></span>
    </label>`;
  }
  function bindReviewerBoxChoice(id) {
    el(id)?.addEventListener('change', event => {
      state.settings.letterReviewBoxEnabled=event.target.checked;
      persist();
    });
  }
  function reviewerBoxGenerationOptions(id) {
    return {reviewBox:Boolean(el(id)?.checked),
      columnNames:[...studentListColumns().slice(0,3)]};
  }

  function renderBatchModal() {
    const items = selectedCases();
    const letterValidCount = items.filter((item) => validationFor(item).valid).length;
    const listValidCount = items.filter((item) => listValidationFor(item).valid).length;
    const requiredTemplates = [...new Set(items.map(templateKeyForCase))];
    const lettersTemplatesReady = requiredTemplates.every((key) => Boolean(LETTER_CASES[key] || state.templates[key]));
    const listTemplateReady = Boolean(state.templates.studentList);
    const issueDate = todayIso();
    el('batchModalBody').innerHTML = `
      <div class="batch-layout">
        <div class="batch-summary">
          <h3>Selected cases</h3>
          ${items.map((item) => {
            const letterV = validationFor(item);
            const listV = listValidationFor(item);
            return `<div class="batch-case"><div><strong>${escapeHtml(item.fullName)}</strong><small>Doc ${escapeHtml(item.documentNo || '—')} · ${escapeHtml(item.studentId)} · ${escapeHtml(LETTER_CASES[item.caseCategory]?CASE_TYPES[item.caseCategory].label:ruleLabel(item))}${isPassportCapped(item) ? ' · Passport cap: ' + escapeHtml(formatDate(item.passportExpiry)) : ''}</small></div><div class="batch-validations"><span class="validation-pill ${letterV.valid ? 'ok' : 'error'}">LETTER ${letterV.valid ? 'VALID' : `${letterV.missing.length} ISSUE${letterV.missing.length === 1 ? '' : 'S'}`}</span><span class="validation-pill ${listV.valid ? 'ok' : 'error'}">LIST ${listV.valid ? 'VALID' : `${listV.missing.length} ISSUE${listV.missing.length === 1 ? '' : 'S'}`}</span></div></div>`;
          }).join('')}
          <div class="validation-summary ${letterValidCount === items.length ? 'good' : 'bad'}">
            <strong>Letters: ${letterValidCount}/${items.length} cases valid.</strong><br>
            ${letterValidCount === items.length ? 'Ready to generate the combined visa-letter Word file.' : 'Invalid letter cases will block Generate letters.'}
          </div>
          <div class="validation-summary ${listValidCount === items.length ? 'good' : 'bad'}">
            <strong>Student list: ${listValidCount}/${items.length} cases valid.</strong><br>
            ${listValidCount === items.length ? 'Ready to generate the student-list Word file.' : 'The list only requires document no., student ID, title and student name.'}
          </div>
        </div>
        <div class="batch-settings">
          <h3>Generate settings</h3>
          <div class="batch-setting"><label>Document date</label><input id="batchIssueDate" type="date" value="${issueDate}" /></div>
          ${lettersTemplatesReady && listTemplateReady ? '' : `<div class="template-warning"><strong>Template setup required</strong><br>${!lettersTemplatesReady ? 'Letter template missing. ' : ''}${!listTemplateReady ? 'Student-list template missing.' : ''} Open Workspace settings and import the approved DOCX file once.</div>`}
          <div class="rule-box"><strong>Student list date</strong><br>The selected date replaces <code>mmmm dd, 2026</code> in the list template automatically.<br><strong>Columns:</strong> ${escapeHtml(studentListColumns().join(' | ') || 'None')}. Manage them in Workspace settings.</div>
          ${reviewerBoxOptionMarkup('batchReviewBox')}
          <div class="batch-setting"><label>Signatory — letters only</label><select id="batchSignatory">${signatoryOptions(state.settings.signatory)}</select></div>
          <div id="batchSignaturePreview">${signatoryPreview(state.settings.signatory)}</div>
          <div class="rule-box"><strong>Document numbers</strong><br>Each output uses the document number already saved on each student. No renumbering or sorting is applied.</div>
        </div>
      </div>`;
    bindReviewerBoxChoice('batchReviewBox');
    const batchSigner = el('batchSignatory');
    batchSigner?.addEventListener('change', () => { el('batchSignaturePreview').innerHTML = signatoryPreview(batchSigner.value); });
    el('generateBatchBtn').disabled = !items.length || letterValidCount !== items.length || !lettersTemplatesReady;
    el('generateListBtn').disabled = !items.length || listValidCount !== items.length || !listTemplateReady;
  }

  async function generateBatch() {
    const items = selectedCases();
    if (!items.length) return;
    const category=items[0].caseCategory;
    const body = {
      issueDate: el('batchIssueDate').value,
      signatory: el('batchSignatory').value,
      reviewerBox: reviewerBoxGenerationOptions('batchReviewBox'),
      students: items.map((item) => ({ ...normalizeCase(item), status: deriveStatus(item) })),
    };
    const button = el('generateBatchBtn');
    const old = button.textContent;
    button.disabled = true;
    button.textContent = 'Exporting…';
    try {
      const blob = await BrowserDocx.generateBatch(body.students, body.issueDate, body.signatory, body.reviewerBox);
      const prefix = ({transfer:'Transfer_Letters',cancel:'Cancellation_Letters',graduated:'Graduated_Letters',criminal:'Criminal_Record_Letters'})[category] || 'Visa_Extension_Letters';
      const filename = `${prefix}_${body.students.length}_Students_${body.issueDate.replaceAll('-', '')}.docx`;
      downloadBlob(blob, filename);
      const generatedAt = new Date().toISOString();
      recordGeneratedCases(items,generatedAt,body.issueDate,body.signatory);
      state.batches.unshift({
        id: uid('batch'), createdAt: generatedAt, issueDate: body.issueDate,
        documentNumbers: items.map((item) => String(item.documentNo || '').trim()),
        students: historyStudentSnapshot(items),
        count: items.length, signatory: body.signatory,
        outputType: 'letters', category, filename,
        reviewerBox:body.reviewerBox.reviewBox, reviewerColumns:body.reviewerBox.reviewBox?body.reviewerBox.columnNames:[],
      });
      persist();
      closeModal('batchModal');
      renderWorkspace();
      renderBatchHistory();
      if(LETTER_CASES[category]){
        toast('Word file exported',items.length+' '+CASE_TYPES[category].label+' letters were generated.');
        return;
      }
      const memoryResult=await rememberCurrentLetterCases(items,'create_letter',body.issueDate,body.signatory,{quiet:true});
      toast('Word file exported', `${items.length} selected letters were generated. Shared Student DB: ${memoryResult.saved} remembered${memoryResult.failed?' · '+memoryResult.failed+' not saved':''}.`,Boolean(memoryResult.failed));
    } catch (err) {
      toast('Export could not finish', err.message || String(err), true);
    } finally {
      button.disabled = false;
      button.textContent = old;
    }
  }

  async function generateStudentList() {
    const items = selectedCases();
    if (!items.length) return;
    const body = {
      issueDate: el('batchIssueDate').value,
      students: items.map((item) => ({ ...normalizeCase(studentListCase(item)) })),
    };
    const button = el('generateListBtn');
    const old = button.textContent;
    button.disabled = true;
    button.textContent = 'Generating list…';
    try {
      const columns = [...studentListColumns()];
      const blob = await BrowserDocx.generateList(body.students, body.issueDate, columns);
      const filename = `Student_List_${body.issueDate.replaceAll('-', '')}.docx`;
      downloadBlob(blob, filename);
      const generatedAt = new Date().toISOString();
      state.batches.unshift({
        id: uid('list'), createdAt: generatedAt, issueDate: body.issueDate,
        documentNumbers: items.map((item) => String(item.documentNo || '').trim()),
        students: historyStudentSnapshot(items),
        count: items.length, signatory: state.settings.signatory,
        outputType: 'student_list', listColumns: [...columns], filename,
      });
      persist();
      renderBatchHistory();
      toast('Student list created', `${items.length} selected students were written into one Word list in this browser.`);
    } catch (err) {
      toast('Student list could not be created', err.message || String(err), true);
    } finally {
      button.disabled = false;
      button.textContent = old;
    }
  }

  function renderIndividualModal() {
    const item = getActiveCase();
    if (!item) return;
    const validation = validationFor(item);
    el('individualModalBody').innerHTML = `
      <div class="individual-summary"><strong>${escapeHtml(item.fullName || 'Student')}</strong><span>${escapeHtml(item.studentId || '')} · Document ${escapeHtml(item.documentNo || '—')}</span></div>
      ${isPassportCapped(item) ? `<div class="validation-summary"><strong>Passport expiry cap:</strong> Requested until ${escapeHtml(formatDate(calculateRequestedUntil(item)))}; the Word letter will use ${escapeHtml(formatDate(item.passportExpiry))}.</div>` : ''}
      ${validation.valid ? '' : `<div class="validation-summary bad"><strong>Needs attention:</strong> ${escapeHtml(validation.missing.join(', '))}</div>`}
      <div class="batch-setting"><label>Letter date</label><input id="individualIssueDate" type="date" value="${todayIso()}" /></div>
      <div class="rule-box"><strong>Document ${escapeHtml(item.documentNo || "—")}</strong><br>The letter uses the document number already saved on this student case.</div>
      ${reviewerBoxOptionMarkup('individualReviewBox')}
      <div class="batch-setting"><label>Signatory</label><select id="individualSignatory">${signatoryOptions(state.settings.signatory)}</select></div>
      <div id="individualSignaturePreview">${signatoryPreview(state.settings.signatory)}</div>
      <div class="rule-box">This creates one Word letter for this student. Open the downloaded DOCX in Word to print.</div>`;
    bindReviewerBoxChoice('individualReviewBox');
    const signer = el('individualSignatory');
    signer?.addEventListener('change', () => { el('individualSignaturePreview').innerHTML = signatoryPreview(signer.value); });
    const templateReady = Boolean(state.templates[templateKeyForCase(item)]);
    if (!templateReady) el('individualModalBody').insertAdjacentHTML('beforeend', '<div class="template-warning"><strong>Word template not configured.</strong><br>Check the letter template for this case in Workspace settings.</div>');
    el('generateIndividualBtn').disabled = !validation.valid || !templateReady;
  }

  async function generateIndividual() {
    const item = getActiveCase();
    if (!item) return;
    const body = {
      student: normalizeCase(item),
      issueDate: el('individualIssueDate').value,
      signatory: el('individualSignatory').value,
      reviewerBox:reviewerBoxGenerationOptions('individualReviewBox'),
    };
    const button = el('generateIndividualBtn');
    const old = button.textContent;
    button.disabled = true;
    button.textContent = 'Creating…';
    try {
      const blob = await BrowserDocx.generateIndividual(body.student, body.issueDate, body.signatory, body.reviewerBox);
      const prefix = item.caseCategory === 'transfer' ? 'Transfer_Letter' : 'Visa_Extension_Letter';
      const filename = `${prefix}_${item.studentId || 'student'}.docx`;
      downloadBlob(blob, filename);
      const generatedAt = new Date().toISOString();
      item.generatedAt = generatedAt;
      state.batches.unshift({
        id: uid('individual'),
        createdAt: generatedAt,
        issueDate: body.issueDate,
        documentNumbers: [String(item.documentNo || '').trim()],
        students: historyStudentSnapshot([item]),
        count: 1,
        signatory: body.signatory,
        outputType: 'individual_letter',
        category: item.caseCategory || state.activeCategory,
        filename,
        reviewerBox: body.reviewerBox.reviewBox,
        reviewerColumns: body.reviewerBox.reviewBox ? body.reviewerBox.columnNames : [],
      });
      persist();
      closeModal('individualModal');
      renderWorkspace();
      renderDrawer();
      renderBatchHistory();
      const memoryResult=await rememberCurrentLetterCases([item],'create_letter',body.issueDate,body.signatory,{quiet:true});
      toast('Individual Word letter created','The DOCX was generated and recorded in Generation history. Shared Student DB: '+(memoryResult.saved?'remembered.':'not updated'+(memoryResult.lastError?' · '+memoryResult.lastError:'')),Boolean(memoryResult.failed));
    } catch (err) {
      toast('Individual letter could not be created', err.message || String(err), true);
    } finally {
      button.disabled = false;
      button.textContent = old;
    }
  }

  function deleteSelectedCases() {
    const items = selectedCases();
    if (!items.length) return;
    if (!confirm(`Delete all ${items.length} selected cases from the local workspace?`)) return;
    const ids = new Set(items.map((item) => item.id));
    state.cases = state.cases.filter((item) => !ids.has(item.id));
    state.letterCases = state.letterCases.filter(item=>!ids.has(item.id));
    for(const kind of Object.keys(LETTER_CASES))if(ids.has(state.activeLetterCaseIds[kind]))state.activeLetterCaseIds[kind]=null;
    if (state.activeCaseId && ids.has(state.activeCaseId)) closeDrawer();
    state.selected.clear();
    persist();
    renderWorkspace();
    toast('Selected cases deleted', `${items.length} cases were removed from the local workspace.`);
  }

  function downloadBlob(blob, filename) {
    const a = document.createElement('a');
    const url = URL.createObjectURL(blob);
    a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function exportBackup() {
    const templates = await VisaDB.exportTemplatesBase64();
    const payload = {
      exportedAt: new Date().toISOString(), version: '0.2-web',
      cases: state.cases, drafts: state.drafts, batches: state.batches,
      letterCases: state.letterCases, settings: state.settings, templates,
      customLetters: window.BUICCustomLetters ? await window.BUICCustomLetters.exportWorkspace() : null,
    };
    downloadBlob(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }), `visa_workspace_${todayIso()}.visabackup`);
    toast('Backup exported', 'Cases, history, settings and imported Word templates are included.');
  }

  async function restoreBackupFile(file) {
    if (!file) return;
    try {
      const payload = JSON.parse(await file.text());
      if (!payload || typeof payload !== 'object') throw new Error('Backup file is not valid JSON');
      const customLetters = payload.customLetters && window.BUICCustomLetters
        ? await window.BUICCustomLetters.validateWorkspace(payload.customLetters) : null;
      state.cases = migrateCaseOrder(payload.cases);
      state.drafts = normalizeDrafts(payload.drafts);
      state.activeDraftId = null;
      state.batches = Array.isArray(payload.batches) ? payload.batches : [];
      state.letterCases = normalizeLetterCases(payload.letterCases);
      state.activeLetterCaseIds={cancel:null,graduated:null,criminal:null};
      state.settings = { ...state.settings, ...(payload.settings || {}) };
      state.settings.signatory = normalizeSignatoryKey(state.settings.signatory);
      state.settings.newStudentPrefixes = cleanNewStudentPrefixes(state.settings.newStudentPrefixes) || '169, 769, 869, 969';
      studentListColumns();
      caseLabels();
      state.settings.exchangeUniversities = normalizeExchangeUniversities(state.settings.exchangeUniversities);
      if (payload.templates) await VisaDB.importTemplatesBase64(payload.templates);
      persist();
      if (customLetters) await window.BUICCustomLetters.importWorkspace(customLetters);
      await refreshTemplateStatus();
      el('signatoryInput').innerHTML = signatoryOptions(state.settings.signatory);
      el('signatoryInput').value = state.settings.signatory;
      el('settingsSignaturePreview').innerHTML = signatoryPreview(state.settings.signatory);
      if (el('newStudentPrefixesInput')) el('newStudentPrefixesInput').value = state.settings.newStudentPrefixes;
      renderListColumnSettings();
      renderCaseLabelSettings();
      showPartnerUniversitySuggestions();
      renderSavedUniversities();
      renderDraftsButton();
      state.selected.clear();
      renderWorkspace(); renderBatchHistory(); renderProgramTable();
      for(const kind of Object.keys(LETTER_CASES))renderLetterCases(kind);
      toast('Backup restored', `${state.cases.length} cases restored into this browser.`);
    } catch (err) {
      toast('Restore failed', err.message || String(err), true);
    } finally {
      el('restoreFileInput').value = '';
    }
  }

  async function refreshTemplateStatus() {
    const overrides = await VisaDB.listTemplates();
    state.templates = {};
    const mapping = [
      ['letter16', 'letter16TemplateStatus'],
      ['letter76', 'letter76TemplateStatus'],
      ['studentList', 'studentListTemplateStatus'],
      ['exchange', 'exchangeTemplateStatus'],
      ['transfer', 'transferTemplateStatus'],
      ['non_o', 'nonOTemplateStatus'],
    ];
    mapping.forEach(([key, id]) => {
      const node = el(id);
      const override = overrides[key];
      state.templates[key] = override || { name: BUILTIN_TEMPLATE_NAMES[key], builtin: true };
      if (!node) return;
      node.textContent = override
        ? `Ready · Browser override · ${override.name}`
        : `Ready · Built-in · ${BUILTIN_TEMPLATE_NAMES[key]}`;
      node.classList.add('ready');
    });
  }

  async function importTemplate(key, file) {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.docx')) { toast('Template not imported', 'Please choose a .docx file.', true); return; }
    try {
      await VisaDB.putTemplate(key, file);
      await refreshTemplateStatus();
      toast('Template saved', `${file.name} is stored only in this browser.`);
      if (!el('batchModal').classList.contains('hidden')) renderBatchModal();
    } catch (err) { toast('Template import failed', err.message || String(err), true); }
  }

  function renderProgramTable() {
    const q = (el('programSearch')?.value || '').trim().toLowerCase();
    const rows = state.programs.filter((program) => [program.programEnglish, program.programThai, program.facultyEnglish, program.facultyThai, program.key].some((value) => String(value || '').toLowerCase().includes(q)));
    el('programCountPill').textContent = `${state.programs.length} reference records`;
    el('programTable').innerHTML = `<table class="program-table"><thead><tr><th>Major</th><th>Faculty</th><th>Type</th><th>2026 credits</th></tr></thead><tbody>${rows.map((program) => `<tr><td><strong>${escapeHtml(program.programEnglish)}</strong><div class="program-thai">${escapeHtml(program.programThai)}</div></td><td><strong>${escapeHtml(program.facultyEnglish)}</strong><div class="program-thai">${escapeHtml(program.facultyThai)}</div></td><td><span class="type-chip">${programTypeLabel(program.programType)}</span></td><td>${escapeHtml(program.credits?.['2026'] ?? '—')}</td></tr>`).join('')}</tbody></table>`;
  }

  function historyStudents(batch) {
    if (Array.isArray(batch.students) && batch.students.length) return batch.students;
    const docs = Array.isArray(batch.documentNumbers) ? batch.documentNumbers : [];
    if (!docs.length) return [];
    return docs.map((docNo) => {
      const match = state.cases.find((item) => String(item.documentNo || '').trim() === String(docNo || '').trim());
      return match ? {
        documentNo: String(match.documentNo || '').trim(),
        studentId: String(match.studentId || '').trim(),
        fullName: String(match.fullName || '').trim(),
      } : {
        documentNo: String(docNo || '').trim(),
        studentId: '',
        fullName: '',
      };
    });
  }

  function renderBatchHistory() {
    if (!state.batches.length) {
      el('batchHistory').innerHTML = `<div class="history-empty"><strong>No generated documents yet</strong><span>Generate a batch letter, individual letter, or student list to create the first history record.</span></div>`;
      return;
    }
    el('batchHistory').innerHTML = state.batches.map((batch) => {
      const students = historyStudents(batch);
      const type = batch.outputType === 'student_list'
        ? 'student_list'
        : batch.outputType === 'cancel_letter'
          ? 'cancel_letter'
          : batch.outputType === 'individual_letter'
            ? 'individual_letter'
            : 'letters';
      const title = type === 'student_list'
        ? 'Student list · ' + batch.count + ' student' + (batch.count === 1 ? '' : 's')
        : type === 'cancel_letter'
          ? 'Student visa cancellation letter'
          : type === 'individual_letter'
            ? 'Individual Word letter'
            : batch.count + ' Word letter' + (batch.count === 1 ? '' : 's');
      const outputLabel = type === 'student_list'
        ? 'Student list exported'
        : type === 'cancel_letter'
          ? 'Cancellation letter exported'
          : type === 'individual_letter'
            ? 'Individual Word letter exported'
            : 'Word letters exported';
      const signer = type === 'student_list' ? '' : ` · ${escapeHtml(signatoryProfile(batch.signatory).name)}`;
      const details = students.length
        ? `<div class="history-student-table"><div class="history-student-head"><span>Document</span><span>Student name</span><span>Student ID</span></div>${students.map((student) => `<div class="history-student-row"><span>${escapeHtml(student.documentNo || '—')}</span><strong>${escapeHtml(student.fullName || 'Student details unavailable')}</strong><span>${escapeHtml(student.studentId || '—')}</span></div>`).join('')}</div>`
        : `<div class="history-legacy-note">Student names and IDs were not stored in this older history record.</div>`;
      return `<details class="history-entry">
        <summary class="history-row">
          <div><div class="history-title">${title}</div><div class="history-meta">${formatDate(batch.issueDate)} · Documents: ${escapeHtml((batch.documentNumbers || []).join(', ') || 'legacy batch')}${signer}</div></div>
          <div class="history-files">${outputLabel}<br>${new Date(batch.createdAt).toLocaleString()}<span class="history-chevron">⌄</span></div>
        </summary>
        <div class="history-details">${details}</div>
      </details>`;
    }).join('');
  }

  const SETTINGS_TABS = ['general','groups','documents','data','tools'];
  let activeSettingsTab = 'general';
  function switchSettingsTab(tab) {
    activeSettingsTab=SETTINGS_TABS.includes(tab)?tab:'general';
    document.querySelectorAll('[data-settings-tab]').forEach(button=>{
      const active=button.dataset.settingsTab===activeSettingsTab;
      button.classList.toggle('active',active);
      button.setAttribute('aria-selected',String(active));
      button.tabIndex=active?0:-1;
    });
    document.querySelectorAll('[data-settings-panel]').forEach(panel=>{
      const active=panel.dataset.settingsPanel===activeSettingsTab;
      panel.hidden=!active;
      panel.classList.toggle('active',active);
    });
  }
  function bindSettingsTabs() {
    document.querySelectorAll('[data-settings-tab]').forEach(button=>{
      button.addEventListener('click',()=>switchSettingsTab(button.dataset.settingsTab));
      button.addEventListener('keydown',event=>{
        if(!['ArrowDown','ArrowUp','Home','End'].includes(event.key))return;
        event.preventDefault();
        const current=SETTINGS_TABS.indexOf(button.dataset.settingsTab);
        const next=event.key==='Home'?0:event.key==='End'?SETTINGS_TABS.length-1:
          (current+(event.key==='ArrowDown'?1:-1)+SETTINGS_TABS.length)%SETTINGS_TABS.length;
        switchSettingsTab(SETTINGS_TABS[next]);
        document.querySelector('[data-settings-tab="'+SETTINGS_TABS[next]+'"]')?.focus();
      });
    });
    switchSettingsTab(activeSettingsTab);
  }
  function addTesterCase() {
    const sampleProgram=state.programs.find(p=>p.programType==='international' &&
      /business administration/i.test(p.programEnglish||''))||
      state.programs.find(p=>p.programType==='international' && p.credits?.['2026']);
    if(!sampleProgram) {
      toast('Test case unavailable','Academic references are still loading. Try again shortly.',true);
      return;
    }
    // Clearly synthetic values: no student record is read or copied.
    let serial=1,number;
    do {number='TEST'+String(serial++).padStart(5,'0')}
    while(state.cases.some(item=>item.studentId===number || item.documentNo==='TEST-'+number));
    const item=normalizeCase({
      id:uid('tester'), createdAt:new Date().toISOString(), isTestCase:true,
      caseCategory:'normal', documentNo:'TEST-'+number, title:'MISS',
      fullName:'TESTER [SAMPLE CASE]', studentId:number, currentStudent:true,
      nationalityThai:'ไทย', passportNo:'TEST-ONLY',
      passportExpiry:addMonths(todayIso(),48),
      currentStayUntil:addMonths(todayIso(),1),
      programKey:sampleProgram.key, programType:sampleProgram.programType,
      facultyEnglish:sampleProgram.facultyEnglish, facultyThai:sampleProgram.facultyThai,
      programEnglish:sampleProgram.programEnglish, programThai:sampleProgram.programThai,
      totalCredits:sampleProgram.credits?.['2026']??'',
      registeredCredits:18, requestRuleOverride:'six_months',
      labelId:''
    });
    state.cases.push(item);
    state.cases=sortCasesOldestFirst(state.cases);
    persist();
    state.search='';
    state.activeLabelId='all';
    el('searchInput').value='';
    switchView('workspace','normal');
    renderWorkspace();
    openDrawer(item.id);
    toast('Tester created','A fictional local case was added. Delete it when your testing is finished.');
  }

  function switchView(view, caseCategory = state.activeCategory, placeholderKey = '') {
    if(LETTER_CASES[view]){caseCategory=view;view='workspace';}
    const placeholders = {
      cancel: 'Cancel',
      graduated: 'Graduated',
      criminal_record: 'Criminal Record',
    };
    if (view === 'workspace') {
      state.activeCategory = Object.hasOwn(CASE_TYPES, caseCategory) ? caseCategory : 'normal';
      state.selected.clear();
      if (el('detailDrawer')?.classList.contains('open')) closeDrawer();
      renderCaseList();
      renderSelectionBar();
    }
    if (view === 'placeholder' || view === 'custom' || view === 'batch_edit') {
      state.selected.clear();
      if (el('detailDrawer')?.classList.contains('open')) closeDrawer();
      renderSelectionBar();
    }
    const map = {
      workspace: ['workspaceView', CASE_TYPES[state.activeCategory].label, CASE_TYPES[state.activeCategory].heading],
      placeholder: ['placeholderView', placeholders[placeholderKey] || '', ''],
      custom: ['customView','Custom letters','LETTER TEMPLATE BUILDER'],
      batch_edit: ['batchEditView','Batch edit','EXISTING WORD LETTERS'],
      batches: ['batchesView', 'Generation history', 'DOCUMENT OUTPUT'],
      programs: ['programsView', 'Academic programs', 'REFERENCE DATA'],
      settings: ['settingsView', 'Workspace settings', 'CONFIGURATION'],
    };
    document.querySelectorAll('.view').forEach((v) => v.classList.remove('active'));
    document.querySelectorAll('.nav-item').forEach((n) => n.classList.remove('active'));
    const [id, title, eyebrow] = map[view] || map.workspace;
    el(id).classList.add('active');
    const activeNav = view === 'workspace'
      ? `.nav-item[data-view="workspace"][data-case-category="${state.activeCategory}"]`
      : view === 'placeholder'
        ? `.nav-item[data-view="placeholder"][data-placeholder="${placeholderKey}"]`
        : `.nav-item[data-view="${view}"]`;
    document.querySelector(activeNav)?.classList.add('active');
    el('pageTitle').textContent = title;
    el('pageEyebrow').textContent = eyebrow;
    const reserved = view === 'placeholder' || view === 'custom' || view === 'batch_edit';
    if (el('draftsBtn')) { el('draftsBtn').hidden = reserved; el('draftsBtn').classList.toggle('hidden', reserved); }
    if (el('addStudentBtn')) { el('addStudentBtn').hidden = view==='placeholder'||view==='batch_edit'; el('addStudentBtn').classList.toggle('hidden', view==='placeholder'||view==='batch_edit'); }
    if (view === 'custom') window.BUICCustomLetters?.open();
    if (view === 'batch_edit') window.BUICBatchEdit?.open();
    if (view === 'programs') renderProgramTable();
    if (view === 'batches') renderBatchHistory();
    if (view === 'settings') { switchSettingsTab(activeSettingsTab); refreshTemplateStatus().catch(console.error); }
    if (window.innerWidth <= 880) el('sidebar').classList.remove('open');
  }



  // Existing topic records share the workspace controls while retaining their own form fields.
  // A browser only knows when it generated/downloaded a Word file, not whether
  // the operator later physically printed it.
  const LETTER_CASE_FIELDS=Object.freeze({
    cancel:['documentNo','issueDate','reason','otherReason','fullName','nationalityThai',
      'passportNo','studentId','cancelDate','signatory','labelId','passportExpiry','currentStayUntil','extendUntil'],
    graduated:['documentNo','issueDate','fullName','birthDate','nationalityThai',
      'passportNo','majorThai','facultyThai','degreeLevel','signatory','studentId','labelId','passportExpiry','currentStayUntil','extendUntil'],
    criminal:['documentNo','issueDate','policePlace','fullName','countryFullThai',
      'passportNo','nationalityThai','degreeLevel','majorThai','facultyThai','signatory','studentId','labelId','passportExpiry','currentStayUntil','extendUntil']
  });
  const LETTER_CASES=Object.freeze({
    cancel:{form:'cancelLetterForm',status:'cancelCurrentCaseStatus',
      preview:()=>updateCancelPreview()},
    graduated:{form:'graduatedLetterForm',
      status:'graduatedCurrentCaseStatus',preview:()=>updateGraduatedPreview()},
    criminal:{form:'criminalLetterForm',
      status:'criminalCurrentCaseStatus',preview:()=>updateCriminalPreview()}
  });
  function normalizeLetterCases(rows){
    if(!Array.isArray(rows))return [];
    const seen=new Set();
    return rows.filter(x=>x&&typeof x==='object'&&
      typeof x.id==='string'&&x.id.startsWith('letter_')&&
      Object.hasOwn(LETTER_CASE_FIELDS,x.kind)&&x.values&&typeof x.values==='object'&&
      !Array.isArray(x.values)&&!seen.has(x.id)&&seen.add(x.id))
      .map(x=>({
        id:x.id,kind:x.kind,createdAt:String(x.createdAt||''),
        updatedAt:String(x.updatedAt||''),lastGeneratedAt:String(x.lastGeneratedAt||''),
        printCount:Math.max(0,Number(x.printCount)||0),
        values:Object.fromEntries(LETTER_CASE_FIELDS[x.kind].map(k=>[k,String(x.values[k]??'').slice(0,500)]))
      }));
  }
  function workspaceCaseRows(){
    return sortCasesOldestFirst([...state.cases,...state.letterCases.map(item=>({
      ...item.values,id:item.id,caseCategory:item.kind,createdAt:item.createdAt,
      generatedAt:item.lastGeneratedAt,labelId:item.values.labelId || '',
      programKey:item.values.majorThai || '',programThai:item.values.majorThai || '',
      facultyThai:item.values.facultyThai || '',requestRuleOverride:'manual',
      manualRequestUntil:item.values.extendUntil || '',
      letterValues:{...item.values}
    }))]);
  }
  function setWorkspaceCaseGroup(item,labelId){
    if(LETTER_CASES[item.caseCategory]){
      const saved=state.letterCases.find(row=>row.id===item.id&&row.kind===item.caseCategory);
      if(saved)saved.values.labelId=labelId;
    }else item.labelId=labelId;
  }
  function letterCaseFields(item,issueDate=item.issueDate,signatory=item.letterValues.signatory){
    return {...item.letterValues,issueDate,
      signatory:item.caseCategory==='cancel'?signatoryProfile(signatory):signatory};
  }
  function letterCaseValidation(item){
    try{
      const engine=({cancel:window.BUICCancelLetter,graduated:window.BUICGraduatedLetter,
        criminal:window.BUICCriminalRecord})[item.caseCategory];
      engine.validate(letterCaseFields(item));
      return {valid:true,missing:[]};
    }catch(error){return {valid:false,missing:[error.message || 'Check the letter fields']};}
  }
  function studentListCase(item){
    if(!LETTER_CASES[item.caseCategory])return item;
    const fullName=String(item.fullName || '').trim();
    const title=/^(MR\.?|MRS\.?|MISS|MS\.?)\s+/i.exec(fullName);
    return {...item,title:title?title[1].replace('.','').toUpperCase():'',
      fullName:title?fullName.slice(title[0].length):fullName};
  }
  function recordGeneratedCases(items,generatedAt,issueDate,signatory){
    for(const item of items){
      if(!LETTER_CASES[item.caseCategory]){item.generatedAt=generatedAt;continue;}
      const saved=state.letterCases.find(row=>row.id===item.id&&row.kind===item.caseCategory);
      if(!saved)continue;
      saved.lastGeneratedAt=generatedAt;saved.updatedAt=generatedAt;
      saved.printCount=(Number(saved.printCount)||0)+1;
      saved.values.issueDate=issueDate;saved.values.signatory=signatory;
    }
  }
  async function saveLetterDraft(kind){
    const values={...letterCaseValues(kind),caseCategory:kind};
    const stamp=new Date().toISOString();
    const existing=state.drafts.find(draft=>draft.id===state.activeDraftId);
    if(existing){existing.values=values;existing.updatedAt=stamp;}
    else{
      const draft={id:uid('draft'),createdAt:stamp,updatedAt:stamp,values};
      state.drafts.push(draft);state.activeDraftId=draft.id;
    }
    setLetterCaseBusy(kind,true);
    try{
      if(!await persist())return;
      renderDraftsModal();closeModal(kind+'LetterModal',true);openModal('draftsModal');
      toast('Draft saved','Resume this student from Drafts.');
    }finally{setLetterCaseBusy(kind,false);}
  }
  function openLetterDraft(draft){
    const kind=draft.values.caseCategory;
    switchView('workspace',kind);state.activeDraftId=draft.id;
    state.activeLetterCaseIds[kind]=null;
    letterCaseGroupOptions(kind);
    const form=el(LETTER_CASES[kind].form);
    for(const field of LETTER_CASE_FIELDS[kind])if(form.elements[field])form.elements[field].value=draft.values[field] || '';
    if(kind==='cancel')updateCancelReasonField();
    LETTER_CASES[kind].preview();renderLetterCases(kind);showLetterCaseDialog(kind);
    el(kind+'LetterModalTitle').textContent='Edit draft';
  }
  function letterPrintStamp(stamp){
    if(!stamp||!Number.isFinite(Date.parse(stamp)))return 'Never';
    return new Date(stamp).toLocaleString('en-GB',{timeZone:'Asia/Bangkok',
      day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',hour12:false});
  }
  function letterCaseValues(kind){
    const f=el(LETTER_CASES[kind].form);
    return Object.fromEntries(LETTER_CASE_FIELDS[kind].map(k=>
      [k,String(f.elements[k]?.value??'').trim()]));
  }
  function renderLetterCases(kind){
    const cfg=LETTER_CASES[kind];
    const editing=state.letterCases.some(c=>c.kind===kind&&c.id===state.activeLetterCaseIds[kind]);
    el(kind+'LetterModalTitle').textContent=editing?'Edit student':'Add student';
    el(kind+'SaveCase').textContent=editing?'Save changes':'Add student';
    el(cfg.status).textContent=editing?'Editing saved case':'New case · not saved yet';
    if(state.activeCategory===kind){renderCaseList();renderSelectionBar();}
  }
  function letterCaseGroupOptions(kind){
    const select=el(LETTER_CASES[kind].form).elements.labelId;
    select.innerHTML='<option value="">Unlabeled</option>'+caseLabels().map((group,index)=>
      '<option value="'+escapeHtml(group.id)+'">'+(index+1)+' · '+escapeHtml(group.name)+'</option>').join('');
  }
  async function saveLetterCase(kind,options={}){
    const values=letterCaseValues(kind);
    if(!['fullName','passportNo','studentId','documentNo'].some(k=>values[k])){
      toast('Case not saved','Enter a name or identifying number before saving.',true);
      return null;
    }
    const stamp=new Date().toISOString();
    let item=state.letterCases.find(c=>c.kind===kind&&c.id===state.activeLetterCaseIds[kind]);
    if(!item){
      item={id:uid('letter'),kind,createdAt:stamp,updatedAt:stamp,
        lastGeneratedAt:'',printCount:0,values:{}};
      state.letterCases.push(item);
    }
    item.values=values;item.updatedAt=stamp;
    if(options.generatedAt){
      item.lastGeneratedAt=options.generatedAt;
      item.printCount=(Number(item.printCount)||0)+1;
    }
    state.activeLetterCaseIds[kind]=item.id;
    const draftsBefore=state.drafts;
    if(state.activeDraftId)state.drafts=state.drafts.filter(draft=>draft.id!==state.activeDraftId);
    const ok=await persist();
    if(ok)state.activeDraftId=null;else state.drafts=draftsBefore;
    renderDraftsButton();
    renderLetterCases(kind);
    if(!ok){toast('Save failed','The browser could not save this case; please export a backup.',true);return null;}
    else if(!options.silent)toast('Case saved','The form can now be reopened from this section.');
    return item;
  }
  function openLetterCase(kind,id){
    const item=state.letterCases.find(c=>c.kind===kind&&c.id===id);
    if(!item)return;
    state.activeDraftId=null;
    letterCaseGroupOptions(kind);
    const f=el(LETTER_CASES[kind].form);
    for(const k of LETTER_CASE_FIELDS[kind]){
      if(f.elements[k])f.elements[k].value=item.values[k]??'';
    }
    state.activeLetterCaseIds[kind]=item.id;
    if(kind==='cancel'){
      updateCancelReasonField();
      const popup=el('cancelNationalitySuggestions');
      if(popup){popup.hidden=true;popup.replaceChildren();}
    }
    if(kind==='criminal')f.elements.countryFullThai.dataset.autoFromNationality='';
    LETTER_CASES[kind].preview();renderLetterCases(kind);
    showLetterCaseDialog(kind,true);
  }
  let letterDialogReturnFocus=null;
  const letterDialogControls=new Map();
  function setLetterCaseBusy(kind,busy){
    const dialog=el(kind+'LetterModal');
    dialog.setAttribute('aria-busy',String(busy));
    if(busy){
      if(letterDialogControls.has(kind))return;
      const controls=[...dialog.querySelectorAll('input,select,textarea,button')]
        .map(node=>[node,node.disabled]);
      letterDialogControls.set(kind,controls);
      controls.forEach(([node])=>{node.disabled=true;});
      dialog.tabIndex=-1;
      dialog.focus({preventScroll:true});
    }else{
      for(const [node,disabled] of letterDialogControls.get(kind)||[])node.disabled=disabled;
      letterDialogControls.delete(kind);
      if(!dialog.classList.contains('hidden')&&document.activeElement===dialog)
        dialog.querySelector('input:not([readonly]),select,textarea')?.focus({preventScroll:true});
    }
  }
  function showLetterCaseDialog(kind,editing=false){
    letterDialogReturnFocus=document.activeElement;
    el(kind+'LetterModalTitle').textContent=editing?'Edit student':'Add student';
    el(kind+'SaveCase').textContent=editing?'Save changes':'Add student';
    openModal(kind+'LetterModal');
    document.body.classList.add('letter-dialog-open');
    const body=el(kind+'LetterModal').querySelector('.modal-body');
    body.scrollTop=0;
    el(LETTER_CASES[kind].form).querySelector('input:not([readonly]),select,textarea')?.focus({preventScroll:true});
  }
  function openNewLetterCase(kind){
    const f=el(LETTER_CASES[kind].form);
    state.activeDraftId=null;
    state.activeLetterCaseIds[kind]=null;
    letterCaseGroupOptions(kind);
    f.reset();
    queueMicrotask(()=>{
      LETTER_CASES[kind].preview();renderLetterCases(kind);showLetterCaseDialog(kind);
    });
  }
  function bindLetterCaseControls(kind){
    const cfg=LETTER_CASES[kind],f=el(cfg.form),prefix=kind;
    letterCaseGroupOptions(kind);
    el(kind+'SaveDraft').addEventListener('click',()=>void saveLetterDraft(kind));
    el(prefix+'SaveCase').addEventListener('click',async event=>{
      if(!f.reportValidity())return;
      const button=event.currentTarget;button.disabled=true;
      setLetterCaseBusy(kind,true);
      try{
        if(kind==='cancel')BUICCancelLetter.validate(getCancelLetterFields());
        else if(kind==='graduated')BUICGraduatedLetter.validate(graduatedFields());
        else BUICCriminalRecord.validate(criminalFields());
        const saved=await saveLetterCase(kind);
        if(saved)closeModal(kind+'LetterModal',true);
      }catch(error){toast('Cannot save student',error.message||String(error),true);}
      finally{setLetterCaseBusy(kind,false);button.disabled=false;}
    });
    el(kind+'LetterModal').addEventListener('keydown',event=>{
      if(event.defaultPrevented)return;
      if(event.key==='Escape'){event.preventDefault();closeModal(kind+'LetterModal');return;}
      if(event.key!=='Tab')return;
      const focusable=[...event.currentTarget.querySelectorAll('button,input,select,textarea,[tabindex="0"]')]
        .filter(node=>!node.disabled&&node.getClientRects().length);
      if(!focusable.length){event.preventDefault();return;}
      const first=focusable[0],last=focusable[focusable.length-1];
      if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus();}
      else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus();}
    });
    f.addEventListener('reset',()=>{
      state.activeLetterCaseIds[kind]=null;
      queueMicrotask(()=>renderLetterCases(kind));
    });
    f.addEventListener('input',()=>{
      if(state.activeLetterCaseIds[kind]&&el(cfg.status))
        el(cfg.status).textContent='Unsaved edits · Save case or download';
    });
    renderLetterCases(kind);
  }

  // Graduated ED Plus document fields and preview.
  function graduatedFields(){
    const f=el('graduatedLetterForm');
    return {documentNo:f.elements.documentNo.value,issueDate:f.elements.issueDate.value,
      fullName:f.elements.fullName.value,birthDate:f.elements.birthDate.value,
      nationalityThai:f.elements.nationalityThai.value,passportNo:f.elements.passportNo.value,
      majorThai:f.elements.majorThai.value,facultyThai:f.elements.facultyThai.value,
      degreeLevel:f.elements.degreeLevel.value,
      signatory:f.elements.signatory.value};
  }
  function refreshGraduatedReferences(){
    const majors=el('gradMajorSuggestions'),faculties=el('gradFacultySuggestions'),
          nationalities=el('gradNationalitySuggestions');
    if(!majors||!faculties||!nationalities)return;
    majors.replaceChildren();faculties.replaceChildren();nationalities.replaceChildren();
    const majorSeen=new Set(),facultySeen=new Set(),natSeen=new Set();
    const option=(parent,value,label)=>{
      const elOption=document.createElement('option');
      elOption.value=value;
      if(label)elOption.label=label;
      parent.append(elOption);
    };
    for(const p of state.programs){
      if(p.programThai&&!majorSeen.has(p.programThai)){
        option(majors,p.programThai,[p.programEnglish,p.facultyThai].filter(Boolean).join(' · '));
        majorSeen.add(p.programThai);
      }
      if(p.facultyThai&&!facultySeen.has(p.facultyThai)){
        option(faculties,p.facultyThai,p.facultyEnglish||'');
        facultySeen.add(p.facultyThai);
      }
    }
    for(const n of state.nationalities){
      const thai=n.nationalityThai||n.thai;
      if(thai&&!natSeen.has(thai)){
        option(nationalities,thai,n.english||'');
        natSeen.add(thai);
      }
    }
  }
  function graduatedProgramMatch(value){
    const q=String(value||'').trim().toLowerCase();
    return state.programs.find(p=>
      String(p.programThai||'').trim().toLowerCase()===q||
      String(p.programEnglish||'').trim().toLowerCase()===q);
  }
  function updateGraduatedPreview(){
    const form=el('graduatedLetterForm');if(!form)return;
    const f=graduatedFields();
    const set=(id,value)=>{const node=el(id);if(node)node.textContent=value;};
    const v=window.BUICGraduatedLetter;
    let age='—',issue='—',birth='—';
    try{if(f.issueDate)issue=v.thaiDate(f.issueDate)}catch(_){}
    try{if(f.birthDate)birth=v.thaiDate(f.birthDate)}catch(_){}
    try{if(f.birthDate&&f.issueDate)age=String(v.ageAt(f.birthDate,f.issueDate))}catch(_){}
    el('gradAge').value=age;
    const year=f.issueDate?String(Number(f.issueDate.slice(0,4))+543):'—';
    const no=String(f.documentNo||'').trim().replace(/^(?:ที่\s*)?มกท\/ศนช\.\s*/,'')
      .replace(/\/\d{4}$/,'');
    set('gradPreviewNumber',no?no+'/'+year:'—');
    set('gradPreviewIssueDate',issue);
    set('gradPreviewName',String(f.fullName||'').toUpperCase()||'—');
    set('gradPreviewAge',age);
    set('gradPreviewNationality',f.nationalityThai||'—');
    set('gradPreviewPassport',String(f.passportNo||'').toUpperCase()||'—');
    set('gradPreviewBirthDate',birth);
    set('gradPreviewMajor',f.majorThai
      ?(/^สาขาวิชา/.test(f.majorThai.trim())?'':'สาขาวิชา')+f.majorThai.trim():'สาขาวิชา—');
    set('gradPreviewFaculty',f.facultyThai||'—');
    set('gradPreviewDegree',f.degreeLevel==='master'?'โท':'ตรี');
    set('gradPreviewYears',f.degreeLevel==='master'?'2':'4');
    el('gradSignaturePreview').innerHTML=signatoryPreview(f.signatory);
  }
  function bindGraduatedLetter(){
    const f=el('graduatedLetterForm');if(!f)return;
    refreshGraduatedReferences();
    f.elements.issueDate.value=todayIso();
    f.elements.signatory.innerHTML=signatoryOptions(state.settings.signatory);
    f.elements.signatory.value=normalizeSignatoryKey(state.settings.signatory);
    const syncProgram=()=>{
      const item=graduatedProgramMatch(f.elements.majorThai.value);
      if(!item)return;
      f.elements.majorThai.value=item.programThai;
      if(item.facultyThai)f.elements.facultyThai.value=item.facultyThai;
      if(item.degreeLevel==='master')f.elements.degreeLevel.value='master';
      else if(item.degreeLevel==='bachelor')f.elements.degreeLevel.value='bachelor';
      updateGraduatedPreview();
    };
    f.elements.majorThai.addEventListener('change',syncProgram);
    f.elements.majorThai.addEventListener('blur',syncProgram);
    f.addEventListener('input',updateGraduatedPreview);
    f.addEventListener('change',updateGraduatedPreview);
    f.addEventListener('reset',()=>{
      queueMicrotask(()=>{
        f.elements.issueDate.value=todayIso();
        f.elements.signatory.value=normalizeSignatoryKey(state.settings.signatory);
        updateGraduatedPreview();
      });
    });
    el('gradFillTest').addEventListener('click',()=>{
      state.activeLetterCaseIds.graduated=null; // A test case cannot overwrite a saved case.
      const sample={documentNo:'9999',issueDate:todayIso(),fullName:'MR. EXAMPLE STUDENT',
        birthDate:'2000-10-25',nationalityThai:'เมียนมา',passportNo:'TEST123456',
        majorThai:'สาขาวิชาบริหารธุรกิจ',facultyThai:'วิทยาลัยนานาชาติ',
        degreeLevel:'bachelor',signatory:normalizeSignatoryKey(state.settings.signatory)};
      for(const [name,value] of Object.entries(sample))f.elements[name].value=value;
      updateGraduatedPreview();
      renderLetterCases('graduated');
      toast('Graduated test case filled','Synthetic information only; no student record saved.');
    });
    f.addEventListener('submit',async event=>{
      event.preventDefault();
      if(!f.reportValidity())return;
      const button=el('gradGenerate'),old=button.textContent;
      button.disabled=true;button.textContent='Generating ED Plus letter…';
      setLetterCaseBusy('graduated',true);
      try{
        syncProgram();
        const fields=graduatedFields();
        const valid=window.BUICGraduatedLetter.validate(fields);
        const blob=await window.BUICGraduatedLetter.create(fields);
        const filename=window.BUICGraduatedLetter.filename(fields);
        downloadBlob(blob,filename);
        const savedCase=await saveLetterCase('graduated',{generatedAt:new Date().toISOString(),silent:true});
        state.batches.unshift({
          id:uid('graduated'),createdAt:new Date().toISOString(),issueDate:fields.issueDate,
          documentNumbers:['มกท/ศนช. '+valid.rawNumber+'/'+valid.issueYear],
          students:[{documentNo:valid.rawNumber,fullName:valid.fullName}],
          count:1,outputType:'graduated_edplus',signatory:fields.signatory,filename,
          letterCaseId:savedCase?.id||null
        });
        persist();renderBatchHistory();
        if(savedCase)closeModal('graduatedLetterModal',true);
        toast('Graduated letter created','DOCX downloaded. Check the final Word layout before use.');
      }catch(err){toast('Cannot generate Graduated letter',err.message||String(err),true)}
      finally{setLetterCaseBusy('graduated',false);button.disabled=false;button.textContent=old}
    });
    updateGraduatedPreview();
  }


  // Criminal Record document fields and preview.
  function criminalFields(){
    const f=el('criminalLetterForm');
    return {documentNo:f.elements.documentNo.value,
      issueDate:f.elements.issueDate.value,policePlace:f.elements.policePlace.value,
      fullName:f.elements.fullName.value,countryFullThai:f.elements.countryFullThai.value,
      passportNo:f.elements.passportNo.value,nationalityThai:f.elements.nationalityThai.value,
      degreeLevel:f.elements.degreeLevel.value,majorThai:f.elements.majorThai.value,
      facultyThai:f.elements.facultyThai.value,signatory:f.elements.signatory.value};
  }
  function refreshCriminalReferences(){
    const countries=el('criminalCountrySuggestions'),
      nationalities=el('criminalNationalitySuggestions'),
      majors=el('criminalMajorSuggestions'),faculties=el('criminalFacultySuggestions');
    if(!countries||!nationalities||!majors||!faculties)return;
    for(const root of [countries,nationalities,majors,faculties])root.replaceChildren();
    const add=(element,value,label,seen)=>{
      if(!value||seen.has(value))return;
      seen.add(value);
      const row=document.createElement('option');
      row.value=value;if(label)row.label=label;
      element.append(row);
    };
    const countrySeen=new Set(),nationalitySeen=new Set(),
      majorSeen=new Set(),facultySeen=new Set();
    for(const n of state.nationalities){
      const full=n.countryOfficialThai||n.countryThai||n.thai;
      const nationality=n.nationalityThai||n.thai;
      add(countries,full,n.english||'',countrySeen);
      add(nationalities,nationality,n.english||'',nationalitySeen);
    }
    for(const p of state.programs){
      add(majors,p.programThai,
        [p.programEnglish,p.facultyThai].filter(Boolean).join(' · '),majorSeen);
      add(faculties,p.facultyThai,p.facultyEnglish||'',facultySeen);
    }
  }
  function updateCriminalPreview(){
    const f=el('criminalLetterForm');if(!f)return;
    const v=criminalFields();
    const set=(id,value)=>{if(el(id))el(id).textContent=value||'—';};
    const raw=String(v.documentNo||'').trim()
      .replace(/^(?:ที่\s*)?มกท\/ศนช\.\s*/,'').replace(/\/\d{4}$/,'');
    const year=v.issueDate?String(Number(v.issueDate.slice(0,4))+543):'—';
    set('criminalPreviewNo',raw?raw+'/'+year:'—');
    let date='—';
    try{if(v.issueDate)date=BUICCriminalRecord.thaiDate(v.issueDate)}catch(_){}
    set('criminalPreviewDate',date);
    set('criminalPreviewPlace',v.policePlace);
    set('criminalPreviewName',v.fullName.toUpperCase());
    set('criminalPreviewNameAgain',v.fullName.toUpperCase());
    set('criminalPreviewCountry',v.countryFullThai);
    set('criminalPreviewPassport',v.passportNo.toUpperCase());
    set('criminalPreviewNationality',v.nationalityThai);
    set('criminalPreviewDegree',({bachelor:'ปริญญาตรี',master:'ปริญญาโท',
      doctoral:'ปริญญาเอก'})[v.degreeLevel]||'—');
    set('criminalPreviewMajor',v.majorThai);
    set('criminalPreviewFaculty',v.facultyThai);
    el('criminalSignaturePreview').innerHTML=signatoryPreview(v.signatory);
  }
  function bindCriminalLetter(){
    const f=el('criminalLetterForm');if(!f)return;
    refreshCriminalReferences();
    f.elements.issueDate.value=todayIso();
    f.elements.signatory.innerHTML=signatoryOptions(state.settings.signatory);
    f.elements.signatory.value=normalizeSignatoryKey(state.settings.signatory);
    const linkedCountry=()=>{
      const nation=String(f.elements.nationalityThai.value).trim();
      const item=state.nationalities.find(n=>
        [n.nationalityThai,n.thai,n.english].filter(Boolean)
          .some(t=>String(t).toLowerCase()===nation.toLowerCase()));
      if(!item)return;
      const field=f.elements.countryFullThai;
      const suggested=item.countryOfficialThai||item.countryThai||item.thai;
      if(!field.value.trim()||field.dataset.autoFromNationality===field.value){
        field.value=suggested;
        field.dataset.autoFromNationality=suggested;
      }
      updateCriminalPreview();
    };
    f.elements.nationalityThai.addEventListener('change',linkedCountry);
    f.elements.nationalityThai.addEventListener('blur',linkedCountry);
    f.elements.majorThai.addEventListener('change',()=>{
      const value=String(f.elements.majorThai.value).trim();
      const item=state.programs.find(p=>[p.programThai,p.programEnglish]
        .some(x=>String(x||'').toLowerCase()===value.toLowerCase()));
      if(!item)return;
      f.elements.majorThai.value=item.programThai;
      if(item.facultyThai)f.elements.facultyThai.value=item.facultyThai;
      if(['bachelor','master','doctoral'].includes(item.degreeLevel))
        f.elements.degreeLevel.value=item.degreeLevel;
      updateCriminalPreview();
    });
    f.addEventListener('input',updateCriminalPreview);
    f.addEventListener('change',updateCriminalPreview);
    f.addEventListener('reset',()=>{
      queueMicrotask(()=>{
        f.elements.issueDate.value=todayIso();
        f.elements.signatory.value=normalizeSignatoryKey(state.settings.signatory);
        f.elements.countryFullThai.dataset.autoFromNationality='';
        updateCriminalPreview();
      });
    });
    el('criminalFillTest').addEventListener('click',()=>{
      state.activeLetterCaseIds.criminal=null; // A test case cannot overwrite a saved case.
      const sample={documentNo:'9999',issueDate:todayIso(),
        policePlace:'ศูนย์พิสูจน์หลักฐาน 1',fullName:'MR. EXAMPLE STUDENT',
        countryFullThai:'สาธารณรัฐแห่งสหภาพเมียนมา',passportNo:'TEST123456',
        nationalityThai:'เมียนมา',degreeLevel:'master',
        majorThai:'สาขาวิชาการสื่อสารสากล (หลักสูตรนานาชาติ)',
        facultyThai:'คณะนิเทศศาสตร์',
        signatory:normalizeSignatoryKey(state.settings.signatory)};
      for(const [k,v] of Object.entries(sample))f.elements[k].value=v;
      updateCriminalPreview();
      renderLetterCases('criminal');
      toast('Criminal Record test case filled','Synthetic values only; no student record was saved.');
    });
    f.addEventListener('submit',async event=>{
      event.preventDefault();
      if(!f.reportValidity())return;
      const button=el('criminalGenerate'),old=button.textContent;
      button.disabled=true;button.textContent='Generating Word letter…';
      setLetterCaseBusy('criminal',true);
      try{
        const fields=criminalFields();
        const data=BUICCriminalRecord.validate(fields);
        const blob=await BUICCriminalRecord.create(fields);
        const filename=BUICCriminalRecord.filename(fields);
        downloadBlob(blob,filename);
        const savedCase=await saveLetterCase('criminal',{generatedAt:new Date().toISOString(),silent:true});
        state.batches.unshift({
          id:uid('criminal'),createdAt:new Date().toISOString(),issueDate:fields.issueDate,
          documentNumbers:['มกท/ศนช. '+data.number+'/'+data.year],
          students:[{documentNo:data.number,fullName:data.fullName}],
          count:1,outputType:'criminal_record',signatory:fields.signatory,filename,
          letterCaseId:savedCase?.id||null
        });
        persist();renderBatchHistory();
        if(savedCase)closeModal('criminalLetterModal',true);
        toast('Criminal Record letter created','DOCX downloaded. Verify the police office and Word layout before signing.');
      }catch(err){toast('Cannot generate Criminal Record letter',err.message||String(err),true)}
      finally{setLetterCaseBusy('criminal',false);button.disabled=false;button.textContent=old}
    });
    updateCriminalPreview();
  }

  // Cancellation document fields and preview.
  function getCancelLetterFields(){
    const form=el('cancelLetterForm');
    return {
      documentNo:form.elements.documentNo.value,issueDate:form.elements.issueDate.value,
      reason:form.elements.reason.value,otherReason:form.elements.otherReason.value,fullName:form.elements.fullName.value,
      nationalityThai:form.elements.nationalityThai.value,passportNo:form.elements.passportNo.value,
      studentId:form.elements.studentId.value,
      cancelDate:form.elements.cancelDate.value,
      signatory:signatoryProfile(form.elements.signatory.value)
    };
  }
  function updateCancelPreview(){
    const form=el('cancelLetterForm');
    if(!form)return;
    const v=getCancelLetterFields();
    const set=(id,value)=>{if(el(id))el(id).textContent=value;};
    const thaiOr=(date,fallback)=>{if(!date)return fallback;
      try{return BUICCancelLetter.thaiDate(date)}catch(_){return fallback}};
    const num=String(v.documentNo||'').trim();
    const base=num.replace(/^(?:ที่\s*)?มกท\/ศนช\.\s*/,'').trim();
    const year=v.issueDate?String(Number(v.issueDate.slice(0,4))+543):'—';
    set('cancelPreviewNo',base?'มกท/ศนช. '+(/\/\d{4}$/.test(base)?base:base+'/'+year):'มกท/ศนช. —');
    set('cancelPreviewDate',thaiOr(v.issueDate,'วันที่เอกสาร'));
    set('cancelPreviewReason',v.reason==='others' ? (v.otherReason.trim()||'ระบุเหตุผลอื่น…') : (v.reason||'…'));
    set('cancelPreviewName',String(v.fullName||'').trim().toUpperCase()||'—');
    set('cancelPreviewNationality',String(v.nationalityThai||'').trim()||'—');
    set('cancelPreviewPassport',String(v.passportNo||'').trim().toUpperCase()||'—');
    set('cancelPreviewExpected',thaiOr(v.cancelDate,'—'));
    el('cancelSignaturePreview').innerHTML=signatoryPreview(form.elements.signatory.value);
  }
  function updateCancelReasonField(){
    const custom=el('cancelOtherReasonWrap'),other=el('cancelOtherReason');
    if(!custom||!other)return;
    const selected=el('cancelReason')?.value==='others';
    custom.hidden=!selected;
    other.required=selected;
  }
  function cancelNationalityMatches(search,items=state.nationalities){
    const q=nationalitySearchKey(search);
    if(!q)return [];
    const editDistance=(a,b)=>{
      if(Math.abs(a.length-b.length)>2)return 3;
      let p=Array.from({length:b.length+1},(_,i)=>i);
      for(let i=1;i<=a.length;i++){
        const cur=[i];
        for(let j=1;j<=b.length;j++)
          cur[j]=Math.min(cur[j-1]+1,p[j]+1,p[j-1]+Number(a[i-1]!==b[j-1]));
        p=cur;
      }
      return p[b.length];
    };
    const options=items.map(item=>{
      const hay=[item.english,item.thai,item.countryThai,item.countryEnglish,
        item.nationalityThai,item.nationalityEnglish,...(item.aliases||[]),
        ...(EXTRA_NATIONALITY_TERMS[item.english]||[])].map(nationalitySearchKey).filter(Boolean);
      let score=99;
      if(hay.some(t=>t===q))score=0;
      else if(hay.some(t=>t.startsWith(q)))score=1;
      else if(nationalityMatches(item,search))score=2;
      else if(q.length>=4 && hay.some(t=>editDistance(t,q)<=1))score=3;
      else if(q.length>=6 && hay.some(t=>editDistance(t,q)<=2))score=4;
      return {item,score};
    }).filter(x=>x.score<99).sort((a,b)=>a.score-b.score||a.item.english.localeCompare(b.item.english));
    return options.slice(0,8).map(x=>x.item);
  }
  function bindCancelNationalityAutocomplete(){
    const input=el('cancelNationality'),popup=el('cancelNationalitySuggestions');
    if(!input||!popup)return;
    let candidates=[],active=-1;
    function hide(){
      popup.hidden=true;popup.replaceChildren();candidates=[];active=-1;
      input.setAttribute('aria-expanded','false');input.removeAttribute('aria-activedescendant');
    }
    function choose(index){
      const row=candidates[index];if(!row)return;
      input.value=row.thai||row.nationalityThai;
      input.dispatchEvent(new Event('input',{bubbles:true}));
      hide();input.focus();
    }
    function redraw(){
      const q=input.value.trim();
      candidates=cancelNationalityMatches(q);
      popup.replaceChildren();active=-1;
      if(!q||!candidates.length){hide();return;}
      for(const [i,item] of candidates.entries()){
        const button=document.createElement('button');
        button.type='button';button.className='cancel-nat-option';
        button.id='cancel-nat-opt-'+i;
        button.setAttribute('role','option');
        button.setAttribute('aria-selected','false');
        const thai=document.createElement('strong');thai.textContent=item.thai||item.nationalityThai;
        const en=document.createElement('span');en.textContent=[item.english,item.countryThai].filter(Boolean).join(' · ');
        button.append(thai,en);
        button.addEventListener('pointerdown',e=>e.preventDefault());
        button.addEventListener('click',()=>choose(i));
        popup.append(button);
      }
      popup.hidden=false;input.setAttribute('aria-expanded','true');
    }
    function move(direction){
      if(popup.hidden)redraw();
      if(!candidates.length)return;
      active=(active+direction+candidates.length)%candidates.length;
      popup.querySelectorAll('[role="option"]').forEach((node,i)=>{
        const selected=i===active;
        node.classList.toggle('active',selected);
        node.setAttribute('aria-selected',String(selected));
        if(selected)node.scrollIntoView({block:'nearest'});
      });
      input.setAttribute('aria-activedescendant','cancel-nat-opt-'+active);
    }
    input.addEventListener('input',redraw);
    input.addEventListener('focus',()=>{if(input.value.trim())redraw()});
    input.addEventListener('keydown',e=>{
      if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();move(e.key==='ArrowDown'?1:-1)}
      else if(e.key==='Enter'&&!popup.hidden){e.preventDefault();choose(active>=0?active:0)}
      else if(e.key==='Escape')hide();
    });
    input.addEventListener('blur',()=>setTimeout(hide,140));
    document.addEventListener('pointerdown',e=>{
      if(!input.contains(e.target)&&!popup.contains(e.target))hide();
    });
  }
  function bindCancelLetter(){
    const form=el('cancelLetterForm');
    if(!form)return;
    form.elements.signatory.innerHTML=signatoryOptions(state.settings.signatory);
    form.elements.issueDate.value=todayIso();
    el('cancelTestCase').addEventListener('click',()=>{
      state.activeLetterCaseIds.cancel=null; // A test case cannot overwrite a saved case.
      // Synthetic values for layout checks. Do not save or submit them.
      const date=new Date();
      date.setDate(date.getDate()+7);
      const iso=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),
                     String(d.getDate()).padStart(2,'0')].join('-');
      const sample={documentNo:'9999',issueDate:todayIso(),
        reason:'สำเร็จการศึกษา',otherReason:'',
        fullName:'MR. EXAMPLE STUDENT',nationalityThai:'เมียนมา',
        passportNo:'TEST123456',studentId:'0000000000',
        cancelDate:iso(date),signatory:state.settings.signatory};
      for(const [key,value] of Object.entries(sample))form.elements[key].value=value;
      const popup=el('cancelNationalitySuggestions');
      popup.hidden=true;popup.replaceChildren();
      updateCancelReasonField();
      updateCancelPreview();
      renderLetterCases('cancel');
      toast('Test case filled','Sample details ready. No student record was saved.');
    });
    bindCancelNationalityAutocomplete();
    updateCancelReasonField();
    form.elements.reason.addEventListener('change',updateCancelReasonField);
    form.addEventListener('input',updateCancelPreview);
    form.addEventListener('change',updateCancelPreview);
    for(const key of ['fullName','passportNo']){
      form.elements[key].addEventListener('blur',()=>{
        form.elements[key].value=form.elements[key].value.toUpperCase().trim();
        updateCancelPreview();
      });
    }
    form.addEventListener('reset',()=>{
      queueMicrotask(()=>{
        form.elements.issueDate.value=todayIso();
        form.elements.signatory.value=state.settings.signatory;
        updateCancelReasonField();
        el('cancelNationalitySuggestions').hidden=true;
        updateCancelPreview();
      });
    });
    form.addEventListener('submit',async event=>{
      event.preventDefault();
      if(!form.reportValidity())return;
      const button=el('cancelGenerate'),old=button.textContent;
      button.disabled=true;button.textContent='Generating Word letter…';
      setLetterCaseBusy('cancel',true);
      try{
        const fields=getCancelLetterFields();
        const valid=BUICCancelLetter.validate(fields);
        const blob=await BUICCancelLetter.create(fields);
        const filename=BUICCancelLetter.filename(fields);
        downloadBlob(blob,filename);
        const savedCase=await saveLetterCase('cancel',{generatedAt:new Date().toISOString(),silent:true});
        state.batches.unshift({
          id:uid('cancel'),createdAt:new Date().toISOString(),issueDate:fields.issueDate,
          documentNumbers:[valid.documentNo],
          students:[{documentNo:valid.documentNo,studentId:valid.studentId,fullName:valid.fullName}],
          count:1,signatory:form.elements.signatory.value,
          outputType:'cancel_letter',reason:valid.reason,cancelDate:fields.cancelDate,filename,
          letterCaseId:savedCase?.id||null
        });
        persist();renderBatchHistory();
        if(savedCase)closeModal('cancelLetterModal',true);
        toast('Cancellation letter created','DOCX downloaded. Review and sign before submitting to Immigration.');
      }catch(err){toast('Cannot generate cancellation letter',err.message||String(err),true)}
      finally{setLetterCaseBusy('cancel',false);button.disabled=false;button.textContent=old}
    });
    updateCancelPreview();
  }

  function toast(title, message, isError = false) {
    const node = document.createElement('div');
    node.className = 'toast';
    node.innerHTML = `<div><strong>${escapeHtml(title)}</strong><span>${escapeHtml(message)}</span></div><button aria-label="Close">×</button>`;
    if (isError) node.style.background = '#552828';
    node.querySelector('button').addEventListener('click', () => node.remove());
    el('toastStack').appendChild(node);
    setTimeout(() => node.remove(), 5000);
  }

  function bindEvents() {
    document.querySelectorAll('.nav-item').forEach((item) => item.addEventListener('click',
      () => switchView(item.dataset.view, item.dataset.caseCategory || state.activeCategory, item.dataset.placeholder || '')));
    el('menuToggle')?.addEventListener('click', () => el('sidebar').classList.toggle('open'));
    el('addStudentBtn').addEventListener('click',()=>{
      if(el('customView')?.classList.contains('active')){window.BUICCustomLetters?.newCase();return;}
      const kind=LETTER_CASES[state.activeCategory]?state.activeCategory:null;
      if(kind)openNewLetterCase(kind);
      else openNewStudentForm();
    });
    el('draftsBtn').addEventListener('click',()=>{
      renderDraftsModal();openModal('draftsModal');
    });
    el('newFromDraftsBtn').addEventListener('click',()=>{
      closeModal('draftsModal');
      if(LETTER_CASES[state.activeCategory])openNewLetterCase(state.activeCategory);else openNewStudentForm();
    });
    el('saveStudentDraftBtn').addEventListener('click',saveStudentDraft);
    el('draftsList').addEventListener('click',event=>{
      const edit=event.target.closest('[data-draft-open]');
      if(edit){openDraft(edit.dataset.draftOpen);return;}
      const remove=event.target.closest('[data-draft-delete]');
      if(!remove)return;
      const draft=state.drafts.find(item=>item.id===remove.dataset.draftDelete);
      if(!draft)return;
      const name=String(draft.values.fullName||'').trim()||'this draft';
      if(!confirm('Delete draft "'+name+'"? No active student case will be removed.'))return;
      state.drafts=state.drafts.filter(item=>item.id!==draft.id);
      if(state.activeDraftId===draft.id)state.activeDraftId=null;
      persist();renderDraftsModal();
      toast('Draft deleted','Only the selected local draft was removed.');
    });
    bindSettingsTabs();
    el('addTesterBtn')?.addEventListener('click',addTesterCase);
    el('openHistoryFromSettings').addEventListener('click', () => switchView('batches'));
    el('openProgramsFromSettings').addEventListener('click', () => switchView('programs'));

    el('backupBtn').addEventListener('click', () => exportBackup().catch((err) => toast('Backup failed', err.message || String(err), true)));
    el('restoreBtn').addEventListener('click', () => el('restoreFileInput').click());
    el('restoreFileInput').addEventListener('change', (event) => restoreBackupFile(event.target.files?.[0]));

    el('letter16TemplateInput').addEventListener('change', (event) => {
      importTemplate('letter16', event.target.files?.[0]).finally(() => { event.target.value = ''; });
    });
    el('letter76TemplateInput').addEventListener('change', (event) => {
      importTemplate('letter76', event.target.files?.[0]).finally(() => { event.target.value = ''; });
    });
    el('studentListTemplateInput').addEventListener('change', (event) => {
      importTemplate('studentList', event.target.files?.[0]).finally(() => { event.target.value = ''; });
    });
    el('exchangeTemplateInput').addEventListener('change', (event) => {
      importTemplate('exchange', event.target.files?.[0]).finally(() => { event.target.value = ''; });
    });
    el('transferTemplateInput').addEventListener('change', (event) => {
      importTemplate('transfer', event.target.files?.[0]).finally(() => { event.target.value = ''; });
    });
    el('nonOTemplateInput').addEventListener('change', (event) => {
      importTemplate('non_o', event.target.files?.[0]).finally(() => { event.target.value = ''; });
    });

    el('searchInput').addEventListener('input', (e) => { state.search = e.target.value; renderCaseList(); });
    el('caseLabelFilter')?.addEventListener('change', e => { state.activeLabelId=e.target.value;renderCaseList(); });
    el('groupCasesToggle')?.addEventListener('change', e => { state.groupByLabel=e.target.checked;renderCaseList(); });
    bindCaseLabelSettings();
    el('selectAll').addEventListener('click', () => {
      const items=filteredCases();
      const allSelected=items.length>0 && items.every(item=>state.selected.has(item.id));
      items.forEach(item=>allSelected?state.selected.delete(item.id):state.selected.add(item.id));
      renderCaseList();
      renderSelectionBar();
    });
    el('clearSelectionBtn').addEventListener('click', () => { state.selected.clear(); renderCaseList(); renderSelectionBar(); });
    el('deleteSelectedBtn').addEventListener('click', deleteSelectedCases);
    el('editGroupAssignBtn').addEventListener('click',openGroupAssignmentModal);
    el('saveGroupAssignBtn').addEventListener('click',saveGroupAssignment);
    el('departmentTableBtn').addEventListener('click', () => { renderDepartmentModal(); openModal('departmentModal'); });
    el('departmentModalBody').addEventListener('input', updateDepartmentEdit);
    el('departmentModalBody').addEventListener('focusout', formatDepartmentName);
    el('copyDepartmentBtn').addEventListener('click', copyDepartmentTable);
    el('downloadDepartmentBtn').addEventListener('click', downloadDepartmentExcel);
    el('prepareBatchBtn').addEventListener('click', () => { renderBatchModal(); openModal('batchModal'); });
    el('generateBatchBtn').addEventListener('click', generateBatch);
    el('generateListBtn').addEventListener('click', generateStudentList);
    el('generateIndividualBtn').addEventListener('click', generateIndividual);
    bindCancelLetter();
    bindGraduatedLetter();
    bindCriminalLetter();
    for(const kind of Object.keys(LETTER_CASES))bindLetterCaseControls(kind);

    el('drawerBackdrop').addEventListener('click', closeDrawer);
    el('closeDrawerBtn').addEventListener('click', closeDrawer);
    el('editStudentBtn').addEventListener('click', () => { state.editing = true; renderDrawer(); });
    el('saveStudentBtn').addEventListener('click', saveDrawerChanges);
    el('printIndividualBtn').addEventListener('click', () => { renderIndividualModal(); openModal('individualModal'); });
    el('deleteStudentBtn').addEventListener('click', () => {
      const item = getActiveCase();
      if (!item) return;
      if (!confirm(`Delete ${item.fullName || 'this case'} from the local workspace?`)) return;
      state.cases = state.cases.filter((c) => c.id !== item.id);
      state.selected.delete(item.id);
      persist();
      closeDrawer();
      renderWorkspace();
      toast('Case deleted', 'The local case was removed.');
    });

    document.querySelectorAll('.modal-close').forEach((btn) => btn.addEventListener('click', () => closeModal(btn.dataset.close)));
    el('modalBackdrop').addEventListener('click', () => {
      closeModal('studentModal');
      closeModal('draftsModal');
      closeModal('batchModal');
      closeModal('individualModal');
      closeModal('departmentModal');
      closeModal('groupAssignModal');
      closeModal('cancelLetterModal');
      closeModal('graduatedLetterModal');
      closeModal('criminalLetterModal');
    });
    el('studentForm').addEventListener('submit', (e) => {
      e.preventDefault();
      void addStudentFromForm(e.currentTarget);
    });
    window.addEventListener('buic-student-memory-selected',e=>{
      if(el('batchEditView')?.classList.contains('active'))return;
      if(el('customView')?.classList.contains('active')){window.BUICCustomLetters?.useRemembered(e.detail);return;}
      applyRememberedStudentToEntry(e.detail);
    });
    el('programSearch').addEventListener('input', renderProgramTable);
    el('refreshHubReferencesBtn')?.addEventListener('click', () => { void syncHubReferences(true); });
    el('signatoryInput').addEventListener('change', (e) => {
      state.settings.signatory = normalizeSignatoryKey(e.target.value);
      el('settingsSignaturePreview').innerHTML = signatoryPreview(state.settings.signatory);
      persist();
      toast('Setting saved', 'Default signatory updated.');
    });
    bindListColumnSettings();
    el('savedUniversitiesList').addEventListener('click', event => {
      const button = event.target.closest('[data-remove-university]');
      if (!button) return;
      const index = Number(button.dataset.removeUniversity);
      const names = normalizeExchangeUniversities(state.settings.exchangeUniversities);
      if (!Number.isInteger(index) || index < 0 || index >= names.length) return;
      names.splice(index, 1);
      state.settings.exchangeUniversities = names;
      persist();
      renderSavedUniversities();
      showPartnerUniversitySuggestions();
    });
    el('clearSavedUniversitiesBtn').addEventListener('click', () => {
      if (!confirm('Clear all remembered school and university suggestions?')) return;
      state.settings.exchangeUniversities = [];
      persist();
      renderSavedUniversities();
      showPartnerUniversitySuggestions();
    });
    el('newStudentPrefixesInput')?.addEventListener('change', (e) => {
      const cleaned = cleanNewStudentPrefixes(e.target.value);
      if (!cleaned) {
        e.target.value = state.settings.newStudentPrefixes;
        toast('Prefixes not changed', 'Enter at least one numeric prefix, separated by commas.', true);
        return;
      }
      state.settings.newStudentPrefixes = cleaned;
      e.target.value = cleaned;
      persist();
      toast('Setting saved', `New-student prefixes: ${cleaned}`);
    });
  }

  async function boot() {
    try {
      await loadReferenceData();
      await loadLocalState();
      await refreshTemplateStatus();
      ensureNationalityDatalist();
      el('partnerCountrySuggestions').innerHTML = countryOptions();
      showPartnerUniversitySuggestions();

      el('signatoryInput').innerHTML = signatoryOptions(state.settings.signatory);
      el('signatoryInput').value = state.settings.signatory;
      el('settingsSignaturePreview').innerHTML = signatoryPreview(state.settings.signatory);
      if (el('newStudentPrefixesInput')) el('newStudentPrefixesInput').value = state.settings.newStudentPrefixes;
      renderListColumnSettings();
      renderCaseLabelSettings();
      renderSavedUniversities();
      renderDraftsButton();

      bindEvents();
      renderWorkspace();
      renderProgramTable();
      renderBatchHistory();

      // Check the public reference API only after local workspace loading has completed.
      // Never send cases, student identifiers or imported templates to the Hub.
      void syncHubReferences(true);
      setInterval(() => {
        if (document.visibilityState === 'visible') void syncHubReferences();
      }, 5 * 60 * 1000);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') void syncHubReferences();
      });

      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.register('./sw.js').catch((err) => console.warn('Service worker registration failed', err));
      }
    } catch (err) {
      console.error(err);
      document.body.innerHTML = `<div style="padding:40px;font-family:system-ui"><h2>Workspace could not start</h2><p>${escapeHtml(err.message || String(err))}</p><p>Please refresh the page. If the problem continues, send a screenshot of this message.</p></div>`;
    }
  }

  window.BUICCustomLetterBridge=Object.freeze({
    getContext:()=>({students:structuredClone(state.cases),programs:structuredClone(state.programs),nationalities:structuredClone(state.nationalities)})
  });
  boot();
})();
