/* إدارة الفريق — طبقة الاتصال مع Supabase */
(function () {
  const SB_URL = 'https://qwagdoopszcyezywyfad.supabase.co';
  const SB_KEY = 'sb_publishable_QS6Ujy65uyr2MQJUT-691g_2vkeRKxP';
  const sb = supabase.createClient(SB_URL, SB_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const BUCKET = 'files';
  const FN_URL = SB_URL + '/functions/v1/push';
  const FILES_URL = SB_URL + '/functions/v1/files';
  let CRED = {};
  /* الإصدار 109: تعديل الفاتورة وإضافة فاتورة المدير والميزانية واعتماد المهمة يكتبون إشعار (للموظف أو تنبيه ميزانية)، فينرسل فورًا */
  /* الإصدار 121: المخالفة والموقف المميز وحذفها وإضافة عمل لمخالفة اليوم وحذف يوم الحضور كلها ترسل فورًا (بدون مهلة الدقيقتين) */
  const NOTIFY = ['fin_add', 'sal_part', 'inv_approve', 'inv_ret', 'inv_ret_rej', 'inv_return', 'inv_fix', 'inv_upd', 'inv_edit', 'inv_add', 'proj_budget', 'att_bad', 'att_bad_undo', 'log_add', 'log_del', 'log_note_add', 'att_del'];
  /* 164: طول سبب التقصير = الحروف والأرقام بس (بدون التشكيل والتطويل والمسافات والعلامات الخفية) */
  function reasonLen_(s) { return (String(s || '').replace(/[\u064B-\u065F\u0670\u0640\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g, '').match(/[\p{L}\p{N}]/gu) || []).length; }
  function flush() {
    fetch(FN_URL, { method: 'POST', headers: { apikey: SB_KEY, 'Content-Type': 'application/json' }, body: '{"op":"flush"}', keepalive: true }).catch(() => {});
  }

  const TRUST = 'الأمانة والمصداقية';
  const HEAVY = [TRUST];
  const heavy = c => HEAVY.indexOf(c) >= 0;
  const STAR_CRIT = 'موقف مميز';
  const FOLLOW = 'متابعة الأعمال الموكلة';
  const MAX_VID = 45 * 1024 * 1024;
  const DEF = { miss: 5, trust: 10, star: 5, starCap: 100, clean: 0 }; /* الإصدار 117: «شهر بدون تقصير» افتراضه 0 مثل الإعداد */
  const CRITERIA = [
    { n: 'الحضور والمواعيد', s: 'الأداء', short: 'الحضور', bad: 'ركّز على الحضور بوقتك والالتزام بمواعيد التسليم.' },
    { n: 'جودة الشغل', s: 'الأداء', short: 'جودة الشغل', bad: 'راجع الشغل قبل التسليم عشان ما نحتاج نعيده.' },
    { n: 'إدارة العمال', s: 'الأداء', short: 'إدارة العمال', bad: 'تابع العمال أكثر وتأكد إن كل واحد عارف شغله.' },
    { n: 'حل المشاكل', s: 'الأداء', short: 'حل المشاكل', bad: 'حاول تحل المشاكل البسيطة بنفسك وترجع لي بالكبيرة بس.' },
    { n: 'متابعة الأعمال الموكلة', s: 'الأداء', short: 'المتابعة', bad: 'اللي أوكّله لك سجّله وتابعه لين يخلص، لا يضيع منك.' },
    { n: 'التركيز والانتباه', s: 'الأداء', short: 'التركيز', bad: 'وقت الدوام للشغل، خلّ الجوال والسوالف بعدين.' },
    { n: 'تأمين المشروع', s: 'الأداء', short: 'تأمين المشروع', bad: 'قبل ما تطلع تأكد إن الموقع مقفل والمواد والعدّة محفوظة.' },
    { n: 'الأمانة والمصداقية', s: 'السلوك', short: 'الأمانة', bad: 'الأمانة والوضوح في المصاريف والمعلومات خط أحمر، انتبه لها.' },
    { n: 'الاحترام وحسن التعامل', s: 'السلوك', short: 'الاحترام', bad: 'انتبه لأسلوبك في التعامل مع العمال والعملاء.' },
    { n: 'الالتزام بالتعليمات', s: 'السلوك', short: 'التعليمات', bad: 'نفّذ التعليمات مثل ما هي، وإذا عندك رأي قوله قبل التنفيذ.' },
    { n: 'النظافة', s: 'السلوك', short: 'النظافة', bad: 'اهتم بنظافة المكان والأدوات ونظافتك الشخصية.' },
    { n: 'الانضباط والمظهر', s: 'السلوك', short: 'الانضباط', bad: 'اهتم بانضباطك ومظهرك قدام العمال والعملاء.' }
  ];
  const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

  /* ---------- اتصال ---------- */
  /* الإصدار 63: أي رقم عربي ينحفظ إنجليزي */
  const toEn = s => s.replace(/[\u0660-\u0669]/g, d => String(d.charCodeAt(0) - 0x660)).replace(/[\u06F0-\u06F9]/g, d => String(d.charCodeAt(0) - 0x6F0));
  function enDeep(v) {
    if (typeof v === 'string') return toEn(v);
    if (Array.isArray(v)) return v.map(enDeep);
    if (v && typeof v === 'object') { const o = {}; Object.keys(v).forEach(k => { o[k] = enDeep(v[k]); }); return o; }
    return v;
  }
  async function rpc(fn, args) {
    const { data, error } = await sb.rpc(fn, enDeep(args));
    if (error) throw new Error(friendly(error));
    return data;
  }
  function friendly(e) {
    const m = String((e && e.message) || e || '');
    if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return 'لا يوجد اتصال، تأكد من الإنترنت وحاول مرة أخرى';
    return m || 'حدث خطأ، حاول مرة أخرى';
  }
  /* الإصدار 74: كل عملية تطلع برقم طلب (rid). لو وصلت السيرفر مرتين ينحفظ أول وحدة بس، والإعادة بعد فشل الاتصال تستخدم نفس الرقم */
  const RID = {};
  const NO_RID = ['ticket', 'push_sub', 'proj_add'];
  const RID_SKIP = ['grp', 'lat', 'lng', 'acc', 'rid'];
  const ridKey = (op, a) => op + '|' + JSON.stringify(a, (k, v) => RID_SKIP.indexOf(k) >= 0 ? undefined : v);
  const newRid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2)).replace(/[^a-z0-9-]/gi, '');
  async function withRid(fn, op, a) {
    if (NO_RID.indexOf(op) >= 0) return fn(a);
    const key = ridKey(op, a), now = Date.now();
    Object.keys(RID).forEach(x => { if (RID[x].exp && RID[x].exp < now) delete RID[x]; });
    if (!RID[key]) RID[key] = { id: newRid(), exp: 0 };
    /* الإصدار 91: الرقم ينمسح أول ما ترد العملية بنجاح، عشان نفس العملية بنفس المحتوى تنحفظ لو انعادت عن قصد. يبقى 20 ثانية بس لو الرد تأخر (ممكن التطبيق حسبها فشلت)، ويبقى لو فشلت */
    const ent = RID[key], t0 = Date.now();
    const r = await fn(Object.assign({}, a, { rid: ent.id }));
    if (Date.now() - t0 < 10000) { if (RID[key] === ent) delete RID[key]; } else ent.exp = Date.now() + 20000;
    return r;
  }
  const aexec = (k, op, a) => withRid(x => rpc('admin_exec', { k: k, op: op, a: x }), op, a || {});
  const eexec = (t, op, a) => withRid(x => rpc('emp_exec', { t: t, op: op, a: x }), op, a || {});
  const gadmin = (k, op, a) => op === 'add' ? withRid(x => rpc('guide_admin', { k: k, op: op, a: x }), 'guide_' + op, a || {}) : rpc('guide_admin', { k: k, op: op, a: a || {} });
  const gemp = (t, op, a) => rpc('guide_emp', { t: t, op: op, a: a || {} });

  let RAW = null;
  /* الإصدار 145: اتفاقات المقاولين والفنيين. قائمة مستقلة (agr_list في القاعدة)، وفشلها لا يوقف التحميل */
  let AGR = [], AGRMAP = {};
  /* 146: الاتفاق يُربط بفاتورة «أجور» أو «مواد» (اتفاقات التفصيل والتوريد تُسجَّل مواد) */
  const agrCat_ = c => c === 'wage' || c === 'mat' || c === 'supinst'; /* 159: «توريد وتركيب» مثل index.html agrCat */
  /* 204: القاعدة ترسل للموظف العقد والجدول بدون see، وبس لو «يظهر للموظف» مشغّل. فوصولهم له يعني see */
  function conNorm_(c) {
    const o = c && typeof c === 'object' ? c : null;
    return { files: (o && Array.isArray(o.files) ? o.files : []).map(String), see: !!o && (CRED.k ? !!o.see : true), old: !!(o && o.old),
      sch: (o && Array.isArray(o.sch) ? o.sch : []).map(r => ({ n: String(r.n || ''), a: Number(r.a) || 0, w: String(r.w || '') })) };
  }
  function agrNorm_(l) {
    AGR = (Array.isArray(l) ? l : []).map(a => ({ id: String(a.id), project: String(a.project || ''), item: String(a.item || ''), sup: String(a.sup || ''), unit: String(a.unit || ''), dur: String(a.dur || ''),
      amount: Number(a.amount) || 0, base: a.base !== undefined && a.base !== null && a.base !== '' ? Number(a.base) || 0 : Number(a.amount) || 0, /* 158: المتفق = الأساسي + الإضافات */
      adds: (Array.isArray(a.adds) ? a.adds : []).map(x => ({ id: String(x.id), desc: String(x.desc || ''), amount: Number(x.amount) || 0, ts: String(x.ts || '') })),
      inst: !!a.inst, instSet: a.instSet === true || a.instSet === false ? a.instSet : null, instDone: String(a.instDone || ''), /* 159: التركيب */
      instReq: a.instReq && a.instReq.by ? { by: String(a.instReq.by), name: String(a.instReq.name || ''), at: Number(a.instReq.at) || 0 } : null,
      st: a.st === 'closed' ? 'closed' : 'open', quote: String(a.quote || ''), at: String(a.at || ''), paid: Number(a.paid) || 0, pend: Number(a.pend) || 0,
      pays: (Array.isArray(a.pays) ? a.pays : []).map(p => ({ id: String(p.id), amount: Number(p.amount) || 0, st: String(p.st || ''), ts: String(p.ts || ''), desc: String(p.desc || ''), emp: String(p.emp || ''), paidBy: String(p.paidBy || '') })),
      con: conNorm_(a.con), /* 204: العقد وجدول الدفعات */
      mine: (Array.isArray(a.mine) ? a.mine : []).map(String) }));
    AGRMAP = {};
    AGR.forEach(a => { a.pays.forEach(p => { AGRMAP[p.id] = a.id; }); a.mine.forEach(i => { AGRMAP[i] = a.id; }); });
  }
  async function agrLoad_() { try { agrNorm_(await rpc('agr_list', { k: CRED.k || '', t: CRED.t || '' })); } catch (e) {} }
  /* الإصدار 148: الأصول والصيانة والسيارات. قائمة مستقلة (asset_list) للمدير العام فقط، وفشلها لا يوقف التحميل */
  let AST = [];
  const numN_ = v => (v === null || v === undefined || v === '' ? null : (Number(v) || 0));
  function astNorm_(l) {
    AST = (Array.isArray(l) ? l : []).map(a => ({ id: String(a.id), kind: ['tool', 'car'].indexOf(a.kind) >= 0 ? a.kind : 'equip', name: String(a.name || ''), project: String(a.project || ''),
      holder: String(a.holder || ''), inv: String(a.inv || ''), warranty: String(a.warranty || ''), odo: numN_(a.odo), odoAt: String(a.odoAt || '') /* 206: تاريخ آخر قراءة */, note: String(a.note || ''), plate: String(a.plate || ''), model: String(a.model || ''), archived: !!a.archived, /* 170: لوحة السيارة وموديلها */
      plans: (Array.isArray(a.plans) ? a.plans : []).map(p => ({ id: String(p.id), kind: p.kind === 'doc' ? 'doc' : 'maint', doc: String(p.doc || ''), name: String(p.name || ''),
        m: numN_(p.m), km: numN_(p.km), due: String(p.due || ''), dueKm: numN_(p.dueKm), photos: (Array.isArray(p.photos) ? p.photos : []).map(String) /* 150: صور الوثيقة، للمدير العام فقط */, ph: !!p.ph /* 192: موعد «تصوير السيارة» */ })),
      logs: (Array.isArray(a.logs) ? a.logs : []).map(g => ({ id: String(g.id), plan: String(g.plan || ''), date: String(g.date || ''), type: String(g.type || 'other'), what: String(g.what || ''),
        amount: Number(g.amount) || 0, odo: numN_(g.odo), warranty: String(g.warranty || ''), shop: String(g.shop || ''), inv: String(g.inv || ''),
        photos: (Array.isArray(g.photos) ? g.photos : []).map(String), auto: !!g.auto, items: (Array.isArray(g.items) ? g.items : []).map(String) /* 193 */ })),
      notifs: (Array.isArray(a.notifs) ? a.notifs : []).map(n => ({ t: String(n.t || ''), b: String(n.b || ''), at: Number(n.at) || 0 })) /* 183: إشعارات الأصل، للمدير العام فقط */,
      /* 192: دفعات صور الأصل، الأحدث فوق. الصورة {p: المسار, a: الزاوية أو ''} */
      shots: (Array.isArray(a.shots) ? a.shots : []).map(h => ({ id: String(h.id), date: String(h.date || ''), why: ['per', 'scr', 'dent', 'oth'].indexOf(h.why) >= 0 ? h.why : 'oth', odo: numN_(h.odo), note: String(h.note || ''),
        photos: (Array.isArray(h.photos) ? h.photos : []).map(x => ({ p: String((x && x.p) || ''), a: String((x && x.a) || '') })).filter(x => x.p) })) }));
  }
  /* 148b: للمدير العام من له صلاحية الاطلاع (perms) والفواتير المختار لها أصل (invs). وللموظف صاحب الصلاحية: الأصول للاطلاع وفواتيره (asset_emp) */
  let ASTM = { on: false, perms: [], invs: {} };
  function astMeta_(m, on) {
    const invs = {};
    ((m && m.invs) || []).forEach(x => { const v = { asset: String(x.asset || ''), type: String(x.type || 'other') }; invs[String(x.id)] = v; if (x.cid) invs[String(x.cid)] = v; });
    ASTM = { on: !!on, perms: ((m && m.perms) || []).map(String), invs: invs };
  }
  /* 151: «تقاريره»: المشاريع التي يرى الموظف تقاريرها ويعمل عليها ({موظف: [مشاريع]}). القاعدة هي التي تفلتر، وهذه للعرض في إعدادات الموظف والمعاينة */
  let REPP = null; /* null = لم تُحمَّل بعد أو تعذّر تحميلها */
  function permMap_(m) { const o = {}; Object.keys(m && typeof m === 'object' ? m : {}).forEach(e => { o[String(e)] = (Array.isArray(m[e]) ? m[e] : []).map(String); }); return o; }
  /* 180: مفتاحين مستقلين لكل مشروع: «التقرير» (REPP) و«الفواتير» (INVP، المشاريع اللي يرفع فواتيرها). يتحمّلون مع بعض من emp_perm_meta */
  let INVP = null;
  function permsMeta_(m) { if (!m || typeof m !== 'object' || !m.rep || typeof m.rep !== 'object' || !m.inv || typeof m.inv !== 'object') throw new Error('bad'); REPP = permMap_(m.rep); INVP = permMap_(m.inv); }
  /* 156: «ملاحظاتي» على الموظف، للمدير العام فقط ({id, emp, body, ts} من الأحدث). null = لم تُحمَّل أو تعذّر تحميلها */
  /* 163: البنوك بأسمائها. للمدير العام: القائمة بعدد فواتيرها والبطاقة اللي مع كل موظف. للموظف: البطاقة اللي معه أو null */
  let BANKS = null, MYBANK = null;
  function banks_(r) { if (!r || typeof r !== 'object') return; BANKS = { banks: (Array.isArray(r.banks) ? r.banks : []).map(b => ({ id: String(b.id), name: String(b.name || ''), legacy: !!b.legacy, n: Number(b.n) || 0 })), emps: r.emps && typeof r.emps === 'object' ? r.emps : {} }; }
  async function bankLoad_() {
    if (CRED.k) { try { banks_(await rpc('bank_list', { k: CRED.k })); } catch (e) {} }
    else if (CRED.t) { try { const r = await rpc('bank_me', { t: CRED.t }); MYBANK = r && r.id ? { id: String(r.id), name: String(r.name || '') } : null; } catch (e) {} }
  }
  /* 165: التعليمات (فيديوهات الاستلام). المدير العام: البنود والفيديوهات ومن يطّلع (howto_list)، والموظف: البنود لو مسموح له (howto_me، وإلا null) */
  /* 178: مستندات المشروع ({id, project, name, files, see, at}). المدير العام: الكل، والموظف: الظاهر له من مشاريع «تقاريره». null = لم تُحمَّل أو تعذّر تحميلها */
  let PDOCS = null;
  function pdocNorm_(l) { PDOCS = (Array.isArray(l) ? l : []).map(d => ({ id: String(d.id), project: String(d.project || ''), name: String(d.name || ''), files: (Array.isArray(d.files) ? d.files : []).map(String), see: !!d.see, at: String(d.at || '') })); }
  async function pdocLoad_() { try { pdocNorm_(await rpc('pdoc_list', { k: CRED.k || '', t: CRED.t || '' })); return true; } catch (e) { return false; } }
  let HOWTO = null;
  function howItems_(L) { return (Array.isArray(L) ? L : []).map(i => ({ id: String(i.id), name: String(i.name || ''), vids: (Array.isArray(i.vids) ? i.vids : []).map(v => ({ id: String(v.id), title: String(v.title || ''), url: String(v.url || '') })) })); }
  async function howLoad_() {
    /* فشل التحميل يخلي آخر نسخة (مثل البنوك)، والموظف يطلع له null بس لو القاعدة قالت إنه مو مسموح */
    if (CRED.k) { try { const r = await rpc('howto_list', { k: CRED.k }); HOWTO = { items: howItems_(r && r.items), emps: r && r.emps && typeof r.emps === 'object' ? r.emps : {} }; } catch (e) {} }
    else if (CRED.t) { try { const r = await rpc('howto_me', { t: CRED.t }); HOWTO = r && Array.isArray(r.items) ? { items: howItems_(r.items) } : null; } catch (e) {} }
  }
  /* 200: «العطايا»، للمدير العام فقط ({id, emp, type, what, amount أو null, date, photos} من الأحدث). null = لم تُحمَّل أو تعذّر تحميلها.
     202: inv رقم حركتها في العهدة (فاضي = دفعتها أنا مباشرة)، و src = كانت فاتورة واعتمدتها عطية (حالتها قبل: review أو ok) */
  let GIFTS = null;
  function gifts_(l) { GIFTS = (Array.isArray(l) ? l : []).map(g => ({ id: String(g.id), emp: String(g.emp), type: String(g.type || 'other'), what: String(g.what || ''), amount: g.amount == null ? null : Number(g.amount) || 0, date: String(g.date || ''), photos: (Array.isArray(g.photos) ? g.photos : []).map(String), inv: String(g.inv || ''), src: String(g.src || '') })); }
  async function giftsLoad_(k) { try { gifts_(await rpc('emp_gift', { k: k, op: 'list', a: {} })); } catch (e) {} }
  let ENOTES = null;
  function enotes_(l) { ENOTES = (Array.isArray(l) ? l : []).map(n => ({ id: String(n.id), emp: String(n.emp), body: String(n.body || ''), ts: String(n.ts || '') })); }
  /* 156: تنحمّل مع التحميل الكامل بالتوازي (مو داخل astLoad_ اللي تتكرر بعد عمليات الفواتير). لو فشلت تبقى القائمة اللي قبل */
  async function notesLoad_(k) { try { enotes_(await rpc('emp_note', { k: k, op: 'list', a: {} })); } catch (e) {} }
  async function astLoad_() {
    if (CRED.k) {
      try { astNorm_(await rpc('asset_list', { k: CRED.k })); } catch (e) {}
      try { astMeta_(await rpc('asset_meta', { k: CRED.k }), true); } catch (e) {}
      try { permsMeta_(await rpc('emp_perm_meta', { k: CRED.k })); } catch (e) {} /* 180: «التقرير» و«الفواتير». 151: «تقاريره» لكل موظف، للمدير العام فقط. لو فشل التحميل تبقى آخر قائمة صحيحة، ولو لم تُحمَّل أبداً تبقى null (لا تُعرض كأنها مطفية) */
    } else if (CRED.t) {
      try { const r = await rpc('asset_emp', { t: CRED.t }); astNorm_(r && r.on ? r.assets : []); astMeta_(r, r && r.on); } catch (e) { AST = []; astMeta_(null, false); }
    }
  }
  /* 148b: اختيار أصل للفاتورة بعد حفظها (مثل ربط الاتفاق). asset فارغ = فك الاختيار، undefined = لا تغيير */
  async function astAfter_(out, cred, ref, x, again) {
    if (!x || x.asset === undefined || !ref || !ASTM.on) return out;
    const cur = ASTM.invs[ref];
    if (!x.asset && !cur) return out;
    if (x.asset && cur && cur.asset === x.asset && cur.type === (x.assetType || 'other')) return out;
    try {
      await rpc('inv_asset_set', { k: cred.k || '', t: cred.t || '', ref: String(ref), asset: String(x.asset || ''), typ: String(x.assetType || 'other') }); await astLoad_();
      const o2 = again(); if (out.__dup) o2.__dup = true; if (out.__agrErr) o2.__agrErr = out.__agrErr; return o2;
    } catch (e) { out.__astErr = String((e && e.message) || e); return out; }
  }
  /* ربط الفاتورة بالاتفاق بعد حفظها (inv_agr_set). فشل الربط لا يفشّل الفاتورة: ترجع بعلامة __agrErr */
  async function agrAfter_(out, cred, ref, agr, again) {
    if (agr === undefined || agr === null || !ref) return out;
    if (!agr && !AGRMAP[ref]) return out;
    if (agr && AGRMAP[ref] === agr) return out;
    try {
      await rpc('inv_agr_set', { k: cred.k || '', t: cred.t || '', ref: String(ref), agr: String(agr) }); await agrLoad_();
      const o2 = again(); if (out.__dup) o2.__dup = true; return o2;
    } catch (e) { out.__agrErr = String((e && e.message) || e); return out; }
  }
  /* الإصدار 60: التحميل الخفيف (آخر 90 يوم). من 118 ما فيه رجوع للدوال القديمة admin_raw و emp_raw */
  async function loadAdmin(k) {
    CRED = { k: k };
    const r = await Promise.all([rpc('admin_raw2', { k: k, days: 90 }), agrLoad_(), astLoad_(), notesLoad_(k), giftsLoad_(k), bankLoad_(), howLoad_(), pdocLoad_()]);
    RAW = norm(r[0]); return RAW;
  }
  async function loadEmp(t) {
    CRED = { t: t };
    const r = await Promise.all([rpc('emp_raw2', { t: t, days: 90 }), agrLoad_(), astLoad_(), bankLoad_(), howLoad_(), pdocLoad_()]);
    RAW = norm(r[0]); return RAW;
  }

  function norm(r) {
    r.employees = (r.employees || []).map(e => ({ id: e.id, name: e.name, salary: Number(e.salary) || 0, max: Number(e.max) || 0,
      token: e.token || '', active: e.active !== false, track: !!e.track, attend: !!e.attend, guide: !!e.guide, lang: e.lang || 'ar', payDay: Number(e.payDay) || 28, payNext: !!e.payNext,
      stops: Array.isArray(e.stops) ? e.stops.filter(s => s && s.from).map(s => ({ from: String(s.from), to: String(s.to || ''), at: Number(s.at) || 0 })) : [] /* 141 */, from: /^\d{4}-\d{2}$/.test(e.from || '') ? e.from : '' /* 199: شهر إضافته */ }));
    r.guides = (r.guides || []).map(g => Object.assign({}, g, { points: Array.isArray(g.points) ? g.points : [], q: g.q && typeof g.q === 'object' ? g.q : null }));
    r.greads = (r.greads || []).map(x => Object.assign({}, x, { secs: Number(x.secs) || 0, wrong: Number(x.wrong) || 0 }));
    r.attendance = (r.attendance || []).map(x => Object.assign({}, x, { homeLat: x.homeLat == null ? null : Number(x.homeLat), homeLng: x.homeLng == null ? null : Number(x.homeLng), inLat: x.inLat == null ? null : Number(x.inLat), inLng: x.inLng == null ? null : Number(x.inLng),
      outLat: x.outLat == null ? null : Number(x.outLat), outLng: x.outLng == null ? null : Number(x.outLng), late: Number(x.late) || 0 }));
    r.logs = r.logs || [];
    r.fin = (r.fin || []).map(f => Object.assign({}, f, { amount: Number(f.amount) || 0, months: Number(f.months) || 0 }));
    r.tprojs = Array.isArray(r.tprojs) ? r.tprojs : []; /* 118: [الموظف، المشروع] من جدول المهام، للتنبيه بس */
    r.invoices = (r.invoices || []).map(x => Object.assign({}, x, { amount: Math.round((Number(x.amount) || 0) * 100) / 100,
      photos: Array.isArray(x.photos) ? x.photos : [] }));
    return r;
  }

  /* ---------- ملفات ---------- */
  function dataUrlBlob(d) {
    const m = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(String(d || ''));
    if (!m) throw new Error('الصورة غير صالحة');
    const bin = atob(m[2]), u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    if (u.length > 8 * 1024 * 1024) throw new Error('الصورة كبيرة، جرّب صورة أخرى');
    return new Blob([u], { type: m[1] });
  }
  function put(path, blob, type, onProgress) {
    return new Promise((res, rej) => {
      const x = new XMLHttpRequest();
      x.open('POST', SB_URL + '/storage/v1/object/' + BUCKET + '/' + path);
      x.setRequestHeader('apikey', SB_KEY);
      x.setRequestHeader('Authorization', 'Bearer ' + SB_KEY);
      x.setRequestHeader('Content-Type', type || blob.type || 'application/octet-stream');
      x.setRequestHeader('x-upsert', 'false');
      x.setRequestHeader('cache-control', 'max-age=31536000');
      /* الإصدار 87: لو ما تقدّم الرفع 45 ثانية (نت ضعيف أو مقطوع) يتوقف ويطلع خطأ واضح، بدل ما يعلّق بدون نهاية */
      let wd; const kick = () => { clearTimeout(wd); wd = setTimeout(() => { try { x.abort(); } catch (e) {} rej(new Error('تعذّر رفع الملف لضعف الاتصال. ما رُفع محفوظ، وإعادة المحاولة تُكمل الباقي')); }, 45000); };
      if (x.upload) x.upload.onprogress = ev => { kick(); if (onProgress && ev.lengthComputable) onProgress(ev.loaded / ev.total); };
      x.onloadend = () => clearTimeout(wd);
      kick();
      x.onload = () => {
        clearTimeout(wd);
        if (x.status >= 200 && x.status < 300) return res(path);
        let m = ''; try { m = JSON.parse(x.responseText).message || ''; } catch (e) {}
        rej(new Error(m || 'تعذّر رفع الملف، حاول مرة أخرى'));
      };
      x.onerror = () => { clearTimeout(wd); rej(new Error('لا يوجد اتصال، تأكد من الإنترنت وحاول مرة أخرى')); };
      x.ontimeout = () => rej(new Error('الاتصال تأخر، جرّب مرة ثانية'));
      x.send(blob);
    });
  }
  /* الصورة اللي ارتفعت ما ترتفع مرة ثانية لو أعاد المحاولة */
  const UPD = new Map();
  /* 179: رفع الإيصال مرة وحدة حتى لو انعادت المحاولة والرفع الأول ما خلص (الوعد نفسه، وينشال لو فشل) */
  const GUP = new Map();
  function giveUp_(k, d) {
    const key = d && d.pdf ? d.pdf : d;
    if (GUP.has(key)) return GUP.get(key);
    const p = d && d.pdf ? pdfUp_(k, '', d.pdf) : API.apiUploadImg(k, d);
    GUP.set(key, p); p.catch(() => GUP.delete(key));
    return p;
  }
  const thumbOf = p => /\.jpg$/.test(p) ? p.replace(/\.jpg$/, '_t.jpg') : '';
  async function makeThumb(blob) {
    let src;
    try { src = await createImageBitmap(blob); } catch (e) {
      src = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(blob); });
    }
    const w = src.width, h = src.height, s = Math.min(1, 480 / Math.max(w, h));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * s)); c.height = Math.max(1, Math.round(h * s));
    c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
    return new Promise(r => c.toBlob(r, 'image/jpeg', 0.72));
  }
  async function putImg(path, blob, onProg) {
    const t = thumbOf(path);
    const thumbJob = t ? makeThumb(blob).then(tb => tb ? put(t, tb, 'image/jpeg') : null).catch(() => null) : null;
    await Promise.all([put(path, blob, blob.type, onProg), thumbJob]);
    return path;
  }

  /* روابط الصور (من الإصدار 60): تطلع من دالة files بعد التحقق من الصلاحية، صالحة ساعة، وتنحفظ 50 دقيقة */
  const LS = 'urlc2', KEEP = 50 * 60000;
  try { localStorage.removeItem('urlc1'); } catch (e) {}
  let UC = {};
  try { UC = JSON.parse(localStorage.getItem(LS) || '{}') || {}; } catch (e) { UC = {}; }
  (function prune() { const n = Date.now(); Object.keys(UC).forEach(k => { if (!UC[k] || UC[k].x < n) delete UC[k]; }); })();
  let saveT;
  function saveUC() { clearTimeout(saveT); saveT = setTimeout(() => { try { localStorage.setItem(LS, JSON.stringify(UC)); } catch (e) {} }, 300); }
  const fresh = k => UC[k] && UC[k].x > Date.now();
  async function signMany(paths) {
    const need = Array.from(new Set(paths.filter(p => p && !fresh(p))));
    if (!need.length) return;
    for (let i = 0; i < need.length; i += 100) {
      const part = need.slice(i, i + 100);
      let j = null;
      try {
        const r = await fetch(FILES_URL, { method: 'POST', headers: { apikey: SB_KEY, 'Content-Type': 'application/json' },
          body: JSON.stringify(Object.assign({ op: 'sign', paths: part }, CRED)) });
        j = await r.json().catch(() => null);
        if (!r.ok) throw new Error((j && j.error) || 'تعذّر فتح الملف');
      } catch (e) { throw new Error(friendly(e)); }
      const x = Date.now() + KEEP, urls = (j && j.urls) || {};
      part.forEach(p => { if (urls[p]) UC[p] = { u: urls[p], x: x }; });
    }
    saveUC();
  }
  /* الإصدار 109: رابط الملف من الذاكرة لو ما قرب ينتهي، وإلا فاضي */
  const cachedUrl = p => (p && fresh(p) && UC[p].u) || '';
  async function fileUrl(path) {
    if (!path) throw new Error('لا توجد صورة');
    await signMany([path]);
    if (!UC[path] || !UC[path].u) throw new Error('تعذّر فتح الملف');
    return UC[path].u;
  }
  async function imgUrl(path) {
    if (!path) throw new Error('لا توجد صورة');
    const t = thumbOf(path);
    await signMany(t ? [path, t] : [path]);
    if (t && UC[t] && UC[t].u) return UC[t].u;
    if (!UC[path] || !UC[path].u) throw new Error('تعذّر فتح الملف');
    return UC[path].u;
  }
  async function prefetch(paths) {
    const ps = Array.from(new Set(paths.filter(Boolean))).slice(0, 150);
    if (!ps.length) return {};
    await signMany(ps.concat(ps.map(thumbOf).filter(Boolean)));
    const out = {};
    ps.forEach(p => {
      const t = thumbOf(p), u = (t && UC[t] && UC[t].u) || (UC[p] && UC[p].u) || '';
      if (u) { out[p] = u; const im = new Image(); im.decoding = 'async'; im.src = u; }
    });
    return out;
  }

  /* ---------- أدوات ---------- */
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()) + Date.now()).replace(/[^a-f0-9]/g, '').slice(0, 12);
  const nowMonth = () => RAW.today.slice(0, 7);
  function nextMonth_(mk) {
    let y = Number(mk.slice(0, 4)), m = Number(mk.slice(5, 7)) + 1;
    if (m === 13) { m = 1; y++; }
    return y + '-' + (m < 10 ? '0' : '') + m;
  }
  function monthsRange_(from, to) {
    const out = []; let mk = from, guard = 0;
    while (mk <= to && guard++ < 60) { out.push(mk); mk = nextMonth_(mk); }
    return out;
  }
  function monthLabel_(mk) { return MONTHS[Number(mk.slice(5, 7)) - 1] + ' ' + mk.slice(0, 4); }
  function addDay(d, n) {
    const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n);
    return x.toISOString().slice(0, 10);
  }
  /* الإصدار 109: الشهر اللي خلص وما انصرف وتغيّر بعده الراتب أو الحسبة، ينحسب بقيمه المحفوظة */
  function snap_(empId, mk) { return (RAW.snaps || []).filter(s => s.emp === empId && s.month === mk)[0] || null; }
  function settings_(src) {
    const s = src || RAW.settings || {};
    const g = (k, d) => { const v = s[k]; return v == null || v === '' || !isFinite(Number(v)) ? d : Number(v); };
    return { miss: g('MISS_SAR', DEF.miss), trust: g('TRUST_SAR', DEF.trust), star: g('STAR_SAR', DEF.star),
      starCap: g('STAR_CAP', DEF.starCap), clean: g('CLEAN_SAR', DEF.clean) };
  }
  function attCfg_() {
    const s = RAW.settings || {};
    return { start: s.WORK_START || '07:00', grace: Number(s.GRACE_MIN || 15), auto: (s.ATT_AUTO || '1') === '1', nout: (s.ATT_NOUT || '1') === '1' /* 166 */ };
  }
  function projMap_(ps) { const m = {}; ps.forEach(p => { m[p.id] = p.name; }); return m; }
  /* الإصدار 83: موعد صرف راتب الشهر لكل موظف (يوم + نفس الشهر أو الشهر اللي بعده) */
  function dueDate_(emp, mk) {
    let y = Number(mk.slice(0, 4)), m = Number(mk.slice(5, 7));
    if (emp.payNext) { m++; if (m > 12) { m = 1; y++; } }
    return y + '-' + String(m).padStart(2, '0') + '-' + String(Math.min(28, Math.max(1, emp.payDay || 28))).padStart(2, '0');
  }
  const rr2 = n => Math.round(n * 100) / 100;
  /* الإصدار 203: نص المبلغ بمنزلتين لو فيه كسور، والصحيح بدون كسور (مثل fmA في الواجهة) */
  function fa_(v) { const r = rr2(v) || 0; return r.toLocaleString('en-US', Number.isInteger(r) ? {maximumFractionDigits: 0} : {minimumFractionDigits: 2, maximumFractionDigits: 2}); }
  /* الإصدار 141: إيقاف الراتب (إجازة بدون راتب). الشهر موقوف إذا from <= الشهر < to، و to فاضي = موقوف للحين.
     الشهر الموقوف ما ينحسب ولا يطلع مستحق أو متأخر، وقسط السلفة يتأجل معه. الشهر المصروف يبقى مصروف */
  function stopOn_(emp, mk) { return (emp.stops || []).some(s => s.from <= mk && (!s.to || mk < s.to)); }
  function stopNow_(emp) { const s = (emp.stops || []).filter(x => !x.to)[0]; return s ? s.from : ''; }
  const fromP_ = p => Number((p.details && p.details.fromParts) || 0);
  function payDetails_(f) {
    const d = { base: f.base, bonus: f.bonus, max: f.max, /* 119: points و target انشالوا (ما تنقرا) */
      advance: f.advance, inst: f.inst, deds: f.deds, loanParts: f.loanParts, net: f.net };
    if (f.loanShort && Object.keys(f.loanShort).length) d.loanShort = f.loanShort; /* 196: المترحّل من القسط للشهر اللي بعده */
    return d;
  }
  /* الإصدار 83: الرواتب المتراكمة والدفعات. الدفعة تتوزع على أقدم راتب ما انصرف، والشهر اللي يكتمل يتقفل بصرف «سُدد بالدفعات» */
  /* الإصدار 85: كل دفعة لها شهر (اختياري). تتوزع على شهرها أول، وبعدها على أقدم شهر ما انسدد. extra = دفعة جديدة للمعاينة قبل الحفظ */
  /* الإصدار 198: شهر بدون راتب ولا حافز ولا سلفة ولا خصم (موظف ما له راتب) ما فيه شي ينصرف، فما يطلع مستحق ولا متأخر.
     الشرط على مكوّنات الشهر مو على الصافي: شهر أكلته السلفة صافيه صفر ولازم ينقفل عشان ينحسب القسط */
  function noDue_(f) {
    return !f.paid && !(f.base > 0) && !(f.bonus > 0) && !f.advance && !f.inst && !(f.deds || []).length && !Object.keys(f.loanShort || {}).length;
  }
  function salSt_(emp, fin, logs, now, extra) {
    const mine = fin.filter(f => f.emp === emp.id);
    const parts = mine.filter(f => f.kind === 'part').sort((a, b) => a.ts < b.ts ? -1 : a.ts > b.ts ? 1 : 0);
    if (extra) parts.push({ id: '_new', amount: extra.amount, month: extra.month || '', date: extra.date || null, note: extra.note || '', ts: '~' });
    const pays = mine.filter(f => f.kind === 'pay');
    const rows = monthsRange_(startMonth_(emp, logs, fin), now).map(mk => {
      const p = pays.filter(x => x.month === mk)[0];
      if (p) return { month: mk, label: monthLabel_(mk), closed: true, due: p.amount, cap: fromP_(p), via: !!(p.details && p.details.part), date: p.date, payId: p.id };
      if (stopOn_(emp, mk)) return { month: mk, label: monthLabel_(mk), closed: false, due: 0, cap: 0, stop: true }; /* 141 */
      const f = finMonth_(emp, fin, logs, mk);
      return { month: mk, label: f.label, closed: false, due: Math.max(0, f.net), cap: Math.max(0, f.net), dueDate: f.due, f: f };
    }).filter(r => !r.f || !noDue_(r.f)); /* 198 */
    const caps = rows.map(r => r.cap), got = rows.map(() => 0), totalCap = rr2(caps.reduce((x, y) => x + y, 0));
    let cum = 0;
    const hist = parts.map(p => {
      let r = p.amount; const al = [], ti = p.month ? rows.findIndex(x => x.month === p.month) : -1, order = ti >= 0 ? [ti] : [];
      rows.forEach((x, i) => { if (i !== ti) order.push(i); });
      order.forEach(i => {
        if (r <= 0 || caps[i] <= 0) return;
        const rest = got[i] > 0 || caps[i] < rows[i].cap, tk = rr2(Math.min(caps[i], r));
        caps[i] = rr2(caps[i] - tk); got[i] = rr2(got[i] + tk); r = rr2(r - tk); cum = rr2(cum + tk);
        al.push({ month: rows[i].month, label: rows[i].label, take: tk, done: caps[i] === 0, rest: rest });
      });
      return { id: p.id, date: p.date || null, amount: p.amount, month: p.month || '', note: p.note || '', al: al, extra: r, after: rr2(Math.max(0, totalCap - cum)) };
    });
    const open = [], months = rows.map((r, i) => {
      if (r.closed) return { month: r.month, label: r.label, due: r.due, paid: r.due, left: 0, closed: true, via: r.via, date: r.date, payId: r.payId };
      if (r.stop) return { month: r.month, label: r.label, due: 0, paid: 0, left: 0, closed: false, stop: true }; /* 141 */
      r.f.credit = got[i]; open.push(r.f);
      return { month: r.month, label: r.label, due: r.due, paid: got[i], left: rr2(r.due - got[i]), closed: false, dueDate: r.dueDate, full: r.due > 0 && got[i] >= r.due };
    });
    const due = rr2(months.reduce((x, m) => x + m.due, 0)), paid = rr2(months.reduce((x, m) => x + m.paid, 0));
    const real = hist.filter(h => h.id !== '_new');
    return { show: real.length > 0 || open.length > 1 || months.some(m => m.stop), open: open, months: months.slice(-12), parts: real.slice().reverse(), due: due, paid: paid, left: rr2(due - paid),
      lastPart: real.length ? real[real.length - 1].id : '', preview: extra ? hist[hist.length - 1] : null,
      close: extra ? months.filter(m => !m.closed && m.full).map(m => m.month) : [] };
  }
  /* الشهور اللي تنقفل بالدفعة (نفس الحساب في «دفعة راتب» واعتماد فاتورة «راتب موظف») */
  function closeParts_(st, emp) {
    return st.close.map(mk => {
      const f = st.open.filter(m => m.month === mk)[0], det = payDetails_(f);
      det.fromParts = Math.max(0, f.net);
      if (emp) { det.pn = 1; const msg = payMsg_(emp, RAW.fin, RAW.logs, mk, f); if (msg) { det.msg = msg; det.msgAuto = 1; } } /* 143 */
      return { month: mk, amount: Math.max(0, f.net), details: det };
    });
  }
  /* الإصدار 143: رسالة التحفيز مع صرف الراتب، من أرقام الموظف الفعلية في ذاك الشهر (بصوت المدير العام).
     فاضية لـ«متابعة فقط» واللي حافزه صفر. أي تغيير في نص هنا لازم يتغير معه نمطه في i18n/pats.tsv */
  function starsTx_(n) { return n === 1 ? 'موقف مميز واحد' : n === 2 ? 'موقفين مميزين' : n + (n <= 10 ? ' مواقف مميزة' : ' موقف مميز'); }
  function payMsg_(emp, fin, logs, mk, f) {
    f = f || finMonth_(emp, fin, logs, mk);
    const b = Number(f.bonus) || 0, max = Number(f.max) || 0;
    if (f.track || !(b > 0) || !(max > 0)) return '';
    const n = fa_;
    const c = calcMonth_(emp, logs, mk), s0 = startMonth_(emp, logs, fin), pm = prevMonth_(mk);
    if (b >= max) {
      let streak = 1, m = pm;
      while (m >= s0 && !stopOn_(emp, m)) { const x = finMonth_(emp, fin, logs, m); if (!(x.max > 0) || x.bonus < x.max) break; streak++; m = prevMonth_(m); }
      if (streak === 2) return 'الحافز كامل ' + n(b) + ' ريال للشهر الثاني ورا بعض. ثابت ما شاء الله، كمّل كذا.';
      if (streak > 2) return 'الحافز كامل ' + n(b) + ' ريال لـ' + streak + (streak <= 10 ? ' شهور' : ' شهر') + ' ورا بعض. ثابت ما شاء الله، كمّل كذا.';
      if (!c.misses) return 'ولا تقصير هالشهر، والحافز كامل ' + n(b) + ' ريال. كفو يا بطل، تستاهله.';
      return 'الحافز كامل ' + n(b) + ' ريال. كفو يا بطل، كمّل كذا.';
    }
    const pf = pm >= s0 && !stopOn_(emp, pm) ? finMonth_(emp, fin, logs, pm) : null, pb = pf && pf.max > 0 ? Number(pf.bonus) || 0 : null;
    if (pb != null && b > pb) return 'حافزك ' + n(b) + ' ريال، زاد ' + n(b - pb) + ' عن الشهر اللي فات. شغلك يتكلم عنك، وعقبال ما تاخذه كامل.';
    if (pb != null && b < pb) return 'حافزك ' + n(b) + ' ريال. الشهر اللي فات كان أحسن، وأعرف إنك تقدر ترجع له.';
    if (c.stars) return 'حافزك ' + n(b) + ' ريال، وسجّلت ' + starsTx_(c.stars) + ' هالشهر، وهذا اللي يفرّق. وعقبال ما تاخذه كامل.';
    return 'حافزك ' + n(b) + ' ريال جبته بفعلك. كفو يا بطل، وعقبال ما تاخذه كامل.';
  }
  /* بطاقة «تم تحويل راتبك» عند الموظف: آخر صرف وصله إشعاره (pn) وما ضغط «فهمت»، خلال 14 يوم */
  function payCard_(emp, fin, today) {
    const lim = new Date(Date.parse(today + 'T00:00:00Z') - 14 * 864e5).toISOString().slice(0, 10);
    const p = fin.filter(f => f.kind === 'pay' && f.emp === emp.id && f.details && f.details.pn && !f.details.quiet && !f.details.seen && (f.date || String(f.ts || '').slice(0, 10)) >= lim)
      .sort((x, y) => x.ts < y.ts ? 1 : x.ts > y.ts ? -1 : 0)[0];
    return p ? { id: p.id, label: monthLabel_(p.month), date: p.date || '', msg: String(p.details.msg || '') } : null;
  }
  function prevMonth_(mk) { let y = Number(mk.slice(0, 4)), m = Number(mk.slice(5, 7)) - 1; if (m < 1) { m = 12; y--; } return y + '-' + String(m).padStart(2, '0'); }
  /* الإصدار 85: الشهور اللي قبل بداية الحساب (12 شهر) وما لها صرف، عشان يقدر يسجّل راتب قديم على شهره */
  function prevMonths_(emp, fin, logs) {
    const out = []; let mk = startMonth_(emp, logs, fin);
    for (let i = 0; i < 12; i++) { mk = prevMonth_(mk); if (!isPaid_(fin, emp.id, mk)) { const f = finMonth_(emp, fin, logs, mk); out.push({ month: mk, label: f.label, net: f.net }); } }
    return out;
  }
  function isPaid_(fin, empId, mk) { return fin.some(f => f.kind === 'pay' && f.emp === empId && f.month === mk); }
  /* الإصدار 147: ما يُسجَّل بعد صرف راتب شهره (تقصير أو موقف مميز) لا يُقفل: القاعدة ترحّله (الزناد log_carry_t و att_log_day)
     لأول شهر لم يُصرف وغير موقوف، وتحفظ يومه الحقيقي في for. الحسبة تبقى على تاريخ الترحيل، و«مرة باليوم» على اليوم الحقيقي */
  const logDay_ = l => l.for || l.date;
  function carryTo_(emp, fin, date) {
    const mk = String(date || '').slice(0, 7);
    if (!emp || !isPaid_(fin, emp.id, mk)) return '';
    let m = mk;
    /* الإيقاف المفتوح (بدون نهاية) لا يُتخطى، وإلا يضيع السجل بعد سنتين. مثل att_log_day في القاعدة */
    for (let i = 0; i < 24; i++) { m = nextMonth_(m); if (!isPaid_(fin, emp.id, m) && !(emp.stops || []).some(x => x.to && x.from <= m && m < x.to)) break; }
    return m;
  }
  /* 147: «مرة باليوم» على اليوم الحقيقي حتى عبر الشهور: المحسوب هو الأقدم تاريخ احتساب، والمرحّل بعده لنفس اليوم والمعيار مكرر.
     الحسبة (calcMonth_) والقائمة (groups_) والإشعار (log_push_ins) على القاعدة نفسها */
  function firstDay_(logs) {
    const m = {};
    (logs || []).forEach(l => { if (l.type !== '-') return; const k = l.emp + '|' + logDay_(l) + '|' + l.crit; if (!m[k] || l.date < m[k]) m[k] = l.date; });
    return m;
  }
  /* الإصدار 199: الموظف الجديد يبدأ حسابه من شهر إضافته، وأي حركة أو تقصير أقدم يرجّع البداية له (نفس القاعدة في snap_open) */
  function startMonth_(emp, logs, fin) {
    let s = (RAW.settings && RAW.settings.START) || '2026-11';
    if (emp.from > s) s = emp.from;
    logs.forEach(l => { if (l.emp === emp.id && l.date.slice(0, 7) < s) s = l.date.slice(0, 7); });
    fin.forEach(f => { if (f.emp === emp.id && f.month && f.month < s) s = f.month; });
    return s;
  }
  /* الإصدار 111: قراءة المبلغ. لوحة الأرقام العربية في الآيفون تكتب «٫»، فتنقرا فاصلة عشرية مثل «.» و«،».
     «,» فاصلة عشرية إلا إذا بعدها 3 أرقام بالضبط (1,200 = ألف ومئتين)، و«٬» فاصل آلاف. كانت كلها تنحذف فالرقم يكبر (560٫58 تصير 56058) */
  function parseAmt_(v) {
    let s = String(v == null ? '' : v).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[\s٬]/g, '');
    s = s.replace(/[٫،]/g, '.').replace(/,(?=\d{3}(?!\d))/g, '').replace(/,/g, '.').replace(/[^\d.]/g, '');
    const i = s.indexOf('.');
    if (i >= 0) s = s.slice(0, i + 1) + s.slice(i + 1).replace(/\./g, '');
    if (!/\d/.test(s)) return NaN;
    return Math.round(Number(s) * 100) / 100;
  }
  /* 168: البند واسم المحل إجباريين (مثل القاعدة)، قبل رفع الصور عشان ما تنرفع صور فاتورة بتنرفض */
  const INV_CAT_OK_ = ['mat', 'tool', 'food', 'move', 'wage', 'other', 'sal', 'supinst', 'maint'];
  function invNeed_(x) {
    const c = INV_CAT_OK_.indexOf(String(x.cat || '')) >= 0 ? String(x.cat) : '';
    if (!c) throw new Error('اختر البند');
    if (c !== 'sal' && !String(x.vendor || '').trim()) throw new Error(c === 'wage' ? 'اكتب اسم المقاول أو الفني' : 'اكتب اسم المحل');
  }
  function cleanAmount_(v) {
    const n = parseAmt_(v);
    if (!(n > 0) || n > 1000000) throw new Error('اكتب المبلغ');
    return n;
  }
  function pick_(m) {
    let best = null, bv = 0;
    CRITERIA.forEach(c => { if ((m[c.n] || 0) > bv) { bv = m[c.n]; best = c; } });
    return best;
  }

  /* ---------- الحساب ---------- */
  function calcMonth_(emp, logs, mk) {
    const sn = snap_(emp.id, mk);
    if (sn) emp = Object.assign({}, emp, { max: Number(sn.max) || 0, track: !!sn.track });
    const st = sn ? settings_(sn.st || {}) : settings_();
    const seen = {}, mMap = {}, fd = firstDay_(logs);
    let misses = 0, trust = 0, stars = 0;
    logs.forEach(l => {
      if (l.emp !== emp.id || l.date.slice(0, 7) !== mk) return;
      if (l.type === '+') { if (l.crit === STAR_CRIT) stars++; return; }
      const k = logDay_(l) + '|' + l.crit; /* 147 */
      if (seen[k] || fd[l.emp + '|' + k] < l.date) return; /* مكرر لليوم الحقيقي في شهر قبله (مخالفة قبل الصرف) */
      seen[k] = true;
      if (heavy(l.crit)) trust++; else misses++;
      mMap[l.crit] = (mMap[l.crit] || 0) + (heavy(l.crit) ? 3 : 1);
    });
    const track = !!emp.track;
    const base = track ? 0 : (emp.max || 0);
    const deduct = misses * st.miss + trust * st.trust;
    const reward = track ? 0 : Math.min(stars * st.star, st.starCap);
    const clean = !track && misses + trust === 0 ? st.clean : 0;
    const bonus = track ? 0 : Math.max(0, base - deduct + reward + clean);
    const w = pick_(mMap);
    const starTxt = stars === 1 ? 'موقف مميز واحد' : stars === 2 ? 'موقفين مميزين' : stars + (stars <= 10 ? ' مواقف مميزة' : ' موقف مميز');
    return {
      month: mk, label: monthLabel_(mk), base: base, deduct: deduct, reward: reward, clean: clean, bonus: bonus,
      misses: misses + trust, trustMisses: trust, stars: stars, salary: emp.salary, total: emp.salary + bonus,
      max: base, settings: st, track: track,
      strength: stars ? { crit: 'مواقف مميزة', text: starTxt + ' هالشهر، يعطيك العافية.' } : null,
      improve: w ? { crit: w.n, text: w.bad } : null
    };
  }
  /* الإصدار 116: القسط ينحسب شهر شهر من بداية السلفة: الشهر المنصرف ياخذ اللي انخصم فعلاً، والشهر اللي ما انصرف ياخذ قسطه من الباقي.
     كانت كل الشهور المفتوحة تاخذ القسط كامل، فسلفة 1000 على شهرين تنخصم 1500 لو فيه ثلاث شهور مفتوحة */
  /* الإصدار 196: القسط ما يتعدّى المتاح من راتب الشهر (الراتب + الحافز − السلفة العادية − الخصومات). كان القسط ينخصم كامل حتى لو أكبر،
     فالصافي يطلع سالب والصرف بصفر، والقسط ينحسب مسدد كامل وتضيع الزيادة. الحين ينخصم بقدر المتاح، والباقي يترحّل ويضاف لقسط الشهر اللي بعده
     (carry). الشهور تمشي بالترتيب والسلف بترتيبها، فلو أكثر من سلفة بنفس الشهر الأقدم ياخذ أول. الشهر الموقوف بدون قسط والمترحّل يبقى.
     capOf(m) = المتاح للشهر m قبل الأقساط (للشهور اللي ما انصرفت)، والشهر المنصرف ياخذ اللي انخصم فعلاً.
     الصرف يحفظ المترحّل في details.loanShort، والصرف القديم بدونها = بدون ترحيل (القسط اللي ما انخصم يتأجل لآخر السلفة مثل قبل) */
  function loanDue_(emp, fin, mk, capOf) {
    const pays = {}; fin.forEach(f => { if (f.kind === 'pay' && f.emp === emp.id) pays[f.month] = f; });
    const allPays = fin.filter(f => f.kind === 'pay' && f.emp === emp.id), lp = (p, id) => Number((p.details && p.details.loanParts && p.details.loanParts[id]) || 0);
    /* المسددة كاملة ما تدخل (عشان سلفة قديمة ما تبعّد بداية الحساب)، والترتيب بالبداية ثم التاريخ */
    const loans = fin.filter(f => f.kind === 'loan' && f.emp === emp.id && f.start <= mk && allPays.reduce((s, p) => s + lp(p, f.id), 0) < f.amount)
      .sort((a, b) => a.start < b.start ? -1 : a.start > b.start ? 1 : String(a.ts || a.date) < String(b.ts || b.date) ? -1 : 1), parts = {}, short = {}; let total = 0;
    if (!loans.length) return { total: 0, parts: parts, short: short };
    const st = {}; loans.forEach(l => { st[l.id] = { rem: l.amount, carry: 0, per: Math.ceil(l.amount / l.months) }; });
    const first = loans.reduce((a, l) => l.start < a ? l.start : a, mk);
    monthsRange_(first, mk).forEach(m => {
      const p = m !== mk ? pays[m] : null, stop = !p && stopOn_(emp, m); /* 141: الشهر الموقوف بدون قسط */
      let cap = p || stop ? Infinity : Math.max(0, capOf ? Number(capOf(m)) : Infinity);
      loans.forEach(l => {
        if (l.start > m) return;
        const s = st[l.id]; if (s.rem <= 0) return;
        const sched = rr2(Math.min(s.per + s.carry, s.rem));
        /* شهر بعده انصرف قبله وخصم من نفس السلفة: القسط ما يتعدّى الباقي بعد اللي انخصم هناك (ما ينخصم أكثر من مبلغ السلفة) */
        const later = p || stop ? 0 : allPays.reduce((x, q) => q.month > m ? x + lp(q, l.id) : x, 0);
        const take = p ? lp(p, l.id) : stop ? 0 : rr2(Math.max(0, Math.min(sched, cap, s.rem - later)));
        if (!p && !stop) cap = rr2(cap - take);
        if (p) s.carry = Number((p.details && p.details.loanShort && p.details.loanShort[l.id]) || 0);
        else if (!stop) s.carry = rr2(Math.max(0, sched - take));
        s.rem = rr2(s.rem - take);
        if (m === mk && take > 0) { parts[l.id] = take; total = rr2(total + take); }
        if (m === mk && !stop && s.carry > 0) short[l.id] = s.carry;
      });
    });
    return { total: total, parts: parts, short: short };
  }
  /* 196: المتاح من راتب الشهر قبل أقساط السلف (للشهور اللي ما انصرفت) */
  function availNoLoan_(emp, fin, logs, mk) {
    const sn = snap_(emp.id, mk), sal = sn ? Number(sn.salary) || 0 : emp.salary, c = calcMonth_(emp, logs, mk);
    const adv = fin.filter(f => f.kind === 'adv' && f.emp === emp.id && f.month === mk).reduce((s, f) => s + f.amount, 0);
    const ded = fin.filter(f => f.kind === 'ded' && f.emp === emp.id && f.month === mk).reduce((s, f) => s + f.amount, 0);
    return rr2(sal + c.bonus - adv - ded);
  }
  function finMonth_(emp, fin, logs, mk) {
    const pay = fin.filter(f => f.kind === 'pay' && f.emp === emp.id && f.month === mk)[0];
    if (pay && pay.details) {
      const d = pay.details;
      return { month: mk, label: monthLabel_(mk), paid: true, paidAmount: pay.amount, paidDate: pay.date, payId: pay.id, due: dueDate_(emp, mk), fromParts: fromP_(pay), viaParts: !!d.part,
        base: d.base, bonus: d.bonus, max: d.max,
        advance: d.advance, inst: d.inst, deds: d.deds || [], loanParts: d.loanParts || {}, net: d.net, warn10: false, track: !!emp.track };
    }
    const c = calcMonth_(emp, logs, mk);
    const sn = snap_(emp.id, mk), sal = sn ? Number(sn.salary) || 0 : emp.salary;
    const advance = fin.filter(f => f.kind === 'adv' && f.emp === emp.id && f.month === mk).reduce((s, f) => s + f.amount, 0);
    const dedA = fin.filter(f => f.kind === 'ded' && f.emp === emp.id && f.month === mk).reduce((s, f) => s + f.amount, 0);
    const cache = {}, due = loanDue_(emp, fin, mk, m => m === mk ? sal + c.bonus - advance - dedA : (m in cache ? cache[m] : (cache[m] = availNoLoan_(emp, fin, logs, m)))); /* 196 */
    const deds = fin.filter(f => f.kind === 'ded' && f.emp === emp.id && f.month === mk).map(f => ({ note: f.note, amount: f.amount }));
    const dedT = deds.reduce((s, f) => s + f.amount, 0);
    return { month: mk, label: monthLabel_(mk), paid: false, due: dueDate_(emp, mk),
      base: sal, bonus: c.bonus, max: c.max,
      advance: advance, inst: due.total, deds: deds, loanParts: due.parts, loanShort: due.short,
      net: sal + c.bonus - advance - due.total - dedT,
      warn10: due.total + dedT > sal * 0.1, track: sn ? !!sn.track : !!emp.track };
  }
  function loanBalances_(emp, fin) {
    const pays = fin.filter(f => f.kind === 'pay' && f.emp === emp.id);
    return fin.filter(f => f.kind === 'loan' && f.emp === emp.id).map(l => {
      const paid = pays.reduce((s, p) => s + ((p.details && p.details.loanParts && p.details.loanParts[l.id]) || 0), 0);
      return { id: l.id, date: l.date, amount: l.amount, months: l.months, per: Math.ceil(l.amount / l.months),
        paid: paid, remaining: Math.max(0, l.amount - paid), note: l.note };
    }).filter(l => l.remaining > 0);
  }
  function txList_(rows) {
    return rows.slice().sort((a, b) => a.ts < b.ts ? 1 : a.ts > b.ts ? -1 : 0).map(f => ({
      id: f.id, date: f.date, ts: f.ts || '', kind: f.kind, amount: f.amount, months: f.months, start: f.start, via: !!(f.details && f.details.part), fromParts: fromP_(f),
      month: f.month, label: f.month ? monthLabel_(f.month) : (f.start ? monthLabel_(f.start) : ''), note: f.note }));
  }
  /* الإصدار 117: مبلغ كل موقف في القائمة نفس اللي انحسب في الحافز (calcMonth_): المعيار ينحسب مرة باليوم،
     والمكافأة تقف عند حدها بالشهر، والمبالغ من إعدادات الشهر المثبتة. المكرر يبقى ظاهر بعلامة ومبلغه صفر */
  function groups_(rows, all) {
    const map = {}, order = [], seen = {}, acc = {}, fd = firstDay_(all || rows);
    rows.forEach(l => {
      if (l.type === '+' && l.crit !== STAR_CRIT) return;
      const mk = l.date.slice(0, 7), sn = snap_(l.emp, mk), st = sn ? settings_(sn.st || {}) : settings_();
      const g = l.group + l.type;
      if (!map[g]) { map[g] = { id: l.group, date: logDay_(l), type: l.type, crits: [], note: l.note, notes: [], photos: [], pts: 0, dup: false, over: false, at: '', seen: '', unseen: false,
        acc: l.for ? monthLabel_(mk) : '' /* 147: اليوم الحقيقي، وشهر الاحتساب لو ترحّل */ }; order.push(g); }
      if (l.type === '+') {
        const ak = l.emp + '|' + mk, got = acc[ak] || 0, add = Math.max(0, Math.min(st.star, st.starCap - got));
        acc[ak] = got + add; map[g].pts += add; if (add < st.star) map[g].over = true;
        return;
      }
      map[g].crits.push(l.crit);
      (Array.isArray(l.photos) ? l.photos : []).forEach(p => { if (map[g].photos.indexOf(p) < 0) map[g].photos.push(p); }); /* 174 */
      /* الإصدار 121: لكل معيار ملاحظته (متابعة الأعمال لها ملاحظة لحالها)، ووقت الإشعار ووقت «فهمت» */
      const nt = String(l.note || '').trim();
      if (nt && map[g].notes.indexOf(nt) < 0) map[g].notes.push(nt);
      map[g].note = map[g].notes.join('\n');
      if (l.at) { if (!map[g].at || l.at < map[g].at) map[g].at = l.at; if (!l.seen) map[g].unseen = true; else if (l.seen > map[g].seen) map[g].seen = l.seen; }
      const k = l.emp + '|' + logDay_(l) + '|' + l.crit; /* 147 */
      if (seen[k] || fd[k] < l.date) { map[g].dup = true; return; }
      seen[k] = true;
      map[g].pts -= heavy(l.crit) ? st.trust : st.miss;
    });
    /* الإصدار 115: الصفوف جاية بالأقدم أول (التاريخ ثم وقت التسجيل)، فنقلبها قبل الترتيب عشان داخل اليوم الواحد يطلع الأحدث فوق */
    order.forEach(g => { const x = map[g]; if (x.unseen) x.seen = ''; delete x.unseen; delete x.notes; });
    return order.map(g => map[g]).reverse().sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : 0);
  }
  /* العهدة: c باقي معه، o له لديك من حسابه الخاص، t كل اللي له عندك */
  function invParts_(rows, empId) {
    let g = 0, rt = 0, sd = 0, cash = 0, own = 0, rf = 0, gf = 0;
    rows.forEach(x => {
      if (!x.emp || x.emp !== empId || x.status !== 'ok') return;
      if (x.kind === 'give') { if (x.paidBy === 'own') sd += x.amount; else if (x.paidBy === 'ret') rt += x.amount; else if (x.paidBy === 'out') gf += x.amount; /* 202: عطية من العهدة */ else g += x.amount; }
      else if (x.paidBy === 'own') own += x.amount; /* 190: مرتجع فاتورة من حسابه الخاص بالسالب، ينقص اللي له */
      else if (x.paidBy !== 'card') { if (x.amount < 0) rf -= x.amount; else cash += x.amount; } /* 190: مرتجع كاش يرجع للعهدة */
    });
    const r2 = n => Math.round(n * 100) / 100;
    const rawO = own - sd, o = Math.max(0, rawO), c = g - rt - cash - gf + rf + Math.max(0, -rawO);
    return { c: r2(c), o: r2(o), t: r2(o), g: r2(g), rt: r2(rt), cash: r2(cash), own: r2(own), sd: r2(sd), rf: r2(rf), gf: r2(gf) };
  }
  /* 190: فواتير الموظف اللي يقدر يسجّل عليها مرتجع (معتمدة، آخر 60 يوم، مو راتب ولا حوالة ولا اتفاق، وباقي فيها مبلغ) */
  function retCands_(rows, empId, pmap) {
    const lim = (Number(RAW.nowMs) || Date.parse(String(RAW.today || '') + 'T23:59:59+03:00') || Date.now()) - 60 * 864e5 + 36e5, used = {}; /* الوقت من القاعدة، وساعة احتياط عشان ما تطلع فاتورة ترفضها القاعدة (now() - 60 يوم) */
    rows.forEach(x => { if (x.retOf && (x.status === 'ok' || x.status === 'review')) used[x.retOf] = (used[x.retOf] || 0) - x.amount; });
    return rows.filter(x => x.emp === empId && x.kind === 'inv' && x.status === 'ok' && !x.retOf && x.amount > 0 && !x.xfer && x.cat !== 'sal' && !x.salEmp && !AGRMAP[x.id]
        && Date.parse(String(x.ts || '').replace(' ', 'T') + (/[zZ+]/.test(String(x.ts || '').slice(10)) ? '' : '+03:00')) >= lim)
      .map(x => ({ id: x.id, desc: x.desc, amount: x.amount, left: Math.round((x.amount - (used[x.id] || 0)) * 100) / 100, ts: x.ts, paidBy: x.paidBy || 'cash',
        bankName: x.paidBy === 'card' ? String(x.bankName || '') : '', pname: x.project ? (pmap[x.project] || '') : '', vendor: x.vendor || '' }))
      .filter(x => x.left > 0).sort((a, b) => a.ts < b.ts ? 1 : a.ts > b.ts ? -1 : 0).slice(0, 300);
  }
  function invOut_(x, pmap) {
    return { id: x.id, ts: x.ts, emp: x.emp, kind: x.kind, amount: x.amount, desc: x.desc, project: x.project,
      pname: x.project ? (pmap[x.project] || '') : '', nph: x.photos.length, photos: x.photos, status: x.status, reason: x.reason,
      method: x.method || '', warrantyUntil: x.warrantyUntil || '', vendor: x.vendor || '', cat: x.cat || '', salEmp: x.cat === 'sal' ? (x.salEmp || '') : '', task: x.task || '', taskDeleted: !!x.taskDeleted,
      paidBy: ['card', 'own', 'ret', 'out'].indexOf(x.paidBy) >= 0 ? x.paidBy : 'cash', oldAmount: x.oldAmount == null ? null : Number(x.oldAmount), agr: AGRMAP[x.id] || '' /* 145 */,
      bank: x.paidBy === 'card' ? String(x.bank || '') : '', bankName: x.paidBy === 'card' ? String(x.bankName || '') : '' /* 163 */, xfer: String(x.xfer || '') /* 177: رقم الحوالة لسطرها */, retOf: String(x.retOf || '') /* 190: مرتجع */ };
  }

  function empPayload_(emp) {
    const logs = RAW.logs, fin = RAW.fin, now = nowMonth(), todayS = RAW.today;
    const pmap = projMap_(RAW.projects);
    const mine = logs.filter(l => l.emp === emp.id);
    const inv = RAW.invoices.filter(x => x.emp === emp.id);
    return {
      id: emp.id,
      name: emp.name,
      today: todayS,
      month: calcMonth_(emp, logs, now),
      fin: finMonth_(emp, fin, logs, now), noSal: noDue_(finMonth_(emp, fin, logs, now)) && !stopOn_(emp, now), /* 198 */
      sal: salSt_(emp, fin, logs, now),
      stop: stopNow_(emp), stopNow: stopOn_(emp, now), /* 141 */
      payMsg: payCard_(emp, fin, todayS), /* 143 */
      entries: groups_(mine.filter(l => l.date.slice(0, 7) === now), mine),
      /* الإصدار 121: مخالفات اليوم اللي وصله إشعارها وما ضغط «فهمت» (تختفي 12 الليل بتوقيت الرياض) */
      viol: mine.filter(l => l.type === '-' && l.at && !l.seen && l.at.slice(0, 10) === todayS)
        .sort((a, b) => a.at < b.at ? -1 : a.at > b.at ? 1 : 0).map(l => ({ id: l.id, crit: l.crit, note: l.note || '', at: l.at, photos: Array.isArray(l.photos) ? l.photos : [] })),
      history: monthsRange_(startMonth_(emp, logs, fin), now).reverse().filter(mk => !noDue_(finMonth_(emp, fin, logs, mk))).map(mk => { /* 198 */
        const f = finMonth_(emp, fin, logs, mk);
        return { month: mk, label: monthLabel_(mk), bonus: f.bonus, net: f.net,
          paid: f.paid, paidAmount: f.paidAmount, paidDate: f.paidDate, stop: !f.paid && stopOn_(emp, mk) };
      }),
      loans: loanBalances_(emp, fin),
      tx: txList_(fin.filter(f => f.emp === emp.id)).slice(0, 30),
      rules: settings_(),
      team: (RAW.team || []).filter(t => t.id !== emp.id).map(t => ({ id: t.id, name: t.name })),
      projects: RAW.projects.filter(p => !p.archived).map(p => ({ id: p.id, name: p.name })),
      /* 152، ومن 180: مشاريع الفاتورة = مفتاح «الفواتير». للموظف العلامة inv من القاعدة (rep لو القاعدة قبل 180)، وفي معاينة المدير العام من INVP */
      myBank: CRED.k ? (() => { const b = BANKS && BANKS.emps[emp.id] && BANKS.banks.find(v => v.id === BANKS.emps[emp.id]); return b ? { id: b.id, name: b.name } : null; })() : MYBANK, /* 163 */
      howto: CRED.k ? (HOWTO && HOWTO.emps[emp.id] ? HOWTO.items : null) : (HOWTO ? HOWTO.items : null), /* 165 */
      /* 178: في معاينتي يطلع للموظف الظاهر له بس من مشاريع «تقاريره»، مثل ما ترجّعه القاعدة له */
      pdocs: !PDOCS ? [] : CRED.k ? PDOCS.filter(d => d.see && (!REPP || (REPP[emp.id] || []).indexOf(d.project) >= 0)).map(d => Object.assign({}, d, { see: false })) : PDOCS,
      invProjects: RAW.projects.filter(p => !p.archived && (CRED.k ? (!INVP || (INVP[emp.id] || []).indexOf(p.id) >= 0) : 'inv' in p ? p.inv !== false : p.rep !== false)).map(p => ({ id: p.id, name: p.name })), /* 180: مفتاح «الفواتير» */
      attend: !!emp.attend,
      alerts: (RAW.alerts || []).filter(a => a.kind === 'task'),
      lang: emp.lang || 'ar',
      guides: RAW.guides.map(g => {
        const r = RAW.greads.filter(x => x.guide === g.id && x.emp === emp.id)[0] || {};
        return { id: g.id, project: g.project || '', ts: g.ts, title: g.title, points: g.points, q: g.q ? { text: g.q.text || '', opts: g.q.opts || [] } : null, /* 155: مشروع التوجيه */
          done: r.done || '', opened: r.opened || '' };
      }).filter(g => RAW.greads.some(x => x.guide === g.id && x.emp === emp.id) && (!CRED.k || !g.project || !REPP || (REPP[emp.id] || []).indexOf(g.project) >= 0)), /* 155: معاينتي مثل اللي يوصله من القاعدة */
      att: RAW.attendance.filter(x => x.emp === emp.id),
      attCfg: attCfg_(),
      agrs: AGR, /* 145 */
      assets: AST, astOn: ASTM.on, astInvs: ASTM.invs, /* 148b: للموظف صاحب صلاحية الأصول فقط */
      inv: Object.assign(invParts_(inv, emp.id), { balance: invParts_(inv, emp.id).c, owed: invParts_(inv, emp.id).t,
        items: inv.slice().reverse().slice(0, 60).map(x => invOut_(x, pmap)), retCands: retCands_(inv, emp.id, pmap) /* 190 */ })
    };
  }

  function adminPayload_() {
    const emps = RAW.employees.filter(e => e.active);
    const logs = RAW.logs, fin = RAW.fin, now = nowMonth(), todayS = RAW.today;
    const projects = RAW.projects, pmap = projMap_(projects);
    const bal = {};
    const parts = {};
    emps.forEach(e => { parts[e.id] = invParts_(RAW.invoices, e.id); bal[e.id] = parts[e.id].c; });
    return {
      inv: { bal: bal, parts: parts, items: (ms => RAW.invoices.slice().reverse().map(x => Object.assign(invOut_(x, pmap), { matched: ms.has(x.id) })))(new Set(RAW.matched || [])) },
      attendance: RAW.attendance,
      deleted: (RAW.deleted || []).map(z => { const r = z.row || {}, e = empById(r.emp);
        return { id: z.id, tbl: z.tbl, rid: z.rid, at: z.at || '', back: z.back || '', emp: e ? e.name : '', amount: Math.round((Number(r.amount) || 0) * 100) / 100,
          kind: r.kind || '', status: r.status || '', desc: z.tbl === 'invoices' ? (r.descr || '') : z.tbl === 'proj_ideas' ? (r.text || '') : (r.note || ''), month: r.month || r.start || '', project: pmap[r.project] || '' }; }),
      /* الإصدار 110: الكراسة. أفكار المدير لكل مشروع، ترجع له بس */
      ideas: (RAW.ideas || []).map(x => ({ id: x.id, proj: x.proj, text: x.text || '', status: x.status, out: x.out || '', ts: Number(x.ts) || 0, archAt: Number(x.archAt) || 0 })),
      attCfg: attCfg_(),
      alerts: RAW.alerts || [],
      guides: RAW.guides.map(g => ({ id: g.id, project: g.project || '', ts: g.ts, title: g.title, points: g.points, q: g.q, /* 155 */
        reads: RAW.greads.filter(x => x.guide === g.id).map(x => Object.assign({ name: (empById(x.emp) || {}).name || '' }, x)) })),
      projects: projects.map(p => ({ id: p.id, name: p.name, archived: p.archived, budget: Number((RAW.budgets || {})[p.id]) || 0 })),
      criteria: CRITERIA.map(c => ({ n: c.n, s: c.s, short: c.short })),
      today: todayS,
      yesterday: addDay(todayS, -1),
      month: monthLabel_(now),
      settings: settings_(),
      backup: { auto: String((RAW.settings || {}).BACKUP_AUTO_AT || ''), dl: String((RAW.settings || {}).BACKUP_DL_AT || '') }, /* 144 */
      agrs: AGR, /* 145 */
      assets: AST, /* 148 */
      astPerms: ASTM.perms, astInvs: ASTM.invs, /* 148b */
      repPerms: REPP, /* 151 */
      invPerms: INVP, /* 180 */
      empNotes: ENOTES, /* 156 */
      empGifts: GIFTS, /* 200 */
      banks: BANKS ? BANKS.banks : null, empBank: BANKS ? BANKS.emps : {}, /* 163 */
      howto: HOWTO ? HOWTO.items : null, howEmps: HOWTO ? HOWTO.emps : {}, /* 165 */
      pdocs: PDOCS, /* 178 */
      employees: emps.map(e => {
        const mine = logs.filter(l => l.emp === e.id);
        const sal = salSt_(e, fin, logs, now);
        return {
          id: e.id, name: e.name, salary: e.salary, max: e.max, token: e.token, track: e.track, attend: e.attend, guide: e.guide, lang: e.lang, payDay: e.payDay, payNext: e.payNext, stop: stopNow_(e), stops: e.stops, sal: sal, prevMonths: prevMonths_(e, fin, logs), seen: (RAW.seen || {})[e.id] || 0, left: (RAW.left || {})[e.id] || 0,
          month: calcMonth_(e, logs, now),
          recent: groups_(mine).slice(0, 15),
          unpaid: sal.open,
          loans: loanBalances_(e, fin),
          tx: txList_(fin.filter(f => f.emp === e.id)),
          tprojs: RAW.tprojs.filter(x => x[0] === e.id).map(x => x[1])
        };
      })
    };
  }

  /* الإصدار 74: لو انحفظت العملية وفشل التحديث بعدها، ترجع البيانات القديمة مع علامة __stale بدل ما يطلع خطأ */
  async function reloadAdmin(k, r) {
    let out;
    try { await loadAdmin(k); out = adminPayload_(); }
    catch (e) { out = adminPayload_(); out.__stale = true; }
    if (r && r.dup) out.__dup = true;
    return out;
  }
  async function reloadEmp(t, r) {
    let out;
    try { out = await API.apiEmp(t); }
    catch (e) { const emp = RAW && empById(RAW.me); if (!emp) throw e; out = empPayload_(emp); out.__stale = true; }
    if (r && r.dup) out.__dup = true;
    return out;
  }
  /* الإصدار 76: العملية وتحديث البيانات في طلب واحد (admin_exec2 و emp_exec2). من 118 ما فيه رجوع للطريقة القديمة */
  /* extra: حقول تنرسل بدون ما تدخل في رقم الطلب (179: مسارات الإيصالات، لأن المسار يتغير لو انرفع الملف من جديد) */
  function exec2(fn, args, op, a, extra) {
    return withRid(x => rpc(fn, Object.assign({}, args, { op: op, a: extra ? Object.assign({}, x, extra) : x, days: 90 })), op, a || {});
  }
  async function adminDo(k, op, a, extra) {
    const x2 = await exec2('admin_exec2', { k: k }, op, a, extra);
    CRED = { k: k }; RAW = norm(x2.raw);
    if (/^inv_|^del_restore$/.test(op)) { await agrLoad_(); await astLoad_(); if (op !== 'inv_match') await bankLoad_(); } /* 145: المدفوع يتغير مع الاعتماد والحذف. 149: وسجل الأصل يتبع اعتماد الفاتورة */
    if (NOTIFY.indexOf(op) >= 0) flush();
    const out = adminPayload_();
    if (x2.r && x2.r.dup) out.__dup = true;
    return out;
  }
  async function empDo(t, op, a) {
    const x2 = await exec2('emp_exec2', { t: t }, op, a);
    CRED = { t: t }; RAW = norm(x2.raw);
    if (/^inv_/.test(op)) { await agrLoad_(); await astLoad_(); await bankLoad_(); } /* 145، 149، 163 */
    flush();
    const emp = empById(RAW.me);
    if (!emp) throw new Error('الرابط غير صالح');
    const out = empPayload_(emp);
    if (x2.r && x2.r.dup) out.__dup = true;
    return out;
  }
  const empById = id => RAW.employees.filter(e => e.id === id)[0];

  async function attDo(token, op, dataUrl, pos, project) {
    const paths = await empUpload(token, [dataUrl], 1);
    const p = pos || {};
    return empDo(token, op, { photo: paths[0], lat: p.lat == null ? '' : String(p.lat), lng: p.lng == null ? '' : String(p.lng),
      acc: p.acc == null ? '' : String(Math.round(p.acc)), project: project || '' });
  }
  async function pdfUp_(k, t, file, onProgress) {
    if (UPD.has(file)) return UPD.get(file);
    if (file.size > 20 * 1024 * 1024) throw new Error('حجم الملف أكبر من 20 ميغابايت');
    const r = await rpc('rep_ticket', { k: k || '', t: t || '', kind: 'doc', ext: 'pdf' });
    const p = await put(r.path, file, 'application/pdf', onProgress);
    UPD.set(file, p);
    return p;
  }
  function addMonths_(ymd, n) {
    const y = Number(ymd.slice(0, 4)), m = Number(ymd.slice(5, 7)) - 1 + n, dd = Number(ymd.slice(8, 10));
    const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    return new Date(Date.UTC(y, m, Math.min(dd, last))).toISOString().slice(0, 10);
  }
  async function empUpload(token, dataUrls, max, onProg) {
    const list = (Array.isArray(dataUrls) ? dataUrls : [dataUrls]).filter(Boolean).slice(0, max);
    const pr = list.map(d => UPD.has(d) ? 1 : 0), tell = () => { if (onProg) onProg(pr.filter(v => v >= 1).length, list.length, Math.round(pr.reduce((a, v) => a + v, 0) / (list.length || 1) * 100)); };
    tell();
    return Promise.all(list.map(async (d, i) => {
      if (d && d.pdf) { /* الإصدار 107: مرفق PDF بتذكرة الملفات */
        if (UPD.has(d.pdf)) { pr[i] = 1; tell(); return UPD.get(d.pdf); }
        const pp = await pdfUp_('', token, d.pdf, v => { pr[i] = Math.min(v, 0.99); tell(); });
        pr[i] = 1; tell();
        return pp;
      }
      if (UPD.has(d)) return UPD.get(d);
      const blob = dataUrlBlob(d);
      if (blob.size > 5 * 1024 * 1024) throw new Error('الصورة كبيرة، جرّب صورة أخرى');
      const r = await eexec(token, 'ticket', {});
      const p = await putImg(r.path, blob, v => { pr[i] = Math.min(v, 0.99); tell(); });
      UPD.set(d, p); pr[i] = 1; tell();
      return p;
    }));
  }

  /* ---------- الواجهات ---------- */
  const API = {
    async apiAdmin(k) { await loadAdmin(k); return adminPayload_(); },

    async apiAdd(k, x) {
      if (!RAW || CRED.k !== k) await loadAdmin(k);
      if (!RAW.employees.some(e => e.id === x.emp)) throw new Error('اختر الموظف');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(x.date || ''))) throw new Error('التاريخ غير صحيح');
      const carry = carryTo_(empById(x.emp), RAW.fin, x.date); /* 147: الشهر المصروف لا يقفل التسجيل، يُرحَّل */
      let misses = (x.misses || []).filter((c, i, a) => a.indexOf(c) === i && CRITERIA.some(k2 => k2.n === c));
      const starNote = x.star ? String(x.star.note || '').trim().slice(0, 300) : '';
      if (x.star && !starNote) throw new Error('اكتب ما قام به في الموقف المميز');
      /* الإصدار 121: ملاحظة لكل معيار (x.notes)، واللي ما له ملاحظة ياخذ العامة */
      const notes = x.notes && typeof x.notes === 'object' ? x.notes : {};
      const gen = String(x.note || '').trim().slice(0, 300);
      const noteOf = c => Object.prototype.hasOwnProperty.call(notes, c) ? String(notes[c] || '').trim().slice(0, c === FOLLOW ? 1000 : 300) : gen;
      const day = RAW.logs.filter(l => l.emp === x.emp && logDay_(l) === x.date && l.type === '-');
      const sameDay = day.map(l => l.crit);
      /* «متابعة الأعمال الموكلة» متسجلة بنفس اليوم: الأعمال الجديدة تنضاف لملاحظتها بدون خصم جديد */
      let append = null;
      if (misses.indexOf(FOLLOW) >= 0 && sameDay.indexOf(FOLLOW) >= 0) {
        const old = day.filter(l => l.crit === FOLLOW && !/^bad/.test(l.group || '')).pop();
        const have = String(old ? old.note || '' : '').split('\n').map(s => s.trim());
        const add = noteOf(FOLLOW).split('\n').map(s => s.trim()).filter((s, i, a) => s && have.indexOf(s) < 0 && a.indexOf(s) === i).join('\n');
        if (old && add && !isPaid_(RAW.fin, old.emp, old.date.slice(0, 7))) append = { id: old.id, add: add }; /* 147: مخالفة قبل الصرف في شهر مصروف مقفلة، لا يُضاف إليها */
      }
      const before = misses.length;
      misses = misses.filter(c => sameDay.indexOf(c) < 0);
      const skipped = before - misses.length - (append ? 1 : 0);
      /* 164: سبب التقصير إجباري لكل معيار جديد (5 أحرف على الأقل) */
      const lack = misses.find(c => reasonLen_(noteOf(c)) < 5);
      if (lack) throw new Error('اكتب سبب التقصير: ' + lack);
      if (!misses.length && !starNote && !append) throw new Error(skipped ? 'هذا التقصير مسجّل له في اليوم نفسه' : 'لا يوجد ما يُسجَّل');
      /* 174: صور المخالفة لكل معيار جديد (حتى 3)، تنرفع قبل أي حفظ (حتى الإضافة لمتابعة الأعمال) والقاعدة تتأكد منها */
      const ph = {}, sh = x.shots && typeof x.shots === 'object' ? x.shots : {};
      for (const c of misses) { const l = (Array.isArray(sh[c]) ? sh[c] : []).slice(0, 3); if (c !== FOLLOW && l.length) { ph[c] = []; for (const d of l) ph[c].push(await API.apiUploadImg(k, d)); } }
      let out = null, grp = null;
      if (append) out = await adminDo(k, 'log_note_add', append);
      if (misses.length || starNote) {
        grp = uid();
        const rows = misses.map(c => Object.assign({ date: x.date, emp: x.emp, type: '-', crit: c, note: noteOf(c), grp: grp }, ph[c] ? { photos: ph[c] } : {}));
        if (starNote) rows.push({ date: x.date, emp: x.emp, type: '+', crit: STAR_CRIT, note: starNote, grp: grp });
        out = await adminDo(k, 'log_add', { rows: rows });
      }
      out.lastId = grp; out.lastNote = append; out.skipped = skipped; out.appended = !!append;
      out.carry = carry && grp ? monthLabel_(carry) : '';
      return out;
    },

    /* الإصدار 121: «تراجع» بعد إضافة عمل لمخالفة اليوم: يشيل السطر المضاف بس */
    /* معايير التقصير المسجلة للموظف بهاليوم (للتنبيه في نافذة التأكيد) */
    reasonLen: s => reasonLen_(s),
    dayMisses(emp, date) { return RAW ? RAW.logs.filter(l => l.emp === emp && logDay_(l) === date && l.type === '-').map(l => l.crit) : []; },
    /* 147: شهر احتساب ما يُسجَّل في هذا اليوم لو راتب شهره مصروف، وإلا '' */
    carryMonth(emp, date) { const m = RAW ? carryTo_(empById(emp), RAW.fin, date) : ''; return m ? monthLabel_(m) : ''; },
    async apiNoteUndo(k, n) {
      if (!RAW || CRED.k !== k) await loadAdmin(k);
      return adminDo(k, 'log_note_add', { id: n.id, add: n.add, undo: '1' });
    },

    async apiDelete(k, group) {
      if (!RAW || CRED.k !== k) await loadAdmin(k);
      const l = RAW.logs.filter(v => v.group === group)[0];
      if (l && isPaid_(RAW.fin, l.emp, l.date.slice(0, 7))) throw new Error('راتب هذا الشهر مصروف ومقفل');
      return adminDo(k, 'log_del', { grp: group });
    },

    async apiSaveEmp(k, x) {
      const name = String(x.name || '').trim();
      if (!name) throw new Error('اكتب اسم الموظف');
      const a = { id: x.id || '', name: name, salary: Math.max(0, Math.round(Number(x.salary) || 0)),
        max: Math.max(0, Math.round(Number(x.max) || 0)), newToken: !!x.newToken };
      if (typeof x.track === 'boolean') a.track = x.track;
      return adminDo(k, 'emp_save', a);
    },

    async apiSaveSettings(k, x) {
      const map = { miss: 'MISS_SAR', trust: 'TRUST_SAR', star: 'STAR_SAR', starCap: 'STAR_CAP', clean: 'CLEAN_SAR' };
      const out = {};
      Object.keys(map).forEach(key => {
        const v = Math.round(Number(x[key]));
        if (!isFinite(v) || v < 0 || v > 100000) throw new Error('يوجد رقم غير صحيح');
        out[map[key]] = String(v);
      });
      return adminDo(k, 'settings_save', out);
    },

    async apiAdminLogin(code, label) { return rpc('admin_login', { code: String(code || '').trim(), label: String(label || '').slice(0, 60) }); },
    async apiAdminCode(k) { return rpc('admin_code_new', { k: k }); },
    async apiAdminRotate(k) { return rpc('admin_rotate', { k: k }); },
    async apiAdminLogout(k) { return rpc('admin_logout', { k: k }); },
    async apiStorage(k) { return rpc('storage_info', { k: k }); }, /* v176: مساحة التخزين، للمدير العام فقط */
    async apiCleanup(k, apply) {
      const r = await fetch(FILES_URL, { method: 'POST', headers: { apikey: SB_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ op: 'cleanup', k: k, apply: !!apply }) });
      const j = await r.json().catch(() => null);
      if (!r.ok) throw new Error((j && j.error) || 'تعذّر جلب الملفات');
      return j;
    },

    async apiPreview(k, empId) {
      if (!RAW || CRED.k !== k) await loadAdmin(k);
      const emp = empById(empId);
      if (!emp) throw new Error('الموظف غير موجود');
      /* 149: المعاينة تعرض ما يراه هذا الموظف: بدون الصلاحية لا شيء، وبها غير المؤرشف بدون صور ولا روابط فواتير */
      const out = empPayload_(emp), on = ASTM.perms.indexOf(emp.id) >= 0;
      out.astOn = on; out.astInvs = {};
      out.assets = on ? AST.filter(a => !a.archived).map(a => Object.assign({}, a, { inv: '', plans: a.plans.map(p => Object.assign({}, p, { photos: [] })), logs: a.logs.map(g => Object.assign({}, g, { inv: '', photos: [], amount: 0 /* 194: بدون مبالغ مثل asset_emp */ })) })) : [];
      return out;
    },

    async apiFinAdd(k, x) {
      if (!RAW || CRED.k !== k) await loadAdmin(k);
      const emp = empById(x.emp);
      if (!emp) throw new Error('اختر الموظف');
      const amount = cleanAmount_(x.amount);
      const fin = RAW.fin, now = nowMonth();
      const note = String(x.note || '').slice(0, 200);
      let a;
      if (x.kind === 'loan') {
        const months = Math.round(Number(x.months) || 0);
        if (months < 1 || months > 24) throw new Error('عدد الأقساط من 1 إلى 24');
        let start = x.start === 'next' ? nextMonth_(now) : now;
        while (isPaid_(fin, emp.id, start)) start = nextMonth_(start);
        a = { date: RAW.today, emp: emp.id, kind: 'loan', amount: amount, months: months, start: start, month: '', note: note };
      } else if (x.kind === 'adv') {
        let month = now;
        while (isPaid_(fin, emp.id, month)) month = nextMonth_(month);
        a = { date: RAW.today, emp: emp.id, kind: 'adv', amount: amount, months: 0, start: '', month: month, note: note };
      } else if (x.kind === 'ded') {
        if (!note.trim()) throw new Error('اكتب سبب الخصم');
        let month = now;
        while (isPaid_(fin, emp.id, month)) month = nextMonth_(month);
        a = { date: RAW.today, emp: emp.id, kind: 'ded', amount: amount, months: 0, start: '', month: month, note: note.trim() };
      } else throw new Error('نوع غير معروف');
      return adminDo(k, 'fin_add', a);
    },

    async apiPay(k, x) {
      await loadAdmin(k);
      const emp = empById(x.emp);
      if (!emp) throw new Error('الموظف غير موجود');
      const mk = String(x.month || '');
      if (!/^\d{4}-\d{2}$/.test(mk) || mk > nowMonth()) throw new Error('الشهر غير صحيح');
      if (isPaid_(RAW.fin, emp.id, mk)) throw new Error('هذا الشهر مصروف مسبقاً');
      const st = salSt_(emp, RAW.fin, RAW.logs, nowMonth());
      const f = st.open.filter(m => m.month === mk)[0] || finMonth_(emp, RAW.fin, RAW.logs, mk);
      const cr = f.credit || 0;
      const cashv = x.amount === '' || x.amount == null ? Math.max(0, f.net) - cr : parseAmt_(x.amount);
      if (!(cashv >= 0)) throw new Error('المبلغ غير صحيح');
      const date = /^\d{4}-\d{2}-\d{2}$/.test(x.date || '') ? x.date : RAW.today;
      if (date > RAW.today) throw new Error('تاريخ التسليم بعد اليوم');
      if (date < mk + '-01') throw new Error('تاريخ التسليم قبل شهر الراتب. لو الراتب لشهر قبل، اختر الشهر من «راتب شهر سابق»');
      const details = payDetails_(f);
      if (cr > 0) details.fromParts = cr;
      /* 143: الإشعار والرسالة. quiet = راتب شهر سابق ينسجل للدفاتر بس، بدون إشعار */
      if (x.quiet) details.quiet = 1;
      else {
        const auto = payMsg_(emp, RAW.fin, RAW.logs, mk, f), msg = x.msg == null ? auto : String(x.msg).replace(/\s+/g, ' ').trim().slice(0, 200);
        details.pn = 1;
        if (msg) { details.msg = msg; if (msg === auto) details.msgAuto = 1; }
      }
      return adminDo(k, 'fin_add', { date: date, emp: emp.id, kind: 'pay', amount: rr2(cashv + cr), months: 0, start: '', month: mk,
        note: String(x.note || '').slice(0, 200), details: details });
    },

    async apiFinDelete(k, id) {
      if (!RAW || CRED.k !== k) await loadAdmin(k);
      const fin = RAW.fin;
      const r = fin.filter(f => f.id === id)[0];
      if (!r) throw new Error('الحركة غير موجودة');
      if ((r.kind === 'adv' || r.kind === 'ded') && isPaid_(fin, r.emp, r.month)) throw new Error('الشهر مصروف، احذف الصرف أولاً');
      if (r.kind === 'loan' && fin.some(f => f.kind === 'pay' && f.emp === r.emp && f.details && f.details.loanParts && f.details.loanParts[r.id])) {
        throw new Error('خُصمت أقساط من هذه السلفة، احذف الصرف أولاً');
      }
      if (r.kind === 'pay' && r.details && r.details.part) throw new Error('هذا الشهر سُدّد بدفعة، احذف الدفعة نفسها');
      if (r.kind === 'pay' && fin.some(f => f.kind === 'pay' && f.emp === r.emp && f.month > r.month)) throw new Error('احذف صرف الشهور التي بعده أولاً');
      if (r.kind === 'part' && fin.some(f => f.kind === 'part' && f.emp === r.emp && f.ts > r.ts)) throw new Error('احذف الدفعات التي بعدها أولاً');
      return adminDo(k, 'fin_del', { id: id });
    },

    async apiSalPart(k, x) {
      await loadAdmin(k);
      const emp = empById(x.emp);
      if (!emp) throw new Error('الموظف غير موجود');
      const amount = cleanAmount_(x.amount);
      const date = /^\d{4}-\d{2}-\d{2}$/.test(x.date || '') ? x.date : '';
      if (date && date > RAW.today) throw new Error('تاريخ التسليم بعد اليوم');
      const month = /^\d{4}-\d{2}$/.test(x.month || '') ? x.month : '';
      const st = salSt_(emp, RAW.fin, RAW.logs, nowMonth(), { amount: amount, month: month, date: date });
      if (st.preview.extra > 0.001) throw new Error('المبلغ أكثر من المتبقي (' + fa_(amount - st.preview.extra) + ')');
      const close = closeParts_(st, emp);
      return adminDo(k, 'sal_part', { emp: emp.id, amount: amount, date: date, month: month, note: String(x.note || '').trim().slice(0, 200), close: close });
    },
    /* الإصدار 85: معاينة توزيع الدفعة قبل الحفظ (من البيانات المحمّلة) */
    /* الإصدار 144: تنزيل نسخة احتياطية: كل جداول البيانات بدون رموز الدخول (backup_get في القاعدة) */
    async apiBackupGet(k) {
      const d = await rpc('backup_get', { k: k });
      if (RAW && RAW.settings) RAW.settings.BACKUP_DL_AT = String((d && d.at) || '');
      return { file: d, data: adminPayload_() };
    },
    /* الإصدار 143: الرسالة المقترحة لصرف راتب شهر (فاضية لو ما له حافز) */
    payMsg(empId, mk) {
      const emp = RAW && empById(empId);
      if (!emp) return '';
      const st = salSt_(emp, RAW.fin, RAW.logs, nowMonth());
      return payMsg_(emp, RAW.fin, RAW.logs, mk, st.open.filter(m => m.month === mk)[0]);
    },
    salPreview(empId, amount, month) {
      const emp = RAW && empById(empId), a = parseAmt_(amount) || 0;
      if (!emp || !(a > 0)) return null;
      const st = salSt_(emp, RAW.fin, RAW.logs, nowMonth(), { amount: a, month: month || '' });
      return { al: st.preview.al, extra: st.preview.extra, after: st.preview.after, close: st.close };
    },
    /* الإصدار 85: تصحيح شهر حركة صرف موجودة وتاريخها (نفس الحركة، بدون حركة ثانية) */
    async apiFinMove(k, id, x) {
      await loadAdmin(k);
      const r = RAW.fin.filter(f => f.id === id)[0];
      if (!r || r.kind !== 'pay') throw new Error('الحركة غير موجودة');
      if (r.details && r.details.part) throw new Error('هذا الشهر سُدّد بالدفعات، عدّل الدفعات نفسها');
      if (fromP_(r) > 0) throw new Error('توجد دفعات محسوبة على هذا الصرف، احذف الصرف وسجّله من جديد');
      const emp = empById(r.emp);
      if (!emp) throw new Error('الموظف غير موجود');
      const mk = String(x.month || '');
      if (!/^\d{4}-\d{2}$/.test(mk) || mk > nowMonth()) throw new Error('الشهر غير صحيح');
      if (mk !== r.month && isPaid_(RAW.fin, r.emp, mk)) throw new Error('راتب ' + monthLabel_(mk) + ' مسجّل مسبقاً');
      const date = /^\d{4}-\d{2}-\d{2}$/.test(x.date || '') ? x.date : r.date;
      if (date > RAW.today) throw new Error('تاريخ التسليم بعد اليوم');
      if (date < mk + '-01') throw new Error('تاريخ التسليم قبل شهر الراتب');
      const others = RAW.fin.filter(f => f.id !== id);
      const f = finMonth_(emp, others, RAW.logs, mk);
      const amount = x.amount === '' || x.amount == null ? r.amount : parseAmt_(x.amount);
      if (!(amount >= 0)) throw new Error('المبلغ غير صحيح');
      return adminDo(k, 'fin_move', { id: id, month: mk, date: date, amount: amount, details: payDetails_(f) });
    },
    async apiEmpPayday(k, empId, day, next) { return adminDo(k, 'emp_payday', { emp: empId, day: Number(day), next: !!next }); },
    /* الإصدار 94 */
    async apiRepLaterPut(id, item, why, aft) { const r = await rpc('rep_later_put', { k: CRED.k || '', id: String(id || ''), item: String(item || ''), why: String(why || ''), aft: String(aft || '') }); flush(); return r; }, /* v117 */
    async apiRepNoteDel(id, at, txt) { return rpc('rep_note_del', { k: CRED.k || '', id: String(id || ''), at: Number(at) || 0, txt: String(txt || '') }); },
    async apiRepQuoteAdd(id, item, a) { const r = await rpc('rep_quote_add', { k: CRED.k || '', t: CRED.t || '', id: String(id || ''), item: String(item || ''), a: a || {} }); flush(); return r; }, /* v117 */
    async apiRepQuoteOk(qid, undo) { const r = await rpc('rep_quote_ok', { k: CRED.k || '', qid: String(qid || ''), undo: !!undo }); flush(); await agrLoad_(); return r; }, /* v117، ومن 145 الاعتماد ينشئ الاتفاق */
    async apiRepQuoteDel(qid) { const r = await rpc('rep_quote_del', { k: CRED.k || '', t: CRED.t || '', qid: String(qid || '') }); await agrLoad_(); return r; },
    /* الإصدار 114: خطوات تحت العمل الحالي */
    async apiRepStepAdd(id, item, txt) { const r = await rpc('rep_step_add', { k: CRED.k || '', t: CRED.t || '', id: String(id || ''), item: String(item || ''), txt: String(txt || '') }); flush(); return r; },
    async apiRepStepTick(sid, undo) { return rpc('rep_step_tick', { k: CRED.k || '', t: CRED.t || '', sid: String(sid || ''), undo: !!undo }); },
    async apiRepStepOrder(ids) { return rpc('rep_step_order', { k: CRED.k || '', sids: (ids || []).map(String) }); }, /* 167: ترتيب الخطوات الباقية (المدير العام) */
    async apiRepStepEdit(sid, txt) { return rpc('rep_step_edit', { k: CRED.k || '', t: CRED.t || '', sid: String(sid || ''), txt: String(txt || '') }); }, /* v138: تعديل نص الخطوة */
    async apiRepStepDel(sid) { return rpc('rep_step_del', { k: CRED.k || '', t: CRED.t || '', sid: String(sid || '') }); },
    /* v141: الموظف يطلب حذف خطوته (أو يلغي الطلب)، والمدير العام يعتمد أو يرفض */
    async apiRepStepDelReq(sid, undo) { const r = await rpc('rep_step_del_req', { t: CRED.t || '', sid: String(sid || ''), undo: !!undo }); if (!undo) flush(); return r; },
    async apiRepStepDelRev(sid, ok) { const r = await rpc('rep_step_del_rev', { k: CRED.k || '', sid: String(sid || ''), ok: !!ok }); flush(); return r; },
    /* v141: إيقاف الراتب وإعادته من شهر */
    async apiEmpPayStop(k, id, stop, month) {
      if (!/^\d{4}-\d{2}$/.test(String(month || ''))) throw new Error('اختر الشهر');
      await rpc('emp_pay_stop', { k: k, id: String(id || ''), stop: !!stop, month: String(month) });
      return reloadAdmin(k);
    },
    async apiRepRetSeen(id, at) { const r = await rpc('rep_ret_seen', { k: CRED.k || '', t: CRED.t || '', id: String(id || ''), rat: Number(at) || 0 }); return r; }, /* v137: «فهمت» على «أُعيد للعمل» */
    /* 188: مع صور (حتى 3) تنرفع أول ثم rep_cur_add_ph، وبدونها الدالة القديمة نفسها. الرفع محفوظ في UPD فالإعادة ما ترفع مرة ثانية */
    async apiRepCurAdd(id, item, shots) {
      const list = (Array.isArray(shots) ? shots : []).slice(0, 3), ps = [];
      for (const d of list) ps.push(await API.apiRepUpload({ t: 'i', d: d }));
      const base = { k: CRED.k || '', t: CRED.t || '', id: String(id || ''), item: String(item || '') };
      const r = ps.length ? await rpc('rep_cur_add_ph', Object.assign(base, { photos: ps })) : await rpc('rep_cur_add', base);
      flush(); return r;
    }, /* v117 */
    /* 188: صور عمل حالي من ⋯ (المدير العام بس): القائمة كاملة = الباقية + الجديدة بعد رفعها */
    async apiRepWphSet(id, item, keep, shots) {
      const ps = (Array.isArray(keep) ? keep : []).map(String);
      for (const d of (Array.isArray(shots) ? shots : []).slice(0, Math.max(0, 3 - ps.length))) ps.push(await API.apiRepUpload({ t: 'i', d: d }));
      return rpc('rep_wph_set', { k: CRED.k || '', id: String(id || ''), item: String(item || ''), photos: ps });
    },
    async apiRepLaterAdd(id, item, aft) { const r = await rpc('rep_later_add', { k: CRED.k || '', t: CRED.t || '', id: String(id || ''), item: String(item || ''), aft: String(aft || '') }); flush(); return r; }, /* v117 */
    async apiRepCurOrder(id, items) { return rpc('rep_cur_order', { k: CRED.k || '', id: String(id || ''), items: (items || []).map(String) }); },

    async apiProjectAdd(k, name) {
      const n = String(name || '').trim().replace(/\s+/g, ' ').slice(0, 60);
      if (!n) throw new Error('اكتب اسم المشروع');
      const r = await aexec(k, 'proj_add', { name: n });
      return { id: r.id, data: await reloadAdmin(k) };
    },

    async apiEmpOrder(k, ids) {
      if (!Array.isArray(ids) || !ids.length) throw new Error('لا يوجد ترتيب');
      await rpc('emp_order', { k: k, ids: ids.map(String) });
      return reloadAdmin(k);
    },
    async apiProjOrder(k, ids) {
      if (!Array.isArray(ids) || !ids.length) throw new Error('لا يوجد ترتيب');
      return adminDo(k, 'proj_order', { ids: ids.map(String) });
    },

    async apiProjectSave(k, x) {
      const a = { id: x.id };
      if (x.name !== undefined) {
        const n = String(x.name || '').trim().replace(/\s+/g, ' ').slice(0, 60);
        if (!n) throw new Error('اكتب اسم المشروع');
        a.name = n;
      }
      if (x.archived !== undefined) a.archived = !!x.archived;
      return adminDo(k, 'proj_save', a);
    },


    /* الإصدار 97: «طلعت» ترسل حتى والصفحة تتقفل، وقائمة آخر ظهور للمدير */
    seenOff() { if (!CRED.k && !CRED.t) return; try { fetch(SB_URL + '/rest/v1/rpc/app_seen_off', { method: 'POST', keepalive: true, headers: { apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ k: CRED.k || '', t: CRED.t || '' }) }).catch(() => {}); } catch (e) {} },
    async seenList() { const r = await rpc('app_seen_list', { k: CRED.k || '' }); if (RAW && r) { RAW.seen = r.seen || {}; RAW.left = r.left || {}; } return r; },
    seen(ver, label) { rpc('app_seen_mark', { k: CRED.k || '', t: CRED.t || '', ver: String(ver || ''), label: String(label || '').slice(0, 60) }).catch(() => {}); },





    async apiInvImgAdmin(k, id, fid) { return imgUrl(fid); },
    async apiInvImgEmp(t, id, fid) { return imgUrl(fid); },
    prefetch: prefetch,
    cachedUrl: cachedUrl,
    parseAmt: parseAmt_,
    fileUrl: fileUrl,
    fileUrls: async ps => { await signMany(ps); const o = {}; ps.forEach(p => { if (UC[p] && UC[p].u) o[p] = UC[p].u; }); return o; },

    async apiUploadImg(k, dataUrl) {
      if (UPD.has(dataUrl)) return UPD.get(dataUrl);
      const blob = dataUrlBlob(dataUrl);
      const r = await aexec(k, 'ticket', { kind: 'img', ext: 'jpg' });
      const p = await putImg(r.path, blob);
      UPD.set(dataUrl, p);
      return p;
    },



    async apiFileUrls(ids) {
      const ps = Array.from(new Set((ids || []).filter(Boolean))).slice(0, 50);
      if (!ps.length) return {};
      await signMany(ps);
      const out = {};
      ps.forEach(p => { if (UC[p] && UC[p].u) out[p] = UC[p].u; });
      return out;
    },


    async apiInvAdd(token, x, dataUrls) {
      x = x || {};
      const amount = cleanAmount_(x.amount);
      const desc = String(x.desc || '').trim().slice(0, 200);
      if (!desc) throw new Error('اكتب وصف المشتريات');
      if (!String(x.project || '')) throw new Error('اختر المشروع');
      if (x.cat === 'sal' && !x.salEmp) throw new Error('اختر الموظف الذي سلّمته الراتب');
      invNeed_(x); /* 168 */
      const paths = await empUpload(token, dataUrls, 3);
      if (!paths.length) throw new Error('صوّر الفاتورة');
      const w = Math.round(Number(x.warranty) || 0);
      const out = await empDo(token, 'inv_add', { cid: String(x.cid || ''), amount: amount, desc: desc, vendor: String(x.vendor || '').trim(), cat: String(x.cat || ''), salEmp: x.cat === 'sal' ? String(x.salEmp || '') : '', project: String(x.project || ''), photos: paths, warranty: w > 0 && w <= 120 ? w : 0, paidBy: x.paidBy === 'card' || x.paidBy === 'own' ? x.paidBy : 'cash' });
      const o1 = await agrAfter_(out, { t: token }, String(x.cid || ''), agrCat_(x.cat) ? x.agr : undefined, () => empPayload_(empById(RAW.me))); /* 145 */
      return astAfter_(o1, { t: token }, String(x.cid || ''), x.asset ? x : null, () => empPayload_(empById(RAW.me))); /* 148b */
    },
    /* الإصدار 74: تصحيح فاتورة رجّعها المدير العام وإعادة إرسالها بنفس السجل */
    async apiInvResend(token, id, x, dataUrls, keep) {
      x = x || {};
      const amount = cleanAmount_(x.amount);
      const desc = String(x.desc || '').trim().slice(0, 200);
      if (!desc) throw new Error('اكتب وصف المشتريات');
      if (!String(x.project || '')) throw new Error('اختر المشروع');
      invNeed_(x); /* 168 */
      const old = (keep || []).filter(Boolean).slice(0, 3);
      const paths = old.concat(await empUpload(token, dataUrls || [], Math.max(0, 3 - old.length)));
      if (!paths.length) throw new Error('صوّر الفاتورة');
      if (x.cat === 'sal' && !x.salEmp) throw new Error('اختر الموظف الذي سلّمته الراتب');
      const out = await empDo(token, 'inv_resend', { id: String(id), amount: amount, desc: desc, vendor: String(x.vendor || '').trim(), cat: String(x.cat || ''), salEmp: x.cat === 'sal' ? String(x.salEmp || '') : '', project: String(x.project || ''), photos: paths, paidBy: x.paidBy === 'card' || x.paidBy === 'own' ? x.paidBy : 'cash' });
      const o1 = await agrAfter_(out, { t: token }, String(id), x.agr === undefined ? undefined : (agrCat_(x.cat) ? x.agr : ''), () => empPayload_(empById(RAW.me))); /* 145 */
      return astAfter_(o1, { t: token }, String(id), x, () => empPayload_(empById(RAW.me))); /* 148b */
    },

    /* الإصدار 116: فاتورة «راتب موظف» لما تنعتمد تنسجل دفعة من راتب الشخص (نفس توزيع «دفعة راتب»). المبلغ الزايد عن اللي له يوقف الاعتماد */
    async apiInvApprove(k, id) {
      if (!RAW || CRED.k !== k) await loadAdmin(k);
      const x = RAW.invoices.filter(v => v.id === id)[0], a = { id: id };
      if (x && x.cat === 'sal' && x.salEmp) {
        const emp = empById(x.salEmp);
        if (!emp) throw new Error('الموظف الذي صُرف له الراتب غير موجود');
        const amount = rr2(Number(x.amount) || 0);
        const st = salSt_(emp, RAW.fin, RAW.logs, nowMonth(), { amount: amount, month: '', date: String(x.ts || '').slice(0, 10) });
        if (st.preview.extra > 0.001) throw new Error('المبلغ أكثر من المتبقي لـ' + emp.name + ' (' + fa_(amount - st.preview.extra) + ')، صحّح المبلغ أو أعدها');
        a.sal = { close: closeParts_(st, emp) };
      }
      return adminDo(k, 'inv_approve', a);
    },
    async apiInvReturn(k, id, reason) {
      const r = String(reason || '').trim().slice(0, 300);
      if (!r) throw new Error('اكتب السبب');
      return adminDo(k, 'inv_return', { id: id, reason: r });
    },
    async apiInvDelete(k, id) { return adminDo(k, 'inv_del', { id: id }); },
    /* 190: المرتجع. الموظف يرسله «ينتظر» (الكاش بإيصال)، وأنا أسجّله معتمد أو أرفض المرسل */
    async apiInvRet(token, x, dataUrls) {
      x = x || {};
      const amount = cleanAmount_(x.amount), way = x.way === 'card' ? 'card' : 'cash';
      if (!String(x.inv || '')) throw new Error('اختر الفاتورة');
      const paths = await empUpload(token, dataUrls || [], 3);
      if (way === 'cash' && !paths.length) throw new Error('أرفق صورة إيصال المرتجع');
      return empDo(token, 'inv_ret', { inv: String(x.inv), amount: amount, way: way, photos: paths });
    },
    async apiInvRetAdmin(k, x, shots) {
      x = x || {};
      const amount = cleanAmount_(x.amount), way = x.way === 'card' ? 'card' : 'cash', list = (shots || []).slice(0, 3), paths = [];
      for (const d of list) paths.push(d && d.pdf ? await pdfUp_(k, '', d.pdf) : await API.apiUploadImg(k, d));
      if (way === 'cash' && !paths.length) throw new Error('أرفق صورة إيصال المرتجع');
      return adminDo(k, 'inv_ret', { inv: String(x.inv || ''), amount: amount, way: way }, { photos: paths });
    },
    async apiInvRetRej(k, id, reason) { return adminDo(k, 'inv_ret_rej', { id: String(id), reason: String(reason || '').trim().slice(0, 200) }); },
    async apiDelRestore(k, a) { return adminDo(k, 'del_restore', a); },
    async apiIdeaAdd(k, p, t) { return adminDo(k, 'idea_add', { project: p, text: t }); },
    async apiIdeaUpd(k, id, t) { return adminDo(k, 'idea_upd', { id: id, text: t }); },
    async apiIdeaOut(k, id, o) { return adminDo(k, 'idea_out', { id: id, out: o }); },
    async apiIdeaOpen(k, id) { return adminDo(k, 'idea_open', { id: id }); },
    async apiIdeaDel(k, id) { return adminDo(k, 'idea_del', { id: id }); },
    async apiIdeaUndel(k, id) { return adminDo(k, 'idea_undel', { id: id }); },
    /* 179: مع «تحويل» في تسليم العهدة والسداد لازم إيصال (shots: صور أو PDF حتى 3)، ينرفع قبل الحفظ. إعادة المتبقي و«كاش» بدونه */
    async apiInvGive(k, empId, amount, note, method, sdad, ret, shots) {
      const n = cleanAmount_(amount), rc = !ret && String(method || '') === 'تحويل';
      const list = rc ? (Array.isArray(shots) ? shots : []).slice(0, 3) : [];
      if (rc && !list.length) throw new Error('أرفق إيصال التحويل');
      const paths = await Promise.all(list.map(d => giveUp_(k, d)));
      /* رقم الطلب على المحتوى بدون المسارات، فإعادة المحاولة (حتى لو انرفع الملف من جديد) ما تكرر العهدة */
      return adminDo(k, 'inv_give', { emp: empId, amount: n, note: String(note || '').trim().slice(0, 200), method: String(method || ''), sdad: !!sdad, ret: !!ret }, { photos: paths });
    },
    async apiInvAddAdmin(k, x, dataUrls) {
      const amount = cleanAmount_(x.amount);
      const desc = String(x.desc || '').trim().slice(0, 200);
      if (!desc) throw new Error('اكتب وصف المشتريات');
      if (!String(x.project || '')) throw new Error('اختر المشروع');
      invNeed_(x); /* 168 */
      const list = (dataUrls || []).slice(0, 3), paths = [];
      for (const d of list) paths.push(d && d.pdf ? await pdfUp_(k, '', d.pdf) : await API.apiUploadImg(k, d));
      const w = Math.round(Number(x.warranty) || 0);
      const before = new Set(RAW.invoices.map(v => v.id));
      const out = await adminDo(k, 'inv_add', { emp: x.emp || '', amount: amount, desc: desc, vendor: String(x.vendor || '').trim(), cat: String(x.cat || ''), project: x.project || '',
        photos: paths, paidBy: x.emp ? 'cash' : 'card', bank: x.emp ? '' : String(x.bank || '') /* 163 */, warranty: w >= 1 && w <= 120 ? addMonths_(RAW.today, w) : '' });
      if (!x.agr || !agrCat_(x.cat)) return out;
      /* 145: الفاتورة الجديدة تُعرف بالفرق عن القائمة قبل الحفظ، ثم تُربط بالاتفاق */
      const nw = RAW.invoices.filter(v => !before.has(v.id) && v.kind === 'inv' && v.project === x.project && Math.abs(v.amount - amount) < 0.005)[0];
      if (!nw) { out.__agrErr = 'لم تُربط الفاتورة بالاتفاق'; return out; }
      return agrAfter_(out, { k: k }, nw.id, x.agr, adminPayload_);
    },
    /* 177: حوالة بتفصيل (xfer_exec): add إضافة · upd تعديل كامل · del حذف كل الأسطر · match مطابقة كشف البنك. الإيصال ينرفع قبل الحفظ */
    async apiXfer(k, op, x, dataUrls) {
      x = x || {};
      if (!RAW || CRED.k !== k) await loadAdmin(k);
      let a, paths = [];
      if (op === 'match') a = { id: String(x.id || ''), on: !!x.on };
      else if (op === 'del') a = { id: String(x.id || '') };
      else if (op === 'add' || op === 'upd') {
        const amount = parseAmt_(x.amount), to = String(x.to || '').replace(/\s+/g, ' ').trim().slice(0, 100);
        if (!(amount > 0) || amount > 1000000) throw new Error('اكتب مبلغ الحوالة');
        if (!to) throw new Error('اكتب اسم المستلم');
        if (!String(x.project || '')) throw new Error('اختر المشروع');
        const lines = (Array.isArray(x.lines) ? x.lines : []).map(l => ({ id: op === 'upd' ? String(l.id || '') : '', desc: String(l.desc || '').trim().slice(0, 200), cat: String(l.cat || ''), amount: parseAmt_(l.amount) }));
        if (!lines.length) throw new Error('أضف سطراً واحداً على الأقل في تفصيل الحوالة');
        if (lines.length > 30) throw new Error('الحد 30 سطراً للحوالة');
        lines.forEach((l, i) => {
          if (!l.desc) throw new Error('اكتب وصف المشتريات في السطر ' + (i + 1));
          if (!(l.amount > 0) || l.amount > 1000000) throw new Error('اكتب المبلغ في السطر ' + (i + 1));
          if (!l.cat || l.cat === 'sal' || INV_CAT_OK_.indexOf(l.cat) < 0) throw new Error('اختر البند في السطر ' + (i + 1));
          l.amount = String(Math.round(l.amount * 100) / 100);
        });
        if (Math.abs(lines.reduce((n, l) => n + Number(l.amount), 0) - amount) > 0.004) throw new Error('مجموع التفصيل لا يساوي مبلغ الحوالة');
        const list = (dataUrls || []).slice(0, 3);
        if (op === 'add' && !list.length) throw new Error('أرفق إيصال الحوالة');
        for (const d of list) paths.push(d && d.pdf ? await pdfUp_(k, '', d.pdf) : await API.apiUploadImg(k, d));
        a = { id: op === 'upd' ? String(x.id || '') : '', amount: String(Math.round(amount * 100) / 100), to: to, project: String(x.project), bank: String(x.bank || ''), lines: lines };
      } else throw new Error('عملية غير معروفة');
      /* رقم الطلب (للإضافة والتعديل) على محتوى الحوالة بدون مسارات الصور: إعادة المحاولة بعد انقطاع ما تكرر الحوالة حتى لو انرفع الإيصال من جديد */
      const r = op === 'add' ? await withRid(v => rpc('xfer_exec', { k: k, op: 'add', a: Object.assign({}, v, { photos: paths }) }), 'xfer_add', a)
        : op === 'upd' ? await withRid(v => rpc('xfer_exec', { k: k, op: 'upd', a: paths.length ? Object.assign({}, v, { addPhotos: paths }) : v }), 'xfer_upd', a)
        : await rpc('xfer_exec', { k: k, op: op, a: a });
      /* لو انحفظت وفشل تحديث البيانات بعدها ما يطلع خطأ (وإلا إعادة المحاولة تكرر الحوالة): ترجع __stale مثل باقي العمليات */
      return reloadAdmin(k, r);
    },
    async apiInvEdit(k, id, x, shots) {
      const n = cleanAmount_(x.amount), a = { id: id, amount: n, note: String(x.note || '').trim().slice(0, 200), method: String(x.method || '') };
      /* 179: إضافة إيصال التحويل من «تعديل المبلغ» (إضافة بدون حذف) */
      const list = (Array.isArray(shots) ? shots : []).slice(0, 3);
      const add = list.length ? await Promise.all(list.map(d => giveUp_(k, d))) : null;
      return adminDo(k, 'inv_edit', Object.assign(a, add ? { addN: add.length } : {}), add ? { addPhotos: add } : null);
    },
    async apiInvUpd(k, id, x) {
      x = x || {};
      const desc = String(x.desc || '').trim().slice(0, 200);
      if (!desc) throw new Error('اكتب وصف المشتريات');
      invNeed_(x); /* 168 */
      const a = { id: String(id), amount: String(cleanAmount_(x.amount)), desc: desc, project: String(x.project || ''), vendor: String(x.vendor || '').trim(), cat: String(x.cat || ''),
        paidBy: x.paidBy === 'card' || x.paidBy === 'own' ? x.paidBy : 'cash', warranty: /^\d{4}-\d{2}-\d{2}$/.test(String(x.warranty || '')) ? x.warranty : '' };
      if (x.emp !== undefined) a.emp = String(x.emp || ''); /* 171: تغيير الدافع ('' = أنا) */
      if (x.bank) a.bank = String(x.bank); /* 163: بنك البطاقة (فاتورتي أو فاتورة موظف على البطاقة) */
      /* 161: مرفقات جديدة (صور أو PDF) تنرفع أول وتنضاف للموجودة، والقاعدة تتحقق إنها في المخزن وحدها 6 */
      if (Array.isArray(x.addShots) && x.addShots.length) { const ps = []; for (const d of x.addShots.slice(0, 6)) ps.push(d && d.pdf ? await pdfUp_(k, '', d.pdf) : await API.apiUploadImg(k, d)); a.addPhotos = ps; }
      const out = await adminDo(k, 'inv_upd', a);
      return agrAfter_(out, { k: k }, String(id), x.agr === undefined ? undefined : (agrCat_(x.cat) ? x.agr : ''), adminPayload_); /* 145 */
    },
    /* الإصدار 145: الاتفاقات. ربط فاتورة باتفاق بدون تعديل غيره، وعمليات الاتفاق (إضافة، تعديل المبلغ، إقفال، إعادة فتح، حذف) */
    async apiInvAgr(k, id, agr) {
      if (!RAW || CRED.k !== k) await loadAdmin(k);
      await rpc('inv_agr_set', { k: k, t: '', ref: String(id), agr: String(agr || '') }); await agrLoad_();
      return adminPayload_();
    },
    async apiAgrExec(k, op, a) {
      a = Object.assign({}, a || {});
      if (op === 'add') {
        a.item = String(a.item || '').trim().slice(0, 120); a.sup = String(a.sup || '').trim().slice(0, 80);
        if (!a.item) throw new Error('اكتب اسم الاتفاق');
      }
      if (op === 'xadd') { a.desc = String(a.desc || '').replace(/\s+/g, ' ').trim().slice(0, 120); if (!a.desc) throw new Error('اكتب وصف الإضافة'); } /* 158 */
      if (op === 'add' || op === 'upd' || op === 'xadd') a.amount = String(cleanAmount_(a.amount));
      if (!RAW || CRED.k !== k) await loadAdmin(k);
      if (op === 'xadd') await withRid(x => rpc('agr_exec', { k: k, op: 'xadd', a: x }), 'agr_xadd', a); /* 158: الضغط مرتين ما يضيفها مرتين */
      else await rpc('agr_exec', { k: k, op: String(op), a: a });
      await agrLoad_();
      return adminPayload_();
    },
    /* 204: عقد الاتفاق (للمدير العام): addf (ملفات) · delf (f) · see (on) · sch (rows). القاعدة ترجّع العقد بعد العملية، فما يحتاج تحميل ثاني */
    async apiAgrCon(k, op, x, shots) {
      x = x || {};
      if (!RAW || CRED.k !== k) await loadAdmin(k);
      const a = { id: String(x.id || '') };
      if (op === 'addf') {
        const list = (Array.isArray(shots) ? shots : []).slice(0, 5); a.files = [];
        if (!list.length) throw new Error('أرفق ملف العقد');
        for (const d of list) a.files.push(d && d.pdf ? await pdfUp_(k, '', d.pdf) : await API.apiUploadImg(k, d));
      } else if (op === 'delf') a.f = String(x.f || '');
      else if (op === 'see') a.on = !!x.on;
      else if (op === 'sch') a.rows = (Array.isArray(x.rows) ? x.rows : []).map(r => ({ n: String(r.n || ''), a: String(r.a), w: String(r.w || '') }));
      else throw new Error('عملية غير معروفة');
      const r = await rpc('agr_con', { k: k, op: op, a: a }), g = AGR.find(v => v.id === a.id);
      if (g && r && r.con) g.con = conNorm_(r.con); else await agrLoad_();
      return adminPayload_();
    },
    agrs() { return AGR; },
    /* 148: عمليات الأصول (asset_exec). المبلغ اختياري في السجل (صفر مسموح)، والأرقام تُنظَّف هنا قبل الإرسال */
    async apiAssetExec(k, op, a, shots) {
      a = Object.assign({}, a || {});
      const kmax = op === 'log_upd' ? 5 : 3; /* 173: تعديل سطر السجل = الباقية + الجديدة، حتى 5 */
      const keep = op === 'plan_ph' || op === 'log_upd' ? (Array.isArray(a.photos) ? a.photos.map(String) : []).slice(0, kmax) : null; /* 150: صور الوثيقة = الباقية + الجديدة، حتى 3 */
      if (Array.isArray(shots) && shots.length) { const ps = []; for (const d of shots.slice(0, keep ? Math.max(0, kmax - keep.length) : 5)) ps.push(d && d.pdf ? await pdfUp_(k, '', d.pdf) : await API.apiUploadImg(k, d)); a.photos = keep ? keep.concat(ps) : ps; } /* 148b: صور السجل. 171: و PDF */
      else if (keep) a.photos = keep;
      ['name', 'what', 'holder', 'shop', 'note', 'plate', 'model'].forEach(f => { if (a[f] !== undefined) a[f] = String(a[f] || '').trim().replace(/\s+/g, ' '); });
      if ((op === 'add' || op === 'plan_add') && !a.name) throw new Error('اكتب الاسم');
      if (a.items !== undefined) a.items = (Array.isArray(a.items) ? a.items : []).map(x => String(x || '').trim().replace(/\s+/g, ' ').slice(0, 120)).filter(Boolean).slice(0, 30); /* 193: بنود الزيارة */
      if ((op === 'log_add' || op === 'log_upd') && !a.what && !(a.items && a.items.length)) throw new Error('اكتب ماذا تم');
      if (a.amount !== undefined) {
        const t = String(a.amount == null ? '' : a.amount).trim();
        if (t === '') a.amount = '';
        else { const n = parseAmt_(t); if (!(n >= 0) || n > 1000000) throw new Error('اكتب المبلغ بالأرقام (حتى 1,000,000)'); a.amount = String(Math.round(n * 100) / 100); }
      }
      ['odo', 'm', 'km', 'dueKm'].forEach(f => {
        if (a[f] === undefined) return;
        const t = String(a[f] == null ? '' : a[f]).trim();
        if (t === '') { a[f] = ''; return; }
        const n = parseAmt_(t);
        if (/[^0-9٠-٩۰-۹,٬،\s]/.test(t) || !(n >= 0) || n !== Math.floor(n) || n > 9999999) throw new Error('اكتب رقماً صحيحاً');
        a[f] = String(n);
      });
      if (!RAW || CRED.k !== k) await loadAdmin(k);
      const r = await rpc('asset_exec', { k: k, op: String(op), a: a });
      /* 191: مرفق الوثيقة الجديدة: plan_add ما ياخذ صور، فبعد الإضافة نحفظه بـplan_ph (حتى 3). لو فشل، الوثيقة مضافة والصفحة تقول أرفقه من نافذتها */
      let phFail = false;
      if (op === 'plan_add' && a.kind === 'doc' && Array.isArray(a.photos) && a.photos.length && r && r.id) { try { await rpc('asset_exec', { k: k, op: 'plan_ph', a: { id: String(r.id), photos: a.photos.slice(0, 3) } }); } catch (e) { phFail = true; } }
      /* الحفظ تم. لو فشل تحديث القائمة بعده لا نعرض القديمة كأنها الجديدة (حتى لا تتكرر الإضافة) */
      try { astNorm_(await rpc('asset_list', { k: k })); } catch (e) { throw new Error('تم الحفظ، لكن تعذّر تحديث القائمة. حدّث الصفحة قبل أي إضافة أخرى'); }
      const out = adminPayload_(); out.lastId = String((r && r.id) || ''); if (phFail) out.__phFail = true; return out;
    },
    /* 192: دفعة صور (add · upd · del · remind). items بالترتيب: {p, a} صورة باقية أو {d, a} صورة جديدة ترتفع هنا. بعدها نحدّث القائمة مثل apiAssetExec */
    async apiAssetShot(k, op, a, items) {
      a = Object.assign({}, a || {});
      if (a.note !== undefined) a.note = String(a.note || '').trim().replace(/\s+/g, ' ');
      if (a.odo !== undefined) { /* 192: العداد يتفحص قبل رفع الصور */
        const t = String(a.odo == null ? '' : a.odo).trim();
        if (t === '') a.odo = '';
        else { const n = parseAmt_(t); if (/[^0-9٠-٩۰-۹,٬،\s]/.test(t) || !(n >= 0) || n !== Math.floor(n) || n > 9999999) throw new Error('اكتب رقماً صحيحاً'); a.odo = String(n); }
      }
      if (Array.isArray(items)) { const ps = []; for (const it of items.slice(0, 10)) ps.push({ p: it.d ? await API.apiUploadImg(k, it.d) : String(it.p || ''), a: String(it.a || '') }); a.photos = ps.filter(x => x.p); }
      if (!RAW || CRED.k !== k) await loadAdmin(k);
      const r = await rpc('asset_shot', { k: k, op: String(op), a: a });
      try { astNorm_(await rpc('asset_list', { k: k })); } catch (e) { throw new Error('تم الحفظ، لكن تعذّر تحديث القائمة. حدّث الصفحة قبل أي إضافة أخرى'); }
      const out = adminPayload_(); out.lastId = String((r && r.id) || ''); return out;
    },
    assets() { return AST; },
    /* 148b: صلاحية اطلاع الموظف على الأصول، واختيار أصل لفاتورة من المدير العام */
    /* 151: تشغيل أو إطفاء تقرير (مشروع) لموظف */
    /* 156: «ملاحظاتي» على الموظف: إضافة وحذف (لا تعديل)، ثم تحديث القائمة. لو تعذّر التحديث بعد النجاح: __listFail والقائمة null (الصفحة تقول «تعذّر التحميل») */
    async apiEmpNoteAdd(k, emp, body) {
      await withRid(x => rpc('emp_note', { k: k, op: 'add', a: x }), 'note_add', { emp: String(emp), body: String(body || '') });
      let lf = false; try { enotes_(await rpc('emp_note', { k: k, op: 'list', a: {} })); } catch (e) { ENOTES = null; lf = true; }
      const out = adminPayload_(); if (lf) out.__listFail = true; return out; },
    async apiEmpNoteDel(k, id) {
      await rpc('emp_note', { k: k, op: 'del', a: { id: String(id) } });
      let lf = false; try { enotes_(await rpc('emp_note', { k: k, op: 'list', a: {} })); } catch (e) { ENOTES = null; lf = true; }
      const out = adminPayload_(); if (lf) out.__listFail = true; return out; },
    /* 200: «العطايا»: add · upd · del. 202: pay = 'out' من عهدته أو 'me' مني مباشرة، و from_inv تحوّل فاتورة الموظف لعطية (x.inv). لو تأثرت العهدة ينعاد تحميل كل البيانات. items بالترتيب: {p} صورة باقية أو {d} جديدة ترتفع هنا (مرة وحدة حتى لو انعادت المحاولة). الإضافة برقم طلب فما تتكرر */
    async apiEmpGift(k, op, x, items) {
      const a = { id: String(x.id || '') };
      if (op === 'from_inv') { delete a.id; Object.assign(a, { inv: String(x.inv || ''), type: String(x.type || '') }); }
      else if (op !== 'del') {
        const t = String(x.amount == null ? '' : x.amount).trim(), n = t === '' ? null : parseAmt_(t);
        if (n !== null && (!(n > 0) || n > 1000000)) throw new Error('اكتب المبلغ بالأرقام أو اتركه فارغاً');
        if (x.pay === 'out' && n === null) throw new Error('اكتب المبلغ، لأنها دُفعت من العهدة');
        Object.assign(a, { emp: String(x.emp || ''), type: String(x.type || ''), what: String(x.what || '').trim().replace(/\s+/g, ' '), amount: n === null ? '' : String(n), date: String(x.date || ''), photos: [], pay: x.pay === 'out' ? 'out' : 'me' });
        for (const it of (Array.isArray(items) ? items : []).slice(0, 3)) a.photos.push(it.d ? await API.apiUploadImg(k, it.d) : String(it.p || ''));
      }
      const g0 = (GIFTS || []).filter(g => g.id === a.id)[0], cu = op === 'from_inv' || a.pay === 'out' || !!(g0 && g0.inv) || GIFTS === null;
      const r = op === 'add' || op === 'from_inv' ? await withRid(v => rpc('emp_gift', { k: k, op: op, a: v }), 'gift_' + op, a) : await rpc('emp_gift', { k: k, op: String(op), a: a });
      if (op === 'from_inv') flush(); /* إشعار «اعتُمدت فاتورتك» المعتاد لو كانت تنتظر */
      let lf = false;
      if (cu) { GIFTS = null; try { await loadAdmin(k); } catch (e) { lf = true; } if (GIFTS === null) lf = true; }
      else try { gifts_(await rpc('emp_gift', { k: k, op: 'list', a: {} })); } catch (e) { GIFTS = null; lf = true; }
      const out = adminPayload_(); if (lf) out.__listFail = true; if (r && r.dup) out.__dup = true; return out; },
    async apiEmpPermSet(k, id, proj, what, on) { await rpc('emp_perm_set', { k: k, id: String(id), proj: String(proj), what: what === 'inv' ? 'inv' : 'rep', allow: !!on }); /* 180 */
      try { permsMeta_(await rpc('emp_perm_meta', { k: k })); } catch (e) { REPP = null; INVP = null; throw new Error('تم الحفظ، لكن تعذّر تحديث القائمة. حدّث الصفحة قبل أي تغيير آخر'); }
      return adminPayload_(); },
    async apiEmpAssetPerm(k, id, on) { await rpc('emp_asset_perm', { k: k, id: String(id), allow: !!on }); await astLoad_(); return adminPayload_(); },
    async apiInvAsset(k, id, asset, type) {
      if (!RAW || CRED.k !== k) await loadAdmin(k);
      await rpc('inv_asset_set', { k: k, t: '', ref: String(id), asset: String(asset || ''), typ: String(type || 'other') }); await astLoad_(); return adminPayload_();
    },
    /* 148: حذف مشروع ليس عليه أي بيانات (proj_del). حذف نهائي، والقاعدة ترفض لو عليه شيء */
    async apiProjectDel(k, id) {
      await rpc('proj_del', { k: k, id: String(id || '') });
      await loadAdmin(k); return adminPayload_();
    },
    async apiInvMatch(k, id, on) { return adminDo(k, 'inv_match', { id: id, on: !!on }); },
    async apiProjBudget(k, id, budget) { return adminDo(k, 'proj_budget', { id: id, budget: String(budget == null ? '' : budget) }); },
    async apiInvCat(k, id, cat) { if (INV_CAT_OK_.indexOf(String(cat || '')) < 0) throw new Error('اختر البند'); return adminDo(k, 'inv_cat', { id: id, cat: String(cat || '') }); }, /* 168: البند ما ينشال */
    async apiInvPaidBy(k, id, by, bank) { return adminDo(k, 'inv_paidby', { id: id, by: by === 'card' || by === 'own' ? by : 'cash', bank: by === 'card' ? String(bank || '') : '' }); },
    /* 163: البنوك: add (name) · ren (id, name) · del (id) · emp (emp, bank) */
    async apiBank(k, op, a) { const r = await rpc('bank_exec', { k: k, op: String(op), a: a || {} }); await bankLoad_(); return { r: r, d: adminPayload_() }; },
    /* 165: التعليمات: item_add (name) · item_ren (id, name) · item_del (id) · vid_add (item, title, url) · vid_upd (id, title, url) · vid_del (id) · emp (emp, on) */
    /* 178: مستندات المشروع (للمدير العام). add و addf يرفعون الملفات أول (صور أو PDF، حتى 5)، والإضافة برقم طلب على المشروع والاسم بدون مسارات الملفات */
    async apiPdoc(k, op, x, shots) {
      x = x || {};
      if (!RAW || CRED.k !== k) await loadAdmin(k);
      const name = String(x.name || '').replace(/[\u200B-\u200D\uFEFF]/g, '').replace(/\s+/g, ' ').trim().slice(0, 60).trim(), paths = [];
      let a;
      if (op === 'add' || op === 'ren') { if (!name) throw new Error('اكتب اسم المستند'); }
      if (op === 'add' || op === 'addf') {
        const list = (Array.isArray(shots) ? shots : []).slice(0, 5);
        if (!list.length) throw new Error(op === 'add' ? 'أرفق ملف المستند' : 'أرفق ملفاً');
        if (op === 'add' && !String(x.project || '')) throw new Error('المشروع غير موجود، حدّث الصفحة');
        for (const d of list) paths.push(d && d.pdf ? await pdfUp_(k, '', d.pdf) : await API.apiUploadImg(k, d));
      }
      if (op === 'add') a = { project: String(x.project), name: name, see: !!x.see };
      else if (op === 'ren') a = { id: String(x.id || ''), name: name };
      else if (op === 'see') a = { id: String(x.id || ''), on: !!x.on };
      else if (op === 'addf') a = { id: String(x.id || ''), files: paths };
      else if (op === 'del') a = { id: String(x.id || '') };
      else throw new Error('عملية غير معروفة');
      const r = op === 'add' ? await withRid(v => rpc('pdoc_exec', { k: k, op: 'add', a: Object.assign({}, v, { files: paths }) }), 'pdoc_add', a)
        : await rpc('pdoc_exec', { k: k, op: op, a: a });
      /* المستندات ما تغيّر شي ثاني، فتتحدث قائمتها بس (طلب واحد). لو انحفظت وفشل تحديث القائمة ما يطلع خطأ: ترجع __stale مثل باقي العمليات */
      const fresh = await pdocLoad_(), d = adminPayload_();
      if (!fresh) d.__stale = true;
      if (r && r.dup) d.__dup = true;
      if (r && r.same) d.__same = true; /* إضافة ملف: كل الملفات موجودة في المستند من قبل */
      return d;
    },
    async apiHowto(k, op, a) { const r = await rpc('howto_exec', { k: k, op: String(op), a: a || {} }); await howLoad_(); return { r: r, d: adminPayload_() }; },
    async apiInvWarranty(k, id, until) {
      if (until && !/^\d{4}-\d{2}-\d{2}$/.test(until)) throw new Error('التاريخ غير صحيح');
      return adminDo(k, 'inv_warranty', { id: id, until: until || '' });
    },

    async pushKey() {
      const r = await fetch(FN_URL, { headers: { apikey: SB_KEY } });
      const j = await r.json().catch(() => ({}));
      if (!j.pub) throw new Error('خدمة الإشعارات لا تستجيب، حاول لاحقاً');
      return j.pub;
    },

    async pushSave(cred, page, sub) {
      return page === 'admin' ? aexec(cred, 'push_sub', sub) : eexec(cred, 'push_sub', sub);
    },

    async apiAttHome(token, dataUrl, pos) { return attDo(token, 'att_home', dataUrl, pos, ''); },
    async apiAttIn(token, dataUrl, pos, project) { return attDo(token, 'att_in', dataUrl, pos, project); },
    async apiAttOut(token, dataUrl, pos) { return attDo(token, 'att_out', dataUrl, pos, ''); },
    async apiAttSeen(token, id) { return empDo(token, 'att_seen', { id: String(id || '') }); },
    /* الإصدار 121: «فهمت» على بطاقة مخالفات اليوم */
    async apiLogSeen(token) { return empDo(token, 'log_seen', {}); },
    /* الإصدار 143: «فهمت» على بطاقة تحويل الراتب */
    async apiPayMsgSeen(token, id) {
      await rpc('pay_msg_seen', { t: token, id: String(id || '') });
      const f = RAW && RAW.fin.filter(x => x.id === id)[0];
      if (f) f.details = Object.assign({}, f.details, { seen: '1' });
      return empPayload_(empById(RAW.me));
    },
    async apiGuideAdd(k, x) {
      const title = String(x.title || '').trim().slice(0, 120);
      if (!title) throw new Error('اكتب عنوان التوجيه');
      const points = (x.points || []).map(t => String(t || '').trim().slice(0, 400)).filter(Boolean).slice(0, 20);
      if (!points.length) throw new Error('اكتب نقطة واحدة على الأقل');
      let q = null;
      if (x.q) {
        const text = String(x.q.text || '').trim().slice(0, 200);
        const opts = (x.q.opts || []).map(t => String(t || '').trim().slice(0, 120));
        const ok = Number(x.q.ok);
        if (!text) throw new Error('اكتب السؤال');
        if (opts.filter(Boolean).length < 2) throw new Error('اكتب خيارين على الأقل');
        if (!(ok >= 0) || !opts[ok]) throw new Error('حدّد الإجابة الصحيحة');
        const keep = opts.map((t, i) => ({ t: t, i: i })).filter(o => o.t);
        q = { text: text, opts: keep.map(o => o.t), ok: String(keep.findIndex(o => o.i === ok)) };
      }
      /* 155: التوجيه على مشروع، ويوصل اللي عندهم تقريره في «تقاريره» (القاعدة تختارهم) */
      if (!x.project) throw new Error('اختر المشروع');
      const r = await gadmin(k, 'add', { project: String(x.project), title: title, points: points, q: q });
      flush();
      return reloadAdmin(k, r);
    },
    async apiGuideDel(k, id) { await gadmin(k, 'del', { id: id }); return reloadAdmin(k); },
    async apiGuideOpen(token, id) { await gemp(token, 'open', { id: id }); return true; },
    async apiGuideDone(token, id, secs, ans) {
      const r = await gemp(token, 'done', { id: id, secs: Math.round(Number(secs) || 0), ans: ans == null ? '' : String(ans) });
      return { ok: !!(r && r.ok), data: await reloadEmp(token) };
    },
    async apiEmpLang(k, empId, lang) { return adminDo(k, 'emp_lang', { emp: empId, lang: lang }); },
    async apiAttToggle(k, empId, on) { return adminDo(k, 'att_toggle', { emp: empId, on: !!on }); },
    async apiAttDel(k, id) { return adminDo(k, 'att_del', { id: id }); },
    /* الإصدار 97 */
    async apiAttBad(k, id, reason) { return adminDo(k, 'att_bad', { id: id, reason: String(reason || '') }); },
    async apiAttBadUndo(k, id) { return adminDo(k, 'att_bad_undo', { id: id }); },
    async apiInvFix(k, id, amount) { return adminDo(k, 'inv_fix', { id: id, amount: String(amount) }); },
    async apiAttSettings(k, x) {
      const st = String(x.start || '');
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(st)) throw new Error('وقت بداية الدوام غير صحيح');
      const g = Math.round(Number(x.grace));
      if (!(g >= 0 && g <= 180)) throw new Error('السماح بالدقائق من 0 إلى 180');
      return adminDo(k, 'settings_save', { WORK_START: st, GRACE_MIN: String(g), ATT_AUTO: x.auto ? '1' : '0', ATT_NOUT: (x.nout === undefined ? attCfg_().nout : x.nout) ? '1' : '0' });
    },
    attPhoto: imgUrl,

    /* الإصدار 62: تقارير تقدم الأعمال */
    async apiRepList() { return rpc('rep_list', { k: CRED.k || '', t: CRED.t || '' }); },
    async apiRepAdd(a) {
      const r = await rpc('rep_add', { k: CRED.k || '', t: CRED.t || '', a: a || {} });
      flush();
      return r;
    },
    async apiRepReply(id, v, txt) {
      const r = await rpc('rep_reply', { k: CRED.k || '', id: String(id || ''), v: String(v || ''), txt: String(txt || '') });
      if (v) flush();
      return r;
    },
    async apiRepEdit(id, a) { const r = await rpc('rep_edit', { k: CRED.k || '', id: String(id || ''), a: a || {} }); flush(); await agrLoad_(); return r; },
    async apiRepTick(id, item, undo, files, note) {
      const r = await rpc('rep_tick', { k: CRED.k || '', t: CRED.t || '', id: String(id || ''), item: String(item || ''), undo: !!undo, files: (files || []).map(f => ({ p: f.p, t: f.t })), note: String(note || '') });
      flush();
      return r;
    },
    async apiRepTickBack(id, item, pos) { return await rpc('rep_tick_back', { k: CRED.k || '', id: String(id || ''), item: String(item || ''), pos: Math.max(0, parseInt(pos, 10) || 0) }); }, /* v125: «تراجع» من التنبيه يرجّع العمل لمكانه بدون سطر الرجوع */
    async apiRepNow(id, item, undo) { const r = await rpc('rep_later_now', { k: CRED.k || '', t: CRED.t || '', id: String(id || ''), item: String(item || ''), undo: !!undo }); flush(); return r; }, /* v117 */
    async apiRepLreqReview(id, rid, ok, note) { const r = await rpc('rep_lreq_review', { k: CRED.k || '', id: String(id || ''), rid: String(rid || ''), ok: !!ok, note: String(note || '') }); flush(); return r; }, /* v117 */
    async apiRepLaterReview(id, item, ok, note) { const r = await rpc('rep_later_review', { k: CRED.k || '', id: String(id || ''), item: String(item || ''), ok: !!ok, note: String(note || '') }); flush(); return r; }, /* v117 */
    /* v123: طلب الموظف تغيير «تبدأ بعد» للعمل اللاحق (undo يلغي طلبه)، واعتماد المدير العام أو رفضه */
    async apiRepAfterReq(id, item, aft, undo) { const r = await rpc('rep_after_req', { t: CRED.t || '', id: String(id || ''), item: String(item || ''), aft: String(aft || ''), undo: !!undo }); if (!undo) flush(); return r; },
    async apiRepAfterReview(id, item, ok, note) { const r = await rpc('rep_after_review', { k: CRED.k || '', id: String(id || ''), item: String(item || ''), ok: !!ok, note: String(note || '') }); flush(); return r; },
    async apiRepUndone(id, item) { const r = await rpc('rep_undone', { k: CRED.k || '', id: String(id || ''), item: String(item || '') }); flush(); return r; },
    /* الإصدار 86: اعتماد الإنجاز أو إرجاعه، والتنبيه على عمل محدد، وتسجيل مشاهدة التنبيه */
    async apiRepReview(id, item, ok, note) { const r = await rpc('rep_review', { k: CRED.k || '', id: String(id || ''), item: String(item || ''), ok: !!ok, note: String(note || '') }); flush(); return r; },
    async apiRepAlert(id, item, emps, msg, rid) { const r = await rpc('rep_alert', { k: CRED.k || '', id: String(id || ''), item: String(item || ''), emps: emps || [], msg: String(msg || ''), rid: String(rid || '') }); flush(); return r; },
    /* الإصدار 133: موعد إنجاز العمل: التحديد والإلغاء مني، وطلب التمديد من الموظف المسؤول، واعتماده أو رفضه */
    async apiDueSet(id, item, emp, due, rid) { const r = await rpc('rep_due_set', { k: CRED.k || '', id: String(id || ''), item: String(item || ''), emp: String(emp || ''), due: String(due || ''), rid: String(rid || '') }); flush(); return r; },
    /* v142: موعد مجدول (emp فاضي = بدون موظف)، و«تم الموعد» */
    async apiMeetSet(id, item, emp, due, note, rid) { const r = await rpc('rep_meet_set', { k: CRED.k || '', id: String(id || ''), item: String(item || ''), emp: String(emp || ''), due: String(due || ''), note: String(note || ''), rid: String(rid || '') }); flush(); return r; },
    async apiMeetDone(did) { const r = await rpc('rep_meet_done', { k: CRED.k || '', t: CRED.t || '', did: String(did || '') }); flush(); return r; },
    /* 161: تكرار تذكير موعد الإنجاز للموظف (10 أو 30 أو 60 أو 180 دقيقة) */
    async apiDueRem(did, mins) { return rpc('rep_due_rem', { k: CRED.k || '', did: String(did || ''), mins: Number(mins) || 180 }); },
    async apiDueDel(did) { const r = await rpc('rep_due_del', { k: CRED.k || '', did: String(did || '') }); flush(); return r; },
    /* 159: الموظف يطلب تأكيد التركيب على اتفاق (أو يلغي طلبه)، والقائمة تتحدّث */
    async apiAgrInst(id, undo) { const r = await rpc('agr_emp', { t: CRED.t || '', op: undo ? 'icancel' : 'ireq', a: { id: String(id || '') } }); if (!undo) flush(); await agrLoad_(); return r; },
    async apiDueReq(did, due, note, undo) { const r = await rpc('rep_due_req', { t: CRED.t || '', did: String(did || ''), due: String(due || ''), note: String(note || ''), undo: !!undo }); if (!undo) flush(); return r; },
    async apiDueRev(did, ok, note) { const r = await rpc('rep_due_rev', { k: CRED.k || '', did: String(did || ''), ok: !!ok, note: String(note || '') }); flush(); return r; },
    async apiAlertSeen(id) { const r = await rpc('alert_seen', { t: CRED.t || '', id: String(id || '') }); flush(); return r; },
    async apiRepDecDel(id, item) { return rpc('rep_dec_del', { k: CRED.k || '', id: String(id || ''), item: String(item || '') }); },
    async trGet(texts, lang) { return rpc('tr_get', { k: CRED.k || '', t: CRED.t || '', texts: texts, tl: lang }); },
    async apiNotifs() { return rpc('notif_list', { k: CRED.k || '', t: CRED.t || '' }); },
    async apiRepUpload(x, onProgress) {
      const key = x.t === 'i' ? x.d : x.file;
      if (UPD.has(key)) return UPD.get(key);
      const ticket = (kind, ext) => rpc('rep_ticket', { k: CRED.k || '', t: CRED.t || '', kind: kind, ext: ext });
      let p;
      if (x.t === 'i') {
        const blob = dataUrlBlob(x.d);
        const r = await ticket('img', 'jpg');
        p = await putImg(r.path, blob);
      } else if (x.t === 'v') {
        const file = x.file;
        if (file.size > MAX_VID) throw new Error('الفيديو أكبر من الحد المسموح، صوّر مقطعاً أقصر');
        const ext = ((String(file.name || '').match(/\.(\w{2,4})$/) || [])[1] || 'mp4').toLowerCase();
        const known = { mov: 'video/quicktime', mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', '3gp': 'video/3gpp' };
        let type = String(file.type || '');
        if (['video/mp4', 'video/quicktime', 'video/webm', 'video/3gpp'].indexOf(type) < 0) type = known[ext] || 'video/mp4';
        const e2 = ext === 'm4v' || !known[ext] ? 'mp4' : ext;
        const r = await ticket('vid', e2);
        p = await put(r.path, file, type, onProgress);
      } else {
        const file = x.file;
        const ext = ((String(file.name || '').match(/\.(\w{2,5})$/) || [])[1] || '').toLowerCase();
        const types = { pdf: 'application/pdf', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', xls: 'application/vnd.ms-excel',
          docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', doc: 'application/msword' };
        if (!types[ext]) throw new Error('نوع الملف غير مدعوم');
        if (file.size > 20 * 1024 * 1024) throw new Error('حجم الملف أكبر من 20 ميغابايت');
        const r = await ticket('doc', ext);
        p = await put(r.path, file, types[ext], onProgress);
      }
      UPD.set(key, p);
      return p;
    },

    async apiEmp(token) {
      await loadEmp(token);
      const emp = empById(RAW.me);
      if (!emp) throw new Error('الرابط غير صالح');
      return empPayload_(emp);
    }
  };

  /* إذا رابط صورة أو فيديو انتهى أو انبطل (تدوير مفتاح التوقيع)، نطلب رابط جديد مرة وحدة بدون ما يبان للمستخدم */
  const SIGN_MARK = '/storage/v1/object/sign/' + BUCKET + '/';
  function pathOf(u) {
    const i = String(u || '').indexOf(SIGN_MARK);
    if (i < 0) return '';
    try { return decodeURIComponent(u.slice(i + SIGN_MARK.length).split('?')[0]); } catch (e) { return ''; }
  }
  async function healMedia(el) {
    const bad = el.currentSrc || el.src || '';
    const p = pathOf(bad);
    if (!p) return;
    const n = +(el.dataset.rs || 0);
    if (n >= 2) return;
    el.dataset.rs = n + 1;
    if (!(fresh(p) && UC[p].u !== bad)) { delete UC[p]; saveUC(); await signMany([p]).catch(() => {}); }
    const nu = UC[p] && UC[p].u;
    if (!nu || nu === bad) return;
    el.src = nu;
    if (el.tagName === 'VIDEO' && el.load) el.load();
  }
  document.addEventListener('error', e => {
    const el = e.target;
    if (el && (el.tagName === 'IMG' || el.tagName === 'VIDEO')) healMedia(el);
  }, true);

  window.API = API;
  window.fileUrl = fileUrl;
})();
