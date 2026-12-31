'use strict';
const $ = (s, r=document) => r.querySelector(s);
const $$ = (s, r=document) => Array.from(r.querySelectorAll(s));
let data = null;
let section = 'dashboard';
let searchTerm = '';
let queue = [];
let queueIndex = 0;
let countdownTimer = null;
let countdownLeft = 0;
let campaignStartedAt = null;
let activeInterval = null;
let simpleMode = localStorage.getItem('simpleMode') !== '0';
const SIMPLE_SECTIONS = ['dashboard','contacts','messages','templates','students','guide'];

const NAV = [
  ['dashboard','لوحة القيادة','نظرة سريعة على شغل المكتب اليوم'],
  ['students','طلاب القبولات','المراحل والمستندات والمتابعة'],
  ['contacts','جهات الاتصال والشرائح','عملاء محتملون وافقوا على التواصل'],
  ['messages','مركز الرسائل','رسائل فردية وجماعية يدوية حتى 300'],
  ['templates','القوالب','إنشاء وتعديل ونسخ ومعاينة'],
  ['groups','مجموعات التواصل','روابط وصلاحيات نشر فقط'],
  ['services','الخدمات والطلبات','خدمات الطالب وطلباتها'],
  ['platforms','المنصات والمحتوى','حسابات وتقويم محتوى'],
  ['team','الفريق','الأعضاء والأدوار والصلاحيات'],
  ['finance','المدفوعات والفواتير','مدفوعات وفواتير وعمولات'],
  ['reports','التقارير','مؤشرات القبولات والإيرادات'],
  ['settings','الإعدادات','بيانات المكتب والنسخ الاحتياطي'],
  ['guide','دليل الاستخدام','شرح عربي خطوة بخطوة']
];
const REGIONS = {
  'الخليج': ['السعودية','الكويت','قطر','الإمارات','عمان','البحرين'],
  'الشام': ['سوريا','لبنان','الأردن','فلسطين'],
  'السودان': ['السودان'],
  'أخرى': ['دولة أخرى']
};
const COUNTRIES = Object.values(REGIONS).flat();
const SPEC_CATS = {
  'طبية وصحية': ['طب بشري','طب أسنان','صيدلة','علاج طبيعي','تمريض','طب بيطري','علوم صحية'],
  'هندسية وتقنية': ['هندسة مدنية','هندسة معمارية','هندسة كهربائية','هندسة ميكانيكية','حاسبات ومعلومات','ذكاء اصطناعي','علوم بيانات','أمن سيبراني','علوم'],
  'إدارية وقانونية': ['تجارة وإدارة أعمال','محاسبة','تسويق','اقتصاد وعلوم سياسية','حقوق'],
  'إنسانية وتربوية': ['آداب ولغات','إعلام','تربية','آثار','سياحة وفنادق'],
  'فنون وتصميم': ['فنون جميلة','فنون تطبيقية','تصميم داخلي'],
  'زراعة وأخرى': ['زراعة','تخصص آخر']
};
const SPECIALIZATIONS = Object.values(SPEC_CATS).flat();
const STAGES = ['استفسار جديد','تم التواصل','مهتم','تجهيز المستندات','تم التقديم','قبول مبدئي','قبول نهائي','دفع وتأكيد','مسجل','مؤجل','غير مهتم'];
const CONSENT = ['وافق على التواصل','لم يوافق بعد','ألغى الاشتراك'];
const PLATFORM_NAMES = ['واتساب','فيسبوك','تليجرام','إنستجرام','تيك توك','إكس','لينكدإن','يوتيوب','سناب شات','بريد إلكتروني','رسائل نصية','أخرى'];

function esc(v){return String(v ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function toast(msg){const t=$('#toast');t.textContent=msg;t.classList.remove('hidden');setTimeout(()=>t.classList.add('hidden'),3200);}
async function api(path, options={}){
  const res = await fetch(path, Object.assign({headers:{'Content-Type':'application/json'}}, options));
  const text = await res.text();
  let body = {};
  try{ body = text ? JSON.parse(text) : {}; }catch(_){ body = {error:text}; }
  if(!res.ok) throw new Error(body.error || 'حدث خطأ');
  return body;
}
async function loadData(){ data = await api('/api/data'); }
function options(list, selected){
  return list.map(v=>`<option value="${esc(v)}" ${String(v)===String(selected||'')?'selected':''}>${esc(v)}</option>`).join('');
}
function fieldHtml(f, item={}){
  const v = item[f.name] ?? f.default ?? '';
  const cls = f.full ? 'full' : '';
  if(f.type==='select') return `<label class="${cls}">${esc(f.label)}<select name="${f.name}">${options(f.options,v)}</select></label>`;
  if(f.type==='textarea') return `<label class="${cls}">${esc(f.label)}<textarea name="${f.name}" placeholder="${esc(f.placeholder||'')}">${esc(v)}</textarea></label>`;
  if(f.type==='checkbox') return `<label class="check ${cls}"><input type="checkbox" name="${f.name}" ${v?'checked':''}> ${esc(f.label)}</label>`;
  return `<label class="${cls}">${esc(f.label)}<input name="${f.name}" type="${f.type||'text'}" value="${esc(v)}" placeholder="${esc(f.placeholder||'')}" ${f.required?'required':''}></label>`;
}
function formValues(form, fields){
  const fd = new FormData(form); const out = {};
  fields.forEach(f=>{
    if(f.type==='checkbox') out[f.name] = fd.has(f.name);
    else if(f.type==='number') out[f.name] = fd.get(f.name)==='' ? '' : Number(fd.get(f.name));
    else out[f.name] = String(fd.get(f.name) || '').trim();
  });
  return out;
}
function openModal(title, bodyHtml){
  $('#modalTitle').textContent = title;
  $('#modalBody').innerHTML = bodyHtml;
  $('#modal').classList.remove('hidden');
}
function closeModal(){ $('#modal').classList.add('hidden'); }
$('#modalClose').addEventListener('click', closeModal);
$('#modal').addEventListener('click', e=>{ if(e.target.id==='modal') closeModal(); });

async function openForm(collection, title, fields, item=null){
  openModal((item?'تعديل ':'إضافة ')+title, `
    <form id="entityForm"><div class="form-grid">${fields.map(f=>fieldHtml(f,item||{})).join('')}</div>
    <div class="actions"><button class="btn primary" type="submit">حفظ</button>
    <button class="btn" type="button" id="cancelForm">إلغاء</button></div></form>`);
  $('#cancelForm').onclick = closeModal;
  $('#entityForm').onsubmit = async e=>{
    e.preventDefault();
    const values = formValues(e.target, fields);
    try{
      if(item) await api('/api/collections/'+collection+'/'+item.id,{method:'PUT',body:JSON.stringify(values)});
      else await api('/api/collections/'+collection,{method:'POST',body:JSON.stringify(values)});
      await loadData(); closeModal(); render(); toast('تم الحفظ');
    }catch(err){ toast(err.message); }
  };
}
async function deleteItem(collection, id){
  if(!confirm('حذف هذا العنصر نهائيًا؟')) return;
  await api('/api/collections/'+collection+'/'+id,{method:'DELETE'});
  await loadData(); render(); toast('تم الحذف');
}
function tableHtml(items, columns, actions){
  if(!items.length) return '<div class="empty">لا توجد بيانات بعد. أضف أول عنصر من الزر بالأعلى.</div>';
  return `<div class="table-wrap"><table><thead><tr>${columns.map(c=>`<th>${esc(c.label)}</th>`).join('')}<th>إجراءات</th></tr></thead>
  <tbody>${items.map(item=>`<tr>${columns.map(c=>`<td>${c.render?c.render(item):esc(item[c.name]||'—')}</td>`).join('')}
  <td><div class="actions">${actions(item)}</div></td></tr>`).join('')}</tbody></table></div>`;
}
function matchesSearch(item){
  if(!searchTerm) return true;
  return JSON.stringify(item).toLowerCase().includes(searchTerm.toLowerCase());
}
function consentBadge(v){
  const cls = v==='وافق على التواصل' ? '' : v==='ألغى الاشتراك' ? 'danger' : 'warn';
  return `<span class="badge ${cls}">${esc(v||'لم يوافق بعد')}</span>`;
}
function docsProgress(text){
  const lines = String(text||'').split('\n').map(s=>s.trim()).filter(Boolean);
  if(!lines.length) return {done:0,total:0,pct:0};
  const done = lines.filter(s=>/^\[x\]/i.test(s)).length;
  return {done,total:lines.length,pct:Math.round(done/lines.length*100)};
}
function money(v){ return Number(v||0).toLocaleString('ar-EG') + ' ' + esc(data.settings.currency||'EGP'); }
function countBy(items, key){
  const out={}; items.forEach(i=>{const k=i[key]||'غير محدد';out[k]=(out[k]||0)+1;});
  return Object.entries(out).sort((a,b)=>b[1]-a[1]);
}
function bars(entries){
  const max=Math.max(1,...entries.map(e=>e[1]));
  if(!entries.length) return '<p class="muted">لا توجد بيانات بعد.</p>';
  return entries.map(([k,v])=>`<div style="margin:12px 0"><div style="display:flex;justify-content:space-between"><strong>${esc(k)}</strong><span>${v}</span></div>
  <div class="progress"><span style="width:${Math.round(v/max*100)}%"></span></div></div>`).join('');
}

const STUDENT_FIELDS = [
  {name:'name',label:'اسم الطالب',required:true},{name:'phone',label:'رقم الهاتف بكود الدولة',placeholder:'2010xxxxxxxx'},
  {name:'email',label:'البريد الإلكتروني',type:'email'},{name:'region',label:'المنطقة',type:'select',options:Object.keys(REGIONS)},
  {name:'country',label:'الدولة',type:'select',options:COUNTRIES},{name:'city',label:'المدينة'},
  {name:'nationality',label:'الجنسية'},{name:'gradYear',label:'سنة التخرج',type:'number'},
  {name:'gpa',label:'المجموع أو المعدل'},{name:'specCategory',label:'فئة التخصص',type:'select',options:Object.keys(SPEC_CATS)},
  {name:'specialization',label:'التخصص',type:'select',options:SPECIALIZATIONS},
  {name:'universityType',label:'نوع الجامعة',type:'select',options:['حكومية','خاصة','أهلية','تكنولوجية','غير محدد']},
  {name:'university',label:'الجامعة المطلوبة'},{name:'alternativeUniversity',label:'جامعة بديلة'},
  {name:'stage',label:'مرحلة القبول',type:'select',options:STAGES},
  {name:'source',label:'مصدر العميل',type:'select',options:['تسجيل اهتمام','واتساب','فيسبوك','إنستجرام','تيك توك','تليجرام','وكيل','إحالة','موقع','أخرى']},
  {name:'consent',label:'موافقة التواصل',type:'select',options:CONSENT},
  {name:'owner',label:'مسؤول المتابعة'},{name:'nextFollow',label:'موعد المتابعة التالية',type:'date'},
  {name:'documents',label:'المستندات (سطر لكل مستند، واكتب [x] قبل المكتمل)',type:'textarea',full:true,
   placeholder:'[x] شهادة الثانوية\n[ ] جواز السفر\n[ ] صورة شخصية'},
  {name:'notes',label:'ملاحظات',type:'textarea',full:true}
];
const CONTACT_FIELDS = [
  {name:'name',label:'الاسم',required:true},{name:'phone',label:'رقم الهاتف بكود الدولة'},
  {name:'email',label:'البريد الإلكتروني',type:'email'},{name:'country',label:'الدولة',type:'select',options:COUNTRIES},
  {name:'segment',label:'الشريحة'},{name:'tags',label:'وسوم مفصولة بفواصل'},
  {name:'source',label:'المصدر'},{name:'consent',label:'موافقة التواصل',type:'select',options:CONSENT},
  {name:'notes',label:'ملاحظات',type:'textarea',full:true}
];
const TEMPLATE_FIELDS = [
  {name:'name',label:'اسم القالب',required:true},
  {name:'category',label:'الفئة',type:'select',options:['ترحيب','تسويق','خدمة','تذكير','قبول','مستندات','دفع','وصول','محتوى','أخرى']},
  {name:'channel',label:'القناة',type:'select',options:PLATFORM_NAMES},
  {name:'dialect',label:'اللهجة',type:'select',options:['عام','خليجي','شامي','سوداني','مصري','إنجليزي']},
  {name:'body',label:'نص القالب',type:'textarea',full:true,placeholder:'استخدم {name} و{specialization} و{university} و{country} و{office}'},
  {name:'active',label:'مفعّل',type:'checkbox'},{name:'favorite',label:'مفضّل',type:'checkbox'}
];
const GROUP_FIELDS = [
  {name:'platform',label:'المنصة',type:'select',options:PLATFORM_NAMES},{name:'name',label:'اسم المجموعة',required:true},
  {name:'link',label:'رابط الدعوة الرسمي'},{name:'role',label:'دورك',type:'select',options:['مدير','مشرف','عضو','متابع','غير عضو']},
  {name:'postingPermission',label:'صلاحية النشر',type:'select',options:['أديرها','عندي إذن واضح','لا يوجد إذن','غير مؤكد']},
  {name:'members',label:'عدد الأعضاء إن عرفته',type:'number'},{name:'category',label:'التصنيف'},
  {name:'notes',label:'ملاحظات',type:'textarea',full:true}
];
const SERVICE_FIELDS = [
  {name:'name',label:'اسم الخدمة',required:true},{name:'price',label:'السعر',type:'number'},
  {name:'currency',label:'العملة'},{name:'active',label:'مفعّلة',type:'checkbox'},
  {name:'notes',label:'ملاحظات',type:'textarea',full:true}
];
const ORDER_FIELDS = [
  {name:'studentName',label:'اسم الطالب',required:true},{name:'serviceName',label:'الخدمة',required:true},
  {name:'stage',label:'الحالة',type:'select',options:['جديد','قيد التنفيذ','بانتظار الطالب','بانتظار مزود','مكتمل','ملغي']},
  {name:'owner',label:'المسؤول'},{name:'dueDate',label:'موعد الاستحقاق',type:'date'},
  {name:'cost',label:'التكلفة',type:'number'},{name:'paid',label:'المدفوع',type:'number'},
  {name:'provider',label:'مزود الخدمة'},{name:'notes',label:'ملاحظات',type:'textarea',full:true}
];
const PLATFORM_FIELDS = [
  {name:'platform',label:'المنصة',type:'select',options:PLATFORM_NAMES},{name:'accountName',label:'اسم الحساب أو الصفحة',required:true},
  {name:'link',label:'الرابط'},{name:'status',label:'حالة الربط',type:'select',options:['غير مربوط','يدوي','قيد الإعداد','مربوط رسميًا','متوقف']},
  {name:'owner',label:'المسؤول'},{name:'notes',label:'ملاحظات',type:'textarea',full:true}
];
const CONTENT_FIELDS = [
  {name:'title',label:'عنوان المحتوى',required:true},{name:'platform',label:'المنصة',type:'select',options:PLATFORM_NAMES},
  {name:'date',label:'تاريخ النشر المخطط',type:'date'},{name:'status',label:'الحالة',type:'select',options:['فكرة','مسودة','جاهز','مجدول','نُشر يدويًا','ملغي']},
  {name:'body',label:'النص',type:'textarea',full:true},{name:'notes',label:'ملاحظات',type:'textarea',full:true}
];
const TEAM_FIELDS = [
  {name:'name',label:'اسم العضو',required:true},{name:'role',label:'الدور',type:'select',options:['مدير','مسؤول قبولات','مسوّق','محاسب','مشاهد']},
  {name:'email',label:'البريد الإلكتروني',type:'email'},{name:'phone',label:'الهاتف'},
  {name:'permissions',label:'الصلاحيات',placeholder:'طلاب، رسائل، تقارير'},{name:'active',label:'نشط',type:'checkbox'}
];
const PAYMENT_FIELDS = [
  {name:'studentName',label:'اسم الطالب',required:true},{name:'amount',label:'المبلغ',type:'number'},
  {name:'date',label:'التاريخ',type:'date'},{name:'method',label:'طريقة الدفع'},
  {name:'purpose',label:'الغرض'},{name:'status',label:'الحالة',type:'select',options:['مدفوع','جزئي','مستحق','متأخر','ملغي']},
  {name:'notes',label:'ملاحظات',type:'textarea',full:true}
];
const INVOICE_FIELDS = [
  {name:'number',label:'رقم الفاتورة',required:true},{name:'studentName',label:'اسم الطالب'},
  {name:'amount',label:'الإجمالي',type:'number'},{name:'paid',label:'المدفوع',type:'number'},
  {name:'date',label:'التاريخ',type:'date'},{name:'dueDate',label:'تاريخ الاستحقاق',type:'date'},
  {name:'status',label:'الحالة',type:'select',options:['مسودة','مرسلة','مدفوعة','جزئية','متأخرة','ملغاة']},
  {name:'items',label:'البنود',type:'textarea',full:true}
];
const COMMISSION_FIELDS = [
  {name:'agentName',label:'اسم الوكيل أو الموظف',required:true},{name:'studentName',label:'اسم الطالب'},
  {name:'amount',label:'قيمة العمولة',type:'number'},{name:'rate',label:'النسبة %',type:'number'},
  {name:'status',label:'الحالة',type:'select',options:['مستحقة','معتمدة','مدفوعة','ملغاة']},
  {name:'date',label:'التاريخ',type:'date'},{name:'notes',label:'ملاحظات',type:'textarea',full:true}
];

function genericSection(collection, title, fields, columns, extra=''){
  const items = (data[collection]||[]).filter(matchesSearch);
  return `${extra}<div class="toolbar"><div class="group"><strong>${items.length} عنصر</strong></div>
  <button class="btn primary" data-add="${collection}">إضافة ${esc(title)}</button></div>
  ${tableHtml(items, columns, item=>`
    <button class="btn small" data-edit="${collection}:${item.id}">تعديل</button>
    <button class="btn small danger" data-delete="${collection}:${item.id}">حذف</button>`)}`;
}
const GENERIC = {
  students:{title:'طالب',fields:STUDENT_FIELDS,columns:[
    {label:'الطالب',render:i=>`<strong>${esc(i.name)}</strong><br><span class="muted">${esc(i.phone||'')}</span>`},
    {label:'الدولة',render:i=>esc((i.region||'')+' / '+(i.country||''))},
    {label:'التخصص',render:i=>esc(i.specialization||'—')},
    {label:'الجامعة',render:i=>esc((i.university||'—')+' ('+(i.universityType||'')+')')},
    {label:'المرحلة',render:i=>`<span class="badge">${esc(i.stage||'—')}</span>`},
    {label:'المستندات',render:i=>{const p=docsProgress(i.documents);return p.total?`${p.done}/${p.total} (${p.pct}%)`:'—';}},
    {label:'المتابعة',name:'nextFollow'},{label:'الموافقة',render:i=>consentBadge(i.consent)}
  ]},
  contacts:{title:'جهة اتصال',fields:CONTACT_FIELDS,columns:[
    {label:'الاسم',render:i=>`<strong>${esc(i.name)}</strong><br><span class="muted">${esc(i.phone||i.email||'')}</span>`},
    {label:'الدولة',name:'country'},{label:'الشريحة',name:'segment'},{label:'الوسوم',name:'tags'},
    {label:'المصدر',name:'source'},{label:'الموافقة',render:i=>consentBadge(i.consent)}
  ]},
  groups:{title:'مجموعة',fields:GROUP_FIELDS,columns:[
    {label:'المنصة',name:'platform'},{label:'المجموعة',render:i=>i.link?`<a href="${esc(i.link)}" target="_blank" rel="noopener">${esc(i.name)}</a>`:esc(i.name)},
    {label:'الدور',name:'role'},{label:'صلاحية النشر',name:'postingPermission'},{label:'الأعضاء',name:'members'},{label:'التصنيف',name:'category'}
  ]},
  team:{title:'عضو فريق',fields:TEAM_FIELDS,columns:[
    {label:'الاسم',name:'name'},{label:'الدور',name:'role'},{label:'البريد',name:'email'},
    {label:'الهاتف',name:'phone'},{label:'الصلاحيات',name:'permissions'},
    {label:'الحالة',render:i=>i.active?'<span class="badge">نشط</span>':'<span class="badge gray">متوقف</span>'}
  ]}
};

function renderDashboard(){
  if(simpleMode){
    const consented=[...data.students,...data.contacts].filter(i=>i.consent==='وافق على التواصل').length;
    return `<section class="card" style="margin-bottom:16px"><h2>ابدأ من هنا</h2>
      <div class="grid three">
        <button class="btn primary" data-go="contacts" style="font-size:20px;padding:22px">1. رفع شيت أرقام</button>
        <button class="btn primary" data-go="messages" style="font-size:20px;padding:22px">2. إرسال فردي</button>
        <button class="btn primary" data-go="messages" style="font-size:20px;padding:22px">3. إرسال جماعي</button>
      </div><p class="muted">دي أهم 3 حاجات. باقي الأقسام موجودة في الوضع المتقدم من الزر فوق.</p></section>
      <div class="grid three">
        <div class="card"><div class="muted">جهات الاتصال</div><div class="stat">${data.contacts.length}</div></div>
        <div class="card"><div class="muted">موافقون على التواصل</div><div class="stat">${consented}</div></div>
        <div class="card"><div class="muted">طلاب القبولات</div><div class="stat">${data.students.length}</div></div>
      </div>`;
  }
  const today = new Date().toISOString().slice(0,10);
  const consented = [...data.students,...data.contacts].filter(i=>i.consent==='وافق على التواصل').length;
  const followToday = data.students.filter(i=>i.nextFollow && i.nextFollow<=today && !['مسجل','غير مهتم'].includes(i.stage));
  const revenue = data.payments.filter(p=>p.status==='مدفوع'||p.status==='جزئي').reduce((s,p)=>s+Number(p.amount||0),0);
  const goal = Number(data.settings.monthlyGoal||0);
  const goalPct = goal ? Math.min(100,Math.round(data.students.length/goal*100)) : 0;
  return `<section class="card" style="margin-bottom:16px">
    <h2>ابدأ من هنا</h2>
    <div class="grid three">
      <button class="btn primary" data-go="contacts" style="font-size:18px;padding:18px">1. رفع شيت أرقام</button>
      <button class="btn primary" data-go="messages" style="font-size:18px;padding:18px">2. إرسال فردي</button>
      <button class="btn primary" data-go="messages" style="font-size:18px;padding:18px">3. إرسال جماعي</button>
    </div>
    <p class="muted">ارفع الأرقام أولًا، بعدين ابعت فردي من أول مركز الرسائل أو جهّز حملة جماعية تحته.</p>
  </section>
  ${simpleMode?`<div class="grid three">
    <div class="card"><div class="muted">جهات الاتصال</div><div class="stat">${data.contacts.length}</div></div>
    <div class="card"><div class="muted">موافقون على التواصل</div><div class="stat">${consented}</div></div>
    <div class="card"><div class="muted">طلاب القبولات</div><div class="stat">${data.students.length}</div></div>
  </div>`:''}
  <div class="grid cards">
    <div class="card"><div class="muted">طلاب القبولات</div><div class="stat">${data.students.length}</div><span class="badge">هدف ${goal} (${goalPct}%)</span></div>
    <div class="card"><div class="muted">موافقون على التواصل</div><div class="stat">${consented}</div><span class="muted small">طلاب وجهات اتصال</span></div>
    <div class="card"><div class="muted">متابعات مستحقة</div><div class="stat">${followToday.length}</div><span class="muted small">اليوم أو متأخرة</span></div>
    <div class="card"><div class="muted">إيرادات مسجلة</div><div class="stat" style="font-size:26px">${money(revenue)}</div><span class="muted small">من المدفوعات</span></div>
  </div>
  <div class="grid two" style="margin-top:16px">
    <div class="card"><h2>مراحل القبول</h2>${bars(countBy(data.students,'stage'))}</div>
    <div class="card"><h2>أولويات اليوم</h2>
      ${followToday.length?followToday.slice(0,8).map(s=>`<div class="queue-item"><span><strong>${esc(s.name)}</strong><br><span class="muted">${esc(s.stage||'')} — ${esc(s.nextFollow||'')}</span></span><span class="badge warn">متابعة</span></div>`).join(''):'<p class="muted">لا توجد متابعات مستحقة الآن.</p>'}
    </div>
    <div class="card"><h2>الطلاب حسب المنطقة</h2>${bars(countBy(data.students,'region'))}</div>
    <div class="card"><h2>آخر نشاط</h2>${(data.activity||[]).slice(0,8).map(a=>`<div class="queue-item"><span>${esc(a.text)}</span><span class="muted small">${esc(String(a.at||'').slice(0,10))}</span></div>`).join('')||'<p class="muted">لا نشاط بعد.</p>'}</div>
  </div>`;
}
function recipientsPool(){
  const students = data.students.map(s=>Object.assign({},s,{kind:'طالب'}));
  const contacts = data.contacts.map(c=>Object.assign({},c,{kind:'جهة اتصال',specialization:'',university:'',stage:'',region:''}));
  return [...students,...contacts].filter(i=>i.phone && i.consent==='وافق على التواصل');
}
function fillTemplate(body, person){
  return String(body||'')
    .replaceAll('{name}', person.name||'')
    .replaceAll('{country}', person.country||'')
    .replaceAll('{specialization}', person.specialization||'التخصص المطلوب')
    .replaceAll('{university}', person.university||'الجامعة المطلوبة')
    .replaceAll('{office}', data.settings.officeName||'study in egypt');
}
function cleanPhone(phone){ return String(phone||'').replace(/[^\d]/g,''); }
function renderMessages(){
  const pool = recipientsPool();
  const templates = data.templates.filter(t=>t.active!==false);
  return `<section class="card" style="margin-bottom:16px;border:2px solid #0f766e">
    <h2>إرسال فردي سريع</h2>
    <p class="muted">اكتب رقم المستلم بكود الدولة واسمُه، اختر القالب أو عدّل النص، واضغط الزر الأخضر. هتفتح محادثة واتساب والرسالة جاهزة، وانت تضغط إرسال.</p>
    <div class="form-grid">
      <label>رقم المستلم بكود الدولة<input id="singleRecipient" placeholder="9665xxxxxxxx"></label>
      <label>اسم المستلم<input id="singleName" placeholder="الاسم"></label>
      <label>أو اختر من الموافقين<select id="singleContact"><option value="">اختيار يدوي</option>${pool.map((person,i)=>`<option value="${i}">${esc(person.name)} — ${esc(person.phone)}</option>`).join('')}</select></label>
      <label>القالب<select id="singleTemplate">${templates.map(t=>`<option value="${t.id}">${esc(t.name)}</option>`).join('')}</select></label>
    </div>
    <label>نص الرسالة<textarea id="singleBody">${esc(templates[0]?.body||'')}</textarea></label>
    <button class="btn primary wide" id="openSingleChat" style="font-size:18px;padding:14px">فتح واتساب وإرسال فردي</button>
    <p id="singleStatus" class="muted small"></p>
  </section>
  <section class="card" style="margin-bottom:16px;border:2px solid #0f766e">
    <h2>إرسال جماعي سريع</h2>
    <p class="muted">الصق الأرقام هنا أو حمّل الموافقين من جهات الاتصال، اختر القالب والفاصل الزمني، واضغط تجهيز. بعدها افتح واتساب لكل مستلم واحد واحد واضغط إرسال بنفسك. الحد الأقصى 300 في الموجة.</p>
    <label>الأرقام (رقم في كل سطر، ويمكن الاسم قبل الرقم)<textarea id="bulkNumbers" placeholder="أحمد 9665xxxxxxxx&#10;محمد 2010xxxxxxxx"></textarea></label>
    <div class="actions"><button class="btn" id="loadConsentedBulk">تحميل الموافقين من جهات الاتصال (${pool.length})</button></div>
    <div class="form-grid">
      <label>القالب<select id="bulkTemplate">${templates.map(t=>`<option value="${t.id}">${esc(t.name)}</option>`).join('')}</select></label>
      <label>الفاصل بين الرسائل<select id="bulkInterval"><option value="30">30 ثانية</option><option value="60" selected>دقيقة</option><option value="120">دقيقتان</option><option value="300">5 دقائق</option></select></label>
    </div>
    <label>نص الرسالة<textarea id="bulkBody">${esc(templates[0]?.body||'')}</textarea></label>
    <label class="check"><input type="checkbox" id="bulkConsent"> الأرقام دي سجلت اهتمامها أو وافقت على التواصل من المكتب</label>
    <button class="btn primary wide" id="prepareBulk" style="font-size:18px;padding:14px">تجهيز الإرسال الجماعي</button>
    <p id="bulkStatus" class="muted small"></p>
  </section>
  <section class="card" style="margin-bottom:16px"><h2>قائمة الانتظار</h2><div id="queueBox">${queueHtml()}</div></section>
  ${simpleMode?'<details class="card"><summary style="cursor:pointer;font-size:18px"><strong>إعدادات متقدمة</strong> <span class="muted">(رقم الإرسال والفلاتر)</span></summary>':''}
  <div class="notice"><strong>إرسال جماعي متقدم بالفلاتر:</strong> البرنامج ينظّم القائمة والنص والفاصل الزمني، وانت تفتح محادثة واتساب وتضغط إرسال بنفسك. لا يوجد إرسال تلقائي خفي، ولا ضمان بعدم التقييد؛ الأمان يزيد مع الموافقة المسجلة والقوالب الواضحة والإيقاع المنضبط وإلغاء الاشتراك الفوري.</div>
  <div class="grid two">
    <section class="card">
      <h2>رقم الإرسال اليدوي</h2>
      <label>رقم واتساب الذي سترسل منه (يمكن تغييره في كل مرة)
        <input id="senderNumber" placeholder="2010xxxxxxxx" value="${esc(localStorage.getItem('senderNumber')||'')}">
      </label>
      <div class="actions">
        <button class="btn primary" id="saveSender">حفظ الرقم في أرقامي</button>
        <select id="savedSenders" style="width:auto;margin:0"><option value="">اختر رقمًا محفوظًا</option>
        ${data.senderNumbers.map(n=>`<option value="${esc(n.phone)}">${esc(n.label||n.phone)} — ${esc(n.phone)}</option>`).join('')}</select>
        <button class="btn danger" id="deleteSender">حذف المحدد</button>
      </div>
      <p class="muted small">إدخال الرقم هنا لا يربط حسابًا بالإنترنت؛ يجب أن يكون واتساب المسجل على جهازك هو الرقم نفسه عند فتح المحادثة.</p>
      <h2>إعداد الرسالة</h2>
      <label>نوع الإرسال<select id="msgMode"><option value="bulk">جماعي يدوي حتى 300 موافق</option><option value="single">فردي يدوي</option></select></label>
      <label>مصدر المستلمين<select id="msgSource"><option value="all">الطلاب وجهات الاتصال الموافقون</option><option value="students">الطلاب الموافقون فقط</option><option value="contacts">جهات الاتصال الموافقة فقط</option></select></label>
      <div class="form-grid">
        <label>المنطقة<select id="msgRegion"><option value="">الكل</option>${options(Object.keys(REGIONS))}</select></label>
        <label>الدولة<select id="msgCountry"><option value="">الكل</option>${options(COUNTRIES)}</select></label>
        <label>التخصص<select id="msgSpec"><option value="">الكل</option>${options(SPECIALIZATIONS)}</select></label>
        <label>المرحلة<select id="msgStage"><option value="">الكل</option>${options(STAGES)}</select></label>
      </div>
      <label>رقم مستلم يدوي للفردي (اختياري)<input id="manualRecipient" placeholder="9665xxxxxxxx"></label>
      <label>اسم المستلم اليدوي<input id="manualName" placeholder="الاسم"></label>
      <label>القالب<select id="msgTemplate">${templates.map(t=>`<option value="${t.id}">${esc(t.name)} — ${esc(t.dialect||'')}</option>`).join('')}</select></label>
      <label>نص الرسالة القابل للتعديل<textarea id="msgBody">${esc(templates[0]?.body||'')}</textarea></label>
      <label>الفاصل الزمني بين الرسائل
        <select id="intervalPreset">
          <option value="30">30 ثانية</option><option value="60" selected>دقيقة</option>
          <option value="120">دقيقتان</option><option value="300">5 دقائق</option><option value="custom">قيمة مخصصة</option>
        </select>
      </label>
      <label>فاصل مخصص بالثواني<input id="intervalCustom" type="number" min="5" value="90"></label>
      <p>المؤهلون الآن: <strong id="poolCount">${pool.length}</strong> موافق برقم هاتف. الحد الأقصى للحملة الواحدة 300، والباقي يُرحّل لموجة تالية.</p>
      <button class="btn primary wide" id="buildQueue">تجهيز قائمة الانتظار</button>
    </section>
  </div>${simpleMode?'</details>':''}`;
}
function queueHtml(){
  if(!queue.length) return '<div class="empty">جهّز القائمة من الإعدادات المجاورة، ثم افتح محادثة كل مستلم واحدًا واحدًا.</div>';
  const done = queue.filter(q=>['تم','تخطي','ألغى الاشتراك','رد'].includes(q.status)).length;
  const current = queue[queueIndex];
  return `<p><strong>${done}</strong> من <strong>${queue.length}</strong> اكتملت أو تخطيتها</p>
  <div class="progress"><span style="width:${Math.round(done/queue.length*100)}%"></span></div>
  ${countdownLeft>0?`<div class="countdown">${countdownLeft}</div><p style="text-align:center" class="muted">ثانية قبل المستلم التالي</p>`:''}
  ${current?`<div class="notice ok"><strong>التالي:</strong> ${esc(current.name)} — ${esc(current.phone)}<br>
    <span class="muted">${esc(current.kind||'')} ${esc(current.country||'')} ${esc(current.specialization||'')}</span>
    <p>${esc(current.message).replaceAll('\n','<br>')}</p>
    <div class="actions">
      <button class="btn primary" id="openChat">فتح محادثة واتساب</button>
      <button class="btn" data-queue-status="تم">تم الإرسال</button>
      <button class="btn" data-queue-status="رد">رد</button>
      <button class="btn warn" data-queue-status="تخطي">تخطي</button>
      <button class="btn danger" data-queue-status="ألغى الاشتراك">ألغى الاشتراك</button>
    </div></div>`:'<div class="notice ok">انتهت القائمة. احفظ سجل الحملة من الزر بالأسفل.</div>'}
  <div style="max-height:340px;overflow:auto">${queue.map((q,i)=>`<div class="queue-item"><span>${i+1}. ${esc(q.name)}<br><span class="muted small">${esc(q.phone)}</span></span><span class="badge ${q.status==='ألغى الاشتراك'?'danger':q.status==='بانتظار'?'gray':''}">${esc(q.status)}</span></div>`).join('')}</div>
  <div class="actions" style="margin-top:14px">
    <button class="btn" id="pauseQueue">إيقاف العدّاد</button>
    <button class="btn" id="saveCampaign">حفظ سجل الحملة</button>
    <button class="btn danger" id="clearQueue">إلغاء القائمة</button>
  </div>`;
}
function selectedInterval(){
  if(activeInterval) return activeInterval;
  const preset = $('#intervalPreset')?.value || '60';
  if(preset==='custom') return Math.max(5, Number($('#intervalCustom')?.value||60));
  return Number(preset);
}
function startCountdown(seconds){
  clearInterval(countdownTimer);
  countdownLeft = seconds;
  const box = $('#queueBox'); if(box) box.innerHTML = queueHtml(); bindQueueButtons();
  countdownTimer = setInterval(()=>{
    countdownLeft -= 1;
    if(countdownLeft<=0){ clearInterval(countdownTimer); countdownLeft=0; }
    const b=$('#queueBox'); if(b){ b.innerHTML=queueHtml(); bindQueueButtons(); }
  },1000);
}
function bindQueueButtons(){
  const open = $('#openChat');
  if(open) open.onclick = ()=>{
    const current = queue[queueIndex]; if(!current) return;
    const url = 'https://wa.me/' + cleanPhone(current.phone) + '?text=' + encodeURIComponent(current.message);
    window.open(url,'_blank','noopener');
  };
  $$('[data-queue-status]').forEach(btn=>btn.onclick=async()=>{
    const current = queue[queueIndex]; if(!current) return;
    current.status = btn.dataset.queueStatus;
    if(current.status==='ألغى الاشتراك' && current.sourceId && current.collection){
      try{ await api('/api/collections/'+current.collection+'/'+current.sourceId,{method:'PUT',body:JSON.stringify({consent:'ألغى الاشتراك'})}); await loadData(); }catch(_){}
    }
    queueIndex += 1;
    while(queueIndex<queue.length && queue[queueIndex].status!=='بانتظار') queueIndex += 1;
    const box=$('#queueBox'); if(box){box.innerHTML=queueHtml();bindQueueButtons();}
    if(queueIndex<queue.length) startCountdown(selectedInterval());
  });
  const pause=$('#pauseQueue'); if(pause) pause.onclick=()=>{clearInterval(countdownTimer);countdownLeft=0;const b=$('#queueBox');if(b){b.innerHTML=queueHtml();bindQueueButtons();}toast('تم إيقاف العدّاد');};
  const clear=$('#clearQueue'); if(clear) clear.onclick=()=>{queue=[];queueIndex=0;clearInterval(countdownTimer);countdownLeft=0;render();};
  const save=$('#saveCampaign'); if(save) save.onclick=async()=>{
    const sender = $('#senderNumber')?.value || localStorage.getItem('senderNumber') || '';
    await api('/api/collections/campaigns',{method:'POST',body:JSON.stringify({
      name:'حملة يدوية '+new Date().toLocaleString('ar-EG'), senderNumber:sender,
      total:queue.length, sent:queue.filter(q=>q.status==='تم').length,
      replied:queue.filter(q=>q.status==='رد').length,
      skipped:queue.filter(q=>q.status==='تخطي').length,
      optOuts:queue.filter(q=>q.status==='ألغى الاشتراك').length,
      intervalSeconds:selectedInterval(), startedAt:campaignStartedAt||'', status:queueIndex>=queue.length?'مكتملة':'متوقفة'
    })});
    await loadData(); toast('تم حفظ سجل الحملة');
  };
}
function bindMessages(){
  const singleTemplate=$('#singleTemplate');
  if(singleTemplate) singleTemplate.onchange=()=>{const t=data.templates.find(x=>x.id===singleTemplate.value); if(t) $('#singleBody').value=t.body||'';};
  const singleContact=$('#singleContact');
  if(singleContact) singleContact.onchange=()=>{
    const person=recipientsPool()[Number(singleContact.value)];
    if(person){$('#singleRecipient').value=person.phone;$('#singleName').value=person.name;}
  };
  const openSingle=$('#openSingleChat');
  if(openSingle) openSingle.onclick=()=>{
    const phone=cleanPhone($('#singleRecipient').value);
    const body=$('#singleBody').value.trim();
    if(phone.length<8||phone.length>15){$('#singleStatus').textContent='اكتب رقم المستلم صحيحًا بكود الدولة، مثال 9665xxxxxxxx';return toast('رقم المستلم غير صحيح');}
    if(!body){$('#singleStatus').textContent='اكتب نص الرسالة أولًا';return toast('اكتب نص الرسالة');}
    const person={name:$('#singleName').value.trim()||'عميل محتمل',phone};
    const message=fillTemplate(body,person);
    window.open('https://wa.me/'+phone+'?text='+encodeURIComponent(message),'_blank','noopener');
    $('#singleStatus').textContent='اتفتحت محادثة واتساب، اضغط إرسال هناك.';
  };
  const bulkTemplate=$('#bulkTemplate');
  if(bulkTemplate) bulkTemplate.onchange=()=>{const t=data.templates.find(x=>x.id===bulkTemplate.value); if(t) $('#bulkBody').value=t.body||'';};
  const loadBulk=$('#loadConsentedBulk');
  if(loadBulk) loadBulk.onclick=()=>{
    const people=recipientsPool();
    $('#bulkNumbers').value=people.map(p=>p.name+' '+p.phone).join('\n');
    $('#bulkConsent').checked=true;
    $('#bulkStatus').textContent='تم تحميل '+people.length+' موافق.';
  };
  const prepareBulk=$('#prepareBulk');
  if(prepareBulk) prepareBulk.onclick=()=>{
    if(!$('#bulkConsent').checked){$('#bulkStatus').textContent='علّم على موافقة التواصل أولًا.';return toast('لازم تأكيد موافقة التواصل');}
    const body=$('#bulkBody').value.trim();
    if(!body) return toast('اكتب نص الرسالة');
    let people=rowsFromText($('#bulkNumbers').value);
    const seen=new Set();
    people=people.filter(p=>{const k=cleanPhone(p.phone);if(seen.has(k))return false;seen.add(k);return true;});
    if(!people.length){$('#bulkStatus').textContent='الصق أرقامًا صحيحة بكود الدولة أو حمّل الموافقين.';return toast('لا توجد أرقام صالحة');}
    if(people.length>300) toast('تم أخذ أول 300 فقط، والباقي لموجة تالية');
    activeInterval=Number($('#bulkInterval').value||60);
    queue=people.slice(0,300).map(p=>({name:p.name||'عميل محتمل',phone:p.phone,kind:'جماعي سريع',country:'',specialization:'',sourceId:'',collection:'',message:fillTemplate(body,p),status:'بانتظار'}));
    queueIndex=0; campaignStartedAt=new Date().toISOString();
    const box=$('#queueBox'); box.innerHTML=queueHtml(); bindQueueButtons(); box.scrollIntoView({behavior:'smooth'});
    $('#bulkStatus').textContent='القائمة جاهزة: '+queue.length+' مستلم. افتح واتساب للأول من قائمة الانتظار.';
    toast('قائمة الإرسال الجماعي جاهزة: '+queue.length);
  };
  const templateSelect=$('#msgTemplate');
  if(templateSelect) templateSelect.onchange=()=>{
    const t=data.templates.find(x=>x.id===templateSelect.value);
    if(t) $('#msgBody').value=t.body||'';
  };
  const saved=$('#savedSenders');
  if(saved) saved.onchange=()=>{ if(saved.value){$('#senderNumber').value=saved.value;localStorage.setItem('senderNumber',saved.value);} };
  const senderInput=$('#senderNumber');
  if(senderInput) senderInput.oninput=()=>localStorage.setItem('senderNumber',senderInput.value.trim());
  const saveSender=$('#saveSender');
  if(saveSender) saveSender.onclick=async()=>{
    const phone=cleanPhone(senderInput.value);
    if(phone.length<8) return toast('أدخل رقمًا صحيحًا بكود الدولة');
    if(data.senderNumbers.some(n=>cleanPhone(n.phone)===phone)) return toast('الرقم محفوظ بالفعل');
    await api('/api/collections/senderNumbers',{method:'POST',body:JSON.stringify({label:'رقم إرسال',phone})});
    localStorage.setItem('senderNumber',phone); await loadData(); render(); toast('تم حفظ الرقم');
  };
  const deleteSender=$('#deleteSender');
  if(deleteSender) deleteSender.onclick=async()=>{
    const phone=saved.value; if(!phone) return toast('اختر رقمًا محفوظًا أولًا');
    const item=data.senderNumbers.find(n=>n.phone===phone); if(!item) return;
    await deleteItem('senderNumbers',item.id);
  };
  const build=$('#buildQueue');
  if(build) build.onclick=()=>{
    const mode=$('#msgMode').value;
    const body=$('#msgBody').value.trim();
    if(!body) return toast('اكتب نص الرسالة');
    let people=[];
    if(mode==='single' && $('#manualRecipient').value.trim()){
      people=[{name:$('#manualName').value.trim()||'عميل محتمل',phone:$('#manualRecipient').value.trim(),kind:'يدوي',consent:'وافق على التواصل'}];
    }else{
      const source=$('#msgSource').value;
      people=recipientsPool().filter(p=>{
        if(source==='students' && p.kind!=='طالب') return false;
        if(source==='contacts' && p.kind!=='جهة اتصال') return false;
        if($('#msgRegion').value && p.region!==$('#msgRegion').value) return false;
        if($('#msgCountry').value && p.country!==$('#msgCountry').value) return false;
        if($('#msgSpec').value && p.specialization!==$('#msgSpec').value) return false;
        if($('#msgStage').value && p.stage!==$('#msgStage').value) return false;
        return true;
      });
      if(mode==='single') people=people.slice(0,1);
    }
    const seen=new Set();
    people=people.filter(p=>{const k=cleanPhone(p.phone);if(!k||seen.has(k))return false;seen.add(k);return true;});
    if(!people.length) return toast('لا يوجد مستلمون موافقون مطابقون');
    if(people.length>300) toast('تم أخذ أول 300 فقط، والباقي لموجة تالية');
    queue=people.slice(0,300).map(p=>({
      name:p.name,phone:p.phone,kind:p.kind,country:p.country||'',specialization:p.specialization||'',
      sourceId:p.id||'',collection:p.kind==='طالب'?'students':p.kind==='جهة اتصال'?'contacts':'',
      message:fillTemplate(body,p),status:'بانتظار'
    }));
    activeInterval=null; activeInterval=selectedInterval(); queueIndex=0; campaignStartedAt=new Date().toISOString();
    const box=$('#queueBox'); box.innerHTML=queueHtml(); bindQueueButtons();
    toast('قائمة الانتظار جاهزة: '+queue.length+' مستلم');
  };
  bindQueueButtons();
}

function renderTemplates(){
  const items=data.templates.filter(matchesSearch);
  return `<div class="toolbar"><div class="group"><strong>${items.length} قالب</strong>
  <span class="muted">المتغيرات: {name} {country} {specialization} {university} {office}</span></div>
  <button class="btn primary" data-add="templates">إضافة قالب</button></div>
  <div class="grid three">${items.map(t=>`<article class="card">
    <div style="display:flex;justify-content:space-between;gap:10px"><h3>${esc(t.name)}</h3>${t.favorite?'<span class="badge">مفضّل</span>':''}</div>
    <p><span class="badge gray">${esc(t.category||'')}</span> <span class="badge gray">${esc(t.channel||'')}</span> <span class="badge gray">${esc(t.dialect||'')}</span>
    ${t.active===false?'<span class="badge danger">متوقف</span>':''}</p>
    <p>${esc(t.body||'').replaceAll('\n','<br>')}</p>
    <div class="actions">
      <button class="btn small" data-edit="templates:${t.id}">تعديل</button>
      <button class="btn small" data-copy-template="${t.id}">نسخ</button>
      <button class="btn small" data-preview-template="${t.id}">معاينة</button>
      <button class="btn small danger" data-delete="templates:${t.id}">حذف</button>
    </div></article>`).join('')||'<div class="empty card">لا توجد قوالب مطابقة.</div>'}</div>`;
}
function renderServices(){
  return `<h2>كتالوج الخدمات</h2>` + genericSection('services','خدمة',SERVICE_FIELDS,[
    {label:'الخدمة',name:'name'},{label:'السعر',render:i=>money(i.price)},
    {label:'الحالة',render:i=>i.active?'<span class="badge">مفعّلة</span>':'<span class="badge gray">متوقفة</span>'},
    {label:'ملاحظات',name:'notes'}
  ]) + `<h2 style="margin-top:28px">طلبات الخدمة</h2>` + genericSection('serviceOrders','طلب خدمة',ORDER_FIELDS,[
    {label:'الطالب',name:'studentName'},{label:'الخدمة',name:'serviceName'},
    {label:'الحالة',render:i=>`<span class="badge">${esc(i.stage||'')}</span>`},
    {label:'المسؤول',name:'owner'},{label:'الاستحقاق',name:'dueDate'},
    {label:'التكلفة',render:i=>money(i.cost)},{label:'المدفوع',render:i=>money(i.paid)},
    {label:'المتبقي',render:i=>money(Number(i.cost||0)-Number(i.paid||0))},{label:'المزود',name:'provider'}
  ]);
}
function renderPlatforms(){
  return `<div class="notice">سجّل الحسابات والمجموعات التي تديرها أو عندك إذن واضح للنشر فيها فقط. لا يتم سحب بيانات أعضاء، ولا نشر تلقائي، ولا مراسلة غير موافقين.</div>
  <h2>حسابات المنصات</h2>` + genericSection('platforms','منصة',PLATFORM_FIELDS,[
    {label:'المنصة',name:'platform'},{label:'الحساب',render:i=>i.link?`<a href="${esc(i.link)}" target="_blank" rel="noopener">${esc(i.accountName)}</a>`:esc(i.accountName)},
    {label:'حالة الربط',name:'status'},{label:'المسؤول',name:'owner'},{label:'ملاحظات',name:'notes'}
  ]) + `<h2 style="margin-top:28px">تقويم المحتوى</h2>` + genericSection('content','محتوى',CONTENT_FIELDS,[
    {label:'العنوان',name:'title'},{label:'المنصة',name:'platform'},{label:'التاريخ',name:'date'},
    {label:'الحالة',render:i=>`<span class="badge">${esc(i.status||'')}</span>`},
    {label:'النص',render:i=>esc(String(i.body||'').slice(0,120))}
  ]);
}
function renderFinance(){
  const paid=data.payments.reduce((s,p)=>s+Number(p.amount||0),0);
  const due=data.invoices.reduce((s,i)=>s+Math.max(0,Number(i.amount||0)-Number(i.paid||0)),0);
  const commissions=data.commissions.filter(c=>c.status!=='مدفوعة'&&c.status!=='ملغاة').reduce((s,c)=>s+Number(c.amount||0),0);
  return `<div class="grid three">
    <div class="card"><div class="muted">مدفوعات مسجلة</div><div class="stat" style="font-size:26px">${money(paid)}</div></div>
    <div class="card"><div class="muted">متبقي فواتير</div><div class="stat" style="font-size:26px">${money(due)}</div></div>
    <div class="card"><div class="muted">عمولات غير مدفوعة</div><div class="stat" style="font-size:26px">${money(commissions)}</div></div>
  </div>
  <h2 style="margin-top:28px">المدفوعات</h2>` + genericSection('payments','دفعة',PAYMENT_FIELDS,[
    {label:'الطالب',name:'studentName'},{label:'المبلغ',render:i=>money(i.amount)},{label:'التاريخ',name:'date'},
    {label:'الطريقة',name:'method'},{label:'الغرض',name:'purpose'},{label:'الحالة',name:'status'}
  ]) + `<h2 style="margin-top:28px">الفواتير</h2>` + genericSection('invoices','فاتورة',INVOICE_FIELDS,[
    {label:'الرقم',name:'number'},{label:'الطالب',name:'studentName'},{label:'الإجمالي',render:i=>money(i.amount)},
    {label:'المدفوع',render:i=>money(i.paid)},{label:'المتبقي',render:i=>money(Number(i.amount||0)-Number(i.paid||0))},
    {label:'الاستحقاق',name:'dueDate'},{label:'الحالة',name:'status'}
  ]) + `<h2 style="margin-top:28px">العمولات</h2>` + genericSection('commissions','عمولة',COMMISSION_FIELDS,[
    {label:'الوكيل أو الموظف',name:'agentName'},{label:'الطالب',name:'studentName'},
    {label:'القيمة',render:i=>money(i.amount)},{label:'النسبة',render:i=>esc(i.rate||'—')+'%'},
    {label:'الحالة',name:'status'},{label:'التاريخ',name:'date'}
  ]);
}
function renderReports(){
  const revenue=data.payments.reduce((s,p)=>s+Number(p.amount||0),0);
  const converted=data.students.filter(s=>['قبول نهائي','دفع وتأكيد','مسجل'].includes(s.stage)).length;
  const rate=data.students.length?Math.round(converted/data.students.length*100):0;
  return `<div class="toolbar"><strong>تقارير القبولات</strong><button class="btn" onclick="window.print()">طباعة / حفظ PDF</button></div>
  <div class="grid cards">
    <div class="card"><div class="muted">إجمالي الطلاب</div><div class="stat">${data.students.length}</div></div>
    <div class="card"><div class="muted">قبول نهائي فأعلى</div><div class="stat">${converted}</div></div>
    <div class="card"><div class="muted">نسبة التحويل</div><div class="stat">${rate}%</div></div>
    <div class="card"><div class="muted">إيرادات مسجلة</div><div class="stat" style="font-size:26px">${money(revenue)}</div></div>
  </div>
  <div class="grid two" style="margin-top:16px">
    <div class="card"><h2>حسب المرحلة</h2>${bars(countBy(data.students,'stage'))}</div>
    <div class="card"><h2>حسب المنطقة</h2>${bars(countBy(data.students,'region'))}</div>
    <div class="card"><h2>حسب الدولة</h2>${bars(countBy(data.students,'country'))}</div>
    <div class="card"><h2>حسب التخصص</h2>${bars(countBy(data.students,'specialization'))}</div>
    <div class="card"><h2>حسب نوع الجامعة</h2>${bars(countBy(data.students,'universityType'))}</div>
    <div class="card"><h2>حسب مصدر العميل</h2>${bars(countBy(data.students,'source'))}</div>
  </div>
  <div class="card" style="margin-top:16px"><h2>سجل الحملات اليدوية</h2>
  ${tableHtml(data.campaigns,[
    {label:'الحملة',name:'name'},{label:'رقم الإرسال',name:'senderNumber'},{label:'الإجمالي',name:'total'},
    {label:'تم',name:'sent'},{label:'رد',name:'replied'},{label:'إلغاء اشتراك',name:'optOuts'},
    {label:'الفاصل بالثواني',name:'intervalSeconds'},{label:'الحالة',name:'status'}
  ],item=>`<button class="btn small danger" data-delete="campaigns:${item.id}">حذف</button>`)}</div>`;
}
function renderSettings(){
  const s=data.settings;
  return `<div class="grid two">
    <section class="card"><h2>بيانات المكتب</h2>
      <form id="settingsForm">
        <label>اسم المكتب<input name="officeName" value="${esc(s.officeName||'study in egypt')}"></label>
        <label>العملة<input name="currency" value="${esc(s.currency||'EGP')}"></label>
        <label>الهدف الشهري للطلاب<input name="monthlyGoal" type="number" value="${esc(s.monthlyGoal||50)}"></label>
        <div class="form-grid">
          <label>بداية ساعات الهدوء<input name="quietStart" type="time" value="${esc(s.quietStart||'22:00')}"></label>
          <label>نهاية ساعات الهدوء<input name="quietEnd" type="time" value="${esc(s.quietEnd||'08:00')}"></label>
        </div>
        <button class="btn primary" type="submit">حفظ الإعدادات</button>
      </form>
    </section>
    <section class="card"><h2>النسخ الاحتياطي والبيانات</h2>
      <p class="muted">نزّل نسخة احتياطية بانتظام واحتفظ بها خارج الخادم، خصوصًا على الخطة المجانية ذات القرص المؤقت.</p>
      <div class="actions">
        <a class="btn primary" href="/api/export">تنزيل نسخة JSON</a>
        <button class="btn" id="serverBackup">إنشاء نسخة على الخادم</button>
      </div>
      <label>استيراد نسخة احتياطية JSON<input id="importFile" type="file" accept="application/json,.json"></label>
      <button class="btn warn" id="importBtn">استيراد واستبدال البيانات الحالية</button>
      <div class="notice">الاستيراد يستبدل البيانات الحالية بالكامل. نزّل نسخة أولًا قبل أي استيراد.</div>
    </section>
  </div>`;
}
function bindSettings(){
  const form=$('#settingsForm');
  if(form) form.onsubmit=async e=>{
    e.preventDefault(); const fd=new FormData(form);
    await api('/api/settings',{method:'PUT',body:JSON.stringify({
      officeName:fd.get('officeName'),currency:fd.get('currency'),
      monthlyGoal:Number(fd.get('monthlyGoal')||0),quietStart:fd.get('quietStart'),quietEnd:fd.get('quietEnd')
    })});
    await loadData(); render(); toast('تم حفظ الإعدادات');
  };
  const backup=$('#serverBackup');
  if(backup) backup.onclick=async()=>{const r=await api('/api/backup',{method:'POST',body:'{}'});await loadData();toast('تم إنشاء '+r.file);};
  const imp=$('#importBtn');
  if(imp) imp.onclick=async()=>{
    const file=$('#importFile').files[0]; if(!file) return toast('اختر ملف النسخة الاحتياطية');
    if(!confirm('سيتم استبدال كل البيانات الحالية. هل أنت متأكد؟')) return;
    const text=await file.text();
    let parsed; try{parsed=JSON.parse(text);}catch(_){return toast('الملف ليس JSON صالحًا');}
    await api('/api/import',{method:'POST',body:JSON.stringify(parsed)});
    await loadData(); render(); toast('تم الاستيراد');
  };
}
function renderGuide(){
  return `<article class="card guide">
    <h2>دليل استخدام study in egypt</h2>
    <h3>1. تسجيل الدخول</h3><p>ادخل بكلمة مرور الإدارة المضبوطة على الخادم. لا تشاركها مع غير المخولين، وغيّرها من إعدادات الاستضافة عند الحاجة.</p>
    <h3>2. طلاب القبولات</h3><p>أضف الطالب ودولته من الخليج أو الشام أو السودان أو غيرها، والتخصص ونوع الجامعة حكومية أو خاصة أو أهلية، والمرحلة ومسؤول المتابعة وموعدها. اكتب المستندات سطرًا سطرًا وضع [x] قبل المكتمل لحساب التقدم. سجّل موافقة التواصل بدقة، ولا تراسل من لم يوافق أو ألغى الاشتراك.</p>
    <h3>3. جهات الاتصال والشرائح</h3><p>ارفع الأرقام من شيت XLSX أو CSV أو TXT أو الصقها، وعلّم على الموافقة فقط إذا سجّل أصحابها اهتمامهم أو وافقوا على التواصل. يمنع البرنامج التكرار، والأرقام غير المؤكدة الموافقة لا تدخل الرسائل الجماعية.</p>
    <h3>4. الرسائل الفردية والجماعية اليدوية</h3><p>في مركز الرسائل أدخل رقم الإرسال بنفسك في كل مرة أو اختر رقمًا محفوظًا، ويمكنك تغييره وحذفه. اختر الجمهور الموافق والقالب والفاصل الزمني بين الرسائل. الحملة الواحدة حتى 300 مستلم. افتح محادثة واتساب لكل مستلم واضغط إرسال بنفسك، ثم علّم الحالة: تم أو رد أو تخطي أو ألغى الاشتراك. من يلغي الاشتراك يُستبعد نهائيًا.</p>
    <div class="notice">لا يوجد ضمان بعدم تقييد الرقم من أي منصة. قلّل الخطر بالموافقة المسجلة، والنص الواضح، والفاصل الزمني المنضبط، وعدم تكرار الرسائل، واحترام إلغاء الاشتراك فورًا. تغيير الرقم لا يلغي قواعد المنصة.</div>
    <h3>5. القوالب</h3><p>عدّل أي قالب أو انسخه أو احذفه أو عاينه. المتغيرات المتاحة: {name} و{country} و{specialization} و{university} و{office}. أضف طريقة إلغاء واضحة في الرسائل التسويقية.</p>
    <h3>6. المجموعات والمنصات</h3><p>سجّل روابط المجموعات والحسابات التي تديرها أو عندك إذن واضح للنشر فيها فقط، مع دورك وصلاحية النشر. البرنامج لا يسحب بيانات أعضاء ولا ينضم تلقائيًا ولا ينشر خفية.</p>
    <h3>7. الخدمات والطلبات</h3><p>عدّل كتالوج خدمات الطالب وأسعاره، وأنشئ طلبًا لكل طالب بالحالة والمسؤول والموعد والتكلفة والمدفوع والمتبقي ومزود الخدمة.</p>
    <h3>8. الفريق والمالية</h3><p>سجّل أعضاء الفريق وأدوارهم وصلاحياتهم، والمدفوعات والفواتير والعمولات، وراجع المتبقي والمتأخر دوريًا.</p>
    <h3>9. التقارير</h3><p>تابع الطلاب حسب المرحلة والمنطقة والدولة والتخصص ونوع الجامعة والمصدر، ونسبة التحويل والإيرادات وسجل الحملات، واطبع التقرير أو احفظه PDF من المتصفح.</p>
    <h3>10. النسخ الاحتياطي</h3><p>من الإعدادات نزّل نسخة JSON بانتظام واحتفظ بها خارج الخادم. على الاستضافة المجانية قد يضيع القرص المؤقت عند إعادة النشر أو إعادة التشغيل، لذلك النسخة الخارجية ضرورية، والإنتاج الجاد يحتاج قاعدة بيانات دائمة مدفوعة.</p>
  </article>`;
}
function renderContactsExtra(){
  const segments=countBy(data.contacts,'segment');
  return `<section class="card" style="margin-bottom:16px">
    <h2>رفع أرقام من شيت</h2>
    <p class="muted">ارفع ملف Excel بصيغة XLSX أو CSV أو TXT، أو الصق الأرقام. يقبل الشيت عمود الاسم وعمود رقم الهاتف بأي ترتيب، ويمنع تكرار الأرقام الموجودة.</p>
    <div class="form-grid">
      <label>ملف الشيت<input id="numbersFile" type="file" accept=".xlsx,.csv,.txt"></label>
      <label>الشريحة<input id="importSegment" value="عملاء محتملون"></label>
      <label>الدولة<select id="importCountry"><option value="">غير محددة</option>${options(COUNTRIES)}</select></label>
      <label>المصدر<input id="importSource" value="رفع شيت أرقام"></label>
    </div>
    <label>أو الصق الأرقام هنا (رقم في كل سطر، ويمكن كتابة الاسم قبل الرقم)<textarea id="numbersPaste" placeholder="أحمد 9665xxxxxxxx&#10;2010xxxxxxxx"></textarea></label>
    <label class="check"><input type="checkbox" id="importConsent"> الأرقام دي سجلت اهتمامها أو وافقت على التواصل من المكتب</label>
    <div class="actions"><button class="btn primary" id="importNumbersBtn">رفع الأرقام</button><span id="importNumbersStatus" class="muted"></span></div>
    <p class="muted small">لو ما علمتش على الموافقة، الأرقام هتتسجل «لم يوافق بعد» ومش هتدخل الرسائل الجماعية.</p>
  </section>
  <div class="grid three" style="margin-bottom:16px">
    <div class="card"><div class="muted">جهات اتصال</div><div class="stat">${data.contacts.length}</div></div>
    <div class="card"><div class="muted">موافقون</div><div class="stat">${data.contacts.filter(c=>c.consent==='وافق على التواصل').length}</div></div>
    <div class="card"><h3>الشرائح</h3>${segments.length?segments.map(([k,v])=>`<span class="badge" style="margin:3px">${esc(k)}: ${v}</span>`).join(''):'<span class="muted">لا شرائح بعد</span>'}</div>
  </div>`;
}

function phoneFromText(text){
  const matches=String(text||'').match(/\+?\d[\d\s\-()]{6,}\d/g)||[];
  for(const m of matches){const d=m.replace(/\D/g,''); if(d.length>=8&&d.length<=15) return (m.trim().startsWith('+')?'+':'')+d;}
  return '';
}
function rowsFromText(text){
  return String(text||'').split(/\r?\n/).map(line=>{
    const cells=line.split(/[,;\t]/).map(x=>x.trim()).filter(Boolean);
    let phone=''; let name=''; let email='';
    for(const cell of cells){
      if(!phone) phone=phoneFromText(cell);
      if(!email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cell)) email=cell;
    }
    name=cells.find(c=>c!==phone && !phoneFromText(c) && !c.includes('@') && !/^(name|phone|mobile|الاسم|الهاتف|رقم|الجوال)$/i.test(c))||'';
    return phone?{name,phone,email}:null;
  }).filter(Boolean);
}
async function unzipEntries(buffer){
  const view=new DataView(buffer); let eocd=-1;
  for(let i=buffer.byteLength-22;i>=Math.max(0,buffer.byteLength-65557);i--){if(view.getUint32(i,true)===0x06054b50){eocd=i;break;}}
  if(eocd<0) throw new Error('ملف XLSX غير صالح');
  const count=view.getUint16(eocd+10,true); let off=view.getUint32(eocd+16,true); const entries={};
  const dec=new TextDecoder();
  for(let n=0;n<count;n++){
    if(view.getUint32(off,true)!==0x02014b50) break;
    const method=view.getUint16(off+10,true), size=view.getUint32(off+20,true), nameLen=view.getUint16(off+28,true), extraLen=view.getUint16(off+30,true), commentLen=view.getUint16(off+32,true), localOff=view.getUint32(off+42,true);
    const name=dec.decode(new Uint8Array(buffer,off+46,nameLen));
    const localNameLen=view.getUint16(localOff+26,true), localExtraLen=view.getUint16(localOff+28,true);
    const start=localOff+30+localNameLen+localExtraLen;
    entries[name]={method,data:new Uint8Array(buffer,start,size)};
    off+=46+nameLen+extraLen+commentLen;
  }
  async function text(name){
    const e=entries[name]; if(!e) return '';
    if(e.method===0) return dec.decode(e.data);
    if(e.method!==8) throw new Error('طريقة ضغط XLSX غير مدعومة');
    const stream=new Blob([e.data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return await new Response(stream).text();
  }
  return {entries,text};
}
async function rowsFromXlsx(file){
  const zip=await unzipEntries(await file.arrayBuffer());
  const sharedXml=await zip.text('xl/sharedStrings.xml');
  const shared=[];
  if(sharedXml){
    const doc=new DOMParser().parseFromString(sharedXml,'application/xml');
    doc.querySelectorAll('si').forEach(si=>shared.push(Array.from(si.querySelectorAll('t')).map(t=>t.textContent).join('')));
  }
  const sheetName=Object.keys(zip.entries).find(n=>/^xl\/worksheets\/sheet\d+\.xml$/.test(n));
  if(!sheetName) throw new Error('لا توجد ورقة بيانات في الملف');
  const doc=new DOMParser().parseFromString(await zip.text(sheetName),'application/xml');
  const lines=[];
  doc.querySelectorAll('sheetData row').forEach(row=>{
    const cells=[];
    row.querySelectorAll('c').forEach(c=>{
      const type=c.getAttribute('t'); const v=c.querySelector('v')?.textContent||''; const inline=Array.from(c.querySelectorAll('is t')).map(t=>t.textContent).join('');
      cells.push(type==='s'?shared[Number(v)]||'':inline||v);
    });
    if(cells.some(Boolean)) lines.push(cells.join(','));
  });
  return rowsFromText(lines.join('\n'));
}
function bindContactsImport(){
  const btn=$('#importNumbersBtn'); if(!btn) return;
  btn.onclick=async()=>{
    const status=$('#importNumbersStatus'); btn.disabled=true; status.textContent='جاري قراءة الشيت...';
    try{
      let rows=[];
      const file=$('#numbersFile').files[0];
      if(file){
        if(/\.xlsx$/i.test(file.name)) rows=await rowsFromXlsx(file);
        else rows=rowsFromText(await file.text());
      }
      rows=rows.concat(rowsFromText($('#numbersPaste').value));
      if(!rows.length) throw new Error('ما لقيناش أرقام صالحة في الشيت');
      status.textContent='تم العثور على '+rows.length+' رقم، جاري الرفع...';
      const r=await api('/api/import-contacts',{method:'POST',body:JSON.stringify({
        rows, consentConfirmed:$('#importConsent').checked, segment:$('#importSegment').value,
        country:$('#importCountry').value, source:$('#importSource').value
      })});
      await loadData(); render();
      toast('تم رفع الأرقام: أضيف '+r.added+'، مكرر '+r.duplicates+'، غير صالح '+r.invalid);
    }catch(e){status.textContent=e.message; toast(e.message);}
    finally{btn.disabled=false;}
  };
}

function render(){
  if(simpleMode && !SIMPLE_SECTIONS.includes(section)) section='dashboard';
  const nav=NAV.find(n=>n[0]===section)||NAV[0];
  $('#pageTitle').textContent=nav[1]; $('#pageSubtitle').textContent=nav[2];
  $$('#mainNav .nav-btn').forEach(b=>b.classList.toggle('active',b.dataset.section===section));
  let html='';
  if(section==='dashboard') html=renderDashboard();
  else if(section==='messages') html=renderMessages();
  else if(section==='templates') html=renderTemplates();
  else if(section==='services') html=renderServices();
  else if(section==='platforms') html=renderPlatforms();
  else if(section==='finance') html=renderFinance();
  else if(section==='reports') html=renderReports();
  else if(section==='settings') html=renderSettings();
  else if(section==='guide') html=renderGuide();
  else if(GENERIC[section]){
    const cfg=GENERIC[section];
    html=genericSection(section,cfg.title,cfg.fields,cfg.columns,section==='contacts'?renderContactsExtra():'');
  }
  $('#content').innerHTML=html;
  bindActions();
  if(section==='contacts') bindContactsImport();
  if(section==='messages') bindMessages();
  if(section==='settings') bindSettings();
}
const FIELD_MAP = {
  students:STUDENT_FIELDS,contacts:CONTACT_FIELDS,templates:TEMPLATE_FIELDS,groups:GROUP_FIELDS,
  services:SERVICE_FIELDS,serviceOrders:ORDER_FIELDS,platforms:PLATFORM_FIELDS,content:CONTENT_FIELDS,
  team:TEAM_FIELDS,payments:PAYMENT_FIELDS,invoices:INVOICE_FIELDS,commissions:COMMISSION_FIELDS
};
const TITLE_MAP = {
  students:'طالب',contacts:'جهة اتصال',templates:'قالب',groups:'مجموعة',services:'خدمة',
  serviceOrders:'طلب خدمة',platforms:'منصة',content:'محتوى',team:'عضو فريق',
  payments:'دفعة',invoices:'فاتورة',commissions:'عمولة'
};
function bindActions(){
  $$('[data-go]').forEach(b=>b.onclick=()=>{section=b.dataset.go;render();window.scrollTo(0,0);});
  $$('[data-add]').forEach(b=>b.onclick=()=>openForm(b.dataset.add,TITLE_MAP[b.dataset.add]||'عنصر',FIELD_MAP[b.dataset.add]));
  $$('[data-edit]').forEach(b=>b.onclick=()=>{
    const [collection,id]=b.dataset.edit.split(':');
    const item=(data[collection]||[]).find(x=>x.id===id);
    if(item) openForm(collection,TITLE_MAP[collection]||'عنصر',FIELD_MAP[collection],item);
  });
  $$('[data-delete]').forEach(b=>b.onclick=async()=>{
    const [collection,id]=b.dataset.delete.split(':');
    try{await deleteItem(collection,id);}catch(e){toast(e.message);}
  });
  $$('[data-copy-template]').forEach(b=>b.onclick=async()=>{
    const t=data.templates.find(x=>x.id===b.dataset.copyTemplate); if(!t) return;
    const copy=Object.assign({},t,{name:t.name+' (نسخة)'}); delete copy.id; delete copy.createdAt; delete copy.updatedAt;
    await api('/api/collections/templates',{method:'POST',body:JSON.stringify(copy)});
    await loadData(); render(); toast('تم نسخ القالب');
  });
  $$('[data-preview-template]').forEach(b=>b.onclick=()=>{
    const t=data.templates.find(x=>x.id===b.dataset.previewTemplate); if(!t) return;
    const sample={name:'أحمد',country:'السعودية',specialization:'طب بشري',university:'جامعة القاهرة'};
    openModal('معاينة: '+t.name,`<div class="notice ok">${esc(fillTemplate(t.body,sample)).replaceAll('\n','<br>')}</div>
    <button class="btn primary" onclick="document.querySelector('#modal').classList.add('hidden')">إغلاق</button>`);
  });
}
function buildNav(){
  const items=simpleMode?NAV.filter(([key])=>SIMPLE_SECTIONS.includes(key)):NAV;
  $('#mainNav').innerHTML=items.map(([key,label])=>`<button class="nav-btn" data-section="${key}">${esc(label)}</button>`).join('');
  const modeBtn=$('#modeBtn'); if(modeBtn) modeBtn.textContent=simpleMode?'الوضع البسيط ✓':'الوضع المتقدم';
  $$('#mainNav .nav-btn').forEach(b=>b.onclick=()=>{section=b.dataset.section;render();window.scrollTo(0,0);});
}
async function showApp(){
  await loadData();
  $('#loginView').classList.add('hidden');
  $('#appView').classList.remove('hidden');
  buildNav(); render();
}
async function init(){
  try{
    const me=await api('/api/me');
    if(me.authed) return showApp();
    $('#loginView').classList.remove('hidden');
    if(me.setupRequired){
      $('#confirmPasswordWrap').classList.remove('hidden');
      $('#loginBtn').textContent='إنشاء كلمة المرور والدخول';
      $('#loginPassword').autocomplete='new-password';
      $('#loginError').textContent='أول مرة: اختر كلمة مرور الإدارة واكتبها مرتين.';
    }
  }catch(_){ $('#loginView').classList.remove('hidden'); }
}
$('#loginBtn').addEventListener('click', async()=>{
  $('#loginError').textContent='';
  try{
    const setup=!$('#confirmPasswordWrap').classList.contains('hidden');
    await api(setup?'/api/setup-password':'/api/login',{method:'POST',body:JSON.stringify({password:$('#loginPassword').value,confirmPassword:$('#confirmPassword').value})});
    $('#loginPassword').value=''; $('#confirmPassword').value='';
    await showApp();
  }catch(e){ $('#loginError').textContent=e.message; }
});
$('#loginPassword').addEventListener('keydown',e=>{if(e.key==='Enter')$('#loginBtn').click();});
$('#modeBtn').addEventListener('click',()=>{
  simpleMode=!simpleMode;
  localStorage.setItem('simpleMode',simpleMode?'1':'0');
  if(simpleMode && !SIMPLE_SECTIONS.includes(section)) section='dashboard';
  buildNav(); render(); toast(simpleMode?'الوضع البسيط':'الوضع المتقدم');
});
$('#logoutBtn').addEventListener('click',async()=>{
  await api('/api/logout',{method:'POST',body:'{}'});
  location.reload();
});
$('#globalSearch').addEventListener('input',e=>{searchTerm=e.target.value.trim();render();});
$('#backupBtn').addEventListener('click',async()=>{
  try{const r=await api('/api/backup',{method:'POST',body:'{}'});await loadData();toast('تم إنشاء نسخة احتياطية: '+r.file);}
  catch(e){toast(e.message);}
});
init();
