(() => {
  'use strict';
  const el = id => document.getElementById('ref-' + id);
  const search = el('search'), filter = el('filter'), groups = el('groups');
  const dialog = el('dialog'), body = el('body');
  const branch = el('branch');
  const libraries = {
    rules: ['운영규정','operating-regulations'],
    safety: ['안전관리계획서','safety-plan-library'],
    infection: ['감염병 지침','infection-guidelines'],
    committee: ['운영위원회 회의록','operating-committee'],
    budget: ['예산서·예산안','budget-library'],
    plan: ['사업계획서','business-plan-library'],
    evaluation: ['사업평가서','business-plan-library']
  };
  const requested = new URLSearchParams(location.search).get('branch');
  if (['anyang','incheon'].includes(requested)) branch.value = requested;
  branch.addEventListener('change', () => {
    const url = new URL(location.href);
    url.searchParams.set('branch',branch.value);
    history.replaceState(null,'',url);
  });
  let pending;
  const clean = value => value.toLowerCase().replace(/[\s·ㆍ]/g, '');
  const manual = 'https://www.carefor.co.kr/ct_att/contents_article/0/202412/45437/tQpnCkiztp.pdf#page=';
  const welfare = 'https://bokji.gangnam.go.kr/file/2/get/b083ebf7-e5fe-40ca-966d-62493ad2b989/download.do#page=';
  const revised = 'https://www.carefor.co.kr/ct_att/contents_article/0/202611/46949/eyQuXIZFMj.pdf#page=7';
  let data, taskIndex, guideIndex;

  function node(tag, text, cls) {
    const result = document.createElement(tag);
    if (text) result.textContent = text;
    if (cls) result.className = cls;
    return result;
  }
  function button(label, cls, action) {
    const result = node('button', label, cls);
    result.type = 'button';
    result.addEventListener('click', action);
    return result;
  }
  function link(title, url) {
    const result = node('a', title + ' ↗');
    result.href = url;
    result.target = '_blank';
    result.rel = 'noopener noreferrer';
    return result;
  }
  function addField(list, label, text) {
    list.append(node('dt', label), node('dd', text));
  }
  function originals(kinds) {
    const panel = node('section','','ref-originals');
    panel.setAttribute('aria-label','지점 등록 자료');
    const controls = node('div','','ref-file-controls');
    const site = branch.cloneNode(true);
    site.removeAttribute('id');
    site.setAttribute('aria-label','등록 자료 지점');
    site.value = branch.value;
    const kind = node('select');
    kind.setAttribute('aria-label','등록 자료 종류');
    for (const id of kinds) kind.append(new Option(libraries[id][0],id));
    const year = node('select');
    year.setAttribute('aria-label','자료 연도');
    const status = node('div','','ref-files');
    status.setAttribute('aria-live','polite');
    const source = link('자료함','/');
    controls.append(site, kinds.length>1 ? kind : node('b',libraries[kind.value][0]),year);
    panel.append(controls,status,source);
    body.append(panel);
    const refresh = async () => {
      pending?.abort();
      const request = pending = new AbortController();
      const selected = site.value, type = kind.value, label = site.selectedOptions[0].textContent;
      const [title,page] = libraries[type];
      year.hidden = true;
      year.replaceChildren(new Option('전체 연도',''));
      year.onchange = null;
      status.replaceChildren(node('p','등록 자료 조회 중…'));
      source.textContent = label+' '+title+' 자료함 ↗';
      const sourceUrl = '/'+page+'.html?branch='+selected;
      source.href = sourceUrl;
      try {
        const query = new URLSearchParams({branch:selected,kind:type});
        const response = await fetch('/api/governance-library/reference?'+query,{
          credentials:'same-origin',cache:'no-store',signal:request.signal
        });
        if (!response.ok) throw Error('reference');
        const result = await response.json();
        if (request.signal.aborted) return;
        const docs = result.documents;
        const prefix = page==='business-plan-library' ? '/api/business-plan-library/files/' : '/api/governance-library/files/';
        if (result.branch!==selected || result.kind!==type || !Array.isArray(docs) ||
            !docs.every(d=>d.branch===selected && d.kind===type && /^[a-f0-9]{32}$/.test(d.id)
               && d.downloadUrl===prefix+d.id && Number.isInteger(d.year))) throw Error('scope');
        if (!docs.length) {
          status.replaceChildren(node('p',label+'에 등록된 '+title+' 자료가 없습니다.'));
          return;
        }
        const years = [...new Set(docs.map(d=>d.year))].sort((a,b)=>b-a);
        for (const y of years) year.append(new Option(y+'년',String(y)));
        year.hidden = years.length<2;
        year.onchange = () => {
          source.href = sourceUrl+(year.value?'&year='+year.value:'');
          status.replaceChildren();
          for (const d of docs) {
            if (year.value && String(d.year)!==year.value) continue;
            const row = node('div','','ref-file'), info = node('div');
            const name = node('b',d.title);
            NewsBadge.appendToday(name,d.createdAt);
            const details = [d.year+'년',d.documentDate,'v'+d.revision,d.filename.split('.').pop().toUpperCase()].filter(Boolean);
            info.append(name,node('small',details.join(' · ')));
            if (d.needsReview) {
              const flag = node('span','확인 필요','ui-status');
              flag.dataset.status='warning';
              info.append(flag);
            }
            const original = node('a','원본 다운','ui-button');
            original.href = d.downloadUrl;
            original.download = d.filename;
            original.setAttribute('aria-label',label+' '+d.title+' 버전 '+d.revision+' 원본 다운로드');
            row.append(info,original);
            status.append(row);
          }
          status.scrollTop=0;
        };
        year.onchange();
      } catch {
        if (request.signal.aborted) return;
        status.replaceChildren(node('p',label+' 자료를 불러오지 못했습니다.'),button('다시 불러오기','ui-button',refresh));
      }
    };
    site.onchange = () => {
      branch.value = site.value;
      branch.dispatchEvent(new Event('change'));
      refresh();
    };
    kind.onchange = refresh;
    refresh();
  }
  function related(title, items, show) {
    if (!items.length) return;
    const box = node('details'), links = node('div', '', 'ref-links');
    box.open = items.length <= 4;
    box.append(node('summary', title + ' ' + items.length), links);
    items.forEach(item => links.append(button(item.name, 'ui-button', () => show(item))));
    body.append(box);
  }
  function openDetail(item, from) {
    pending?.abort();
    el('title').textContent = item.name;
    const list = node('dl');
    body.replaceChildren();
    if (item.libraries?.length) originals(item.libraries);
    body.append(list);
    if (from) body.prepend(button('← ' + from.name, 'ui-button', () => showItem(from)));
    if (!dialog.open) dialog.showModal();
    el('close').focus({preventScroll:true});
    dialog.scrollTop = 0;
    return list;
  }
  function showItem(item, from) {
    if (item.related) showGuide(item, from);
    else showTask(item, from);
  }
  function showTask(task, from) {
    const list = openDetail(task, from);
    const timing = node('section');
    timing.className = 'kb-task-timing';
    timing.append(node('strong','주기·처리 시점'),node('p',task.when));
    list.before(timing);
    addField(list, task.group, task.who);
    if (task.docs === '–') addField(list,'준비·확인 자료','별도 서식은 확인되지 않았습니다.');
    else {
      const files = node('dd');
      files.className = 'kb-task-files';
      const items = task.docs.split(/,(?![^()]*\))/).map(v=>v.trim()).filter(Boolean);
      for (const text of items) files.append(node('div',text));
      list.append(node('dt','준비·확인 자료'),files);
    }
    if (task.proof && task.proof !== '원문에 따라 확인') addField(list, '실무 증빙 예시', task.proof.replaceAll(',', ', '));
    related('연결 지침·문서', data.guides.filter(g => g.related.includes(data.tasks.indexOf(task))), g => showItem(g, task));
    if (task.source && task.group!=='기관 자체 기준') body.append(link(task.source.label, task.source.url));
    if (task.laws.length) {
      const box = node('details');
      box.append(node('summary', '법령·고시 원문 ' + task.laws.length + '건'));
      for (const id of task.laws) {
        const [article, name, day, serial] = data.laws[id], notice = serial.length > 8;
        const path = (notice ? '행정규칙/' : '법령/') + encodeURIComponent(name.replaceAll(' ', ''));
        const suffix = notice || article.startsWith('별') ? '' : '/' + article;
        const old = notice ? 'admRulInfoP.do?admRulSeq=' : 'lsInfoP.do?lsiSeq=';
        const row = node('div');
        row.append(link(name + ' ' + article, 'https://www.law.go.kr/' + path + suffix),
          link(day + ' 시행본', 'https://www.law.go.kr/LSW/' + old + serial));
        box.append(row);
      }
      body.append(box);
    }
  }
  function showGuide(guide, from) {
    const list = openDetail(guide, from), i = data.guides.indexOf(guide);
    const type = i < 10 ? '급여제공지침' : i < 13 ? '기타지침' : i === 13 ? '운영규정' : '안전·감염·영상정보';
    const source = /^\d+$/.test(guide.indicator) ? '공단 지표 ' + guide.indicator : guide.indicator + ' 기준';
    addField(list, type + ' · ' + source, guide.description);
    if (i <= 13) addField(list, '교육 주기', '전 직원 연 1회 이상, 신규 직원은 급여개시일부터 7일 이내');
    addField(list, '현장 확인 질문', guide.question);
    related('관련 업무', guide.related.map(id => data.tasks[id]), t => showItem(t, guide));
    if (i <= 13) body.append(link('공단 평가매뉴얼', manual + (i === 13 ? '22' : '40')), link('직원교육 질의응답', revised));
    if (i === 15 || i === 17) body.append(link('복지부 사업안내', welfare + (i === 15 ? '247' : '256')));
    if (i === 16 || i === 18 || i === 19 || i === 21) body.append(link('공단 평가매뉴얼', manual + (i === 16 ? '89' : i === 21 ? '113' : '142')));
  }

  function toggle(card) {
    const top = card.getBoundingClientRect().top;
    const opening = card.getAttribute('aria-expanded') !== 'true';
    for (const b of groups.querySelectorAll('.ref-group')) {
      const expanded = b === card && opening;
      b.setAttribute('aria-expanded', String(expanded));
      document.getElementById(b.getAttribute('aria-controls')).hidden = !expanded;
    }
    card.focus({preventScroll:true});
    const actual = card.getBoundingClientRect().top;
    if (actual < 0 || actual > window.innerHeight - 190 || actual !== top) card.scrollIntoView({block:'start'});
  }
  function renderGroup({group, ids}, n, open) {
    const card = button('', 'ref-group', () => toggle(card));
    const title = node('span'), box = node('section', '', 'ref-list');
    const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const path = document.createElementNS(icon.namespaceURI, 'path');
    for (const [key,value] of Object.entries({viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':'1.8','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'})) icon.setAttribute(key,value);
    icon.dataset.tone = group.tone;
    path.setAttribute('d',group.symbol);
    icon.append(path);
    title.append(node('b',group.title),node('small',ids.length + '건'));
    card.append(icon,title);
    card.id = 'ref-group-' + n;
    box.id = 'ref-list-' + n;
    box.hidden = !open;
    box.setAttribute('aria-labelledby', card.id);
    card.setAttribute('aria-controls',box.id);
    card.setAttribute('aria-expanded',String(open));
    for (let cols=1; cols<=4; cols++) box.style.setProperty('--r'+cols, Math.floor(n/cols)+2);
    const labels = node('div','','ref-labels');
    labels.append(node('span',group.title + ' 업무'),node('span','주기·기한 요약'));
    box.append(labels);
    for (const id of ids) {
      const task = data.tasks[id];
      const row = button('', 'ref-job', () => showItem(task));
      const heading = node('b',task.name);
      NewsBadge.appendToday(heading, task.updated);
      row.append(heading,node('span',task.summary));
      box.append(row);
    }
    box.append(button(group.title + ' 접기', 'ref-collapse', () => toggle(card)));
    groups.append(card,box);
  }
  function render() {
    const term = clean(search.value), words = search.value.trim().split(/\s+/).map(clean);
    const matches = text => words.every(w => text.includes(w));
    const selected = filter.value;
    const sections = data.categories.map(group => ({group,ids:group.ids.filter(id =>
      (!selected || data.tasks[id].group === selected) && matches(taskIndex[id]))})).filter(s => s.ids.length);
    const count = sections.reduce((acc,s) => acc+s.ids.length,0);
    const guides = data.guides.filter((g,i) => matches(guideIndex[i]) && (!selected || g.related.some(id=>data.tasks[id].group===selected)));
    const docs = el('docs');
    docs.replaceChildren();
    for (const guide of guides) {
      const row = button(guide.name, 'ref-guide', () => showItem(guide));
      NewsBadge.appendToday(row,guide.updated);
      docs.append(row);
    }
    el('doc-count').textContent = guides.length;
    el('guides').hidden = !guides.length;
    if (!count && guides.length) el('guides').open = true;
    el('reset').hidden = !selected && !term;
    el('count').textContent = count;
    groups.replaceChildren();
    const first = term && sections.find(s => clean(s.group.title).startsWith(term));
    sections.forEach((section,n) => renderGroup(section,n,first ? section === first : sections.length === 1 || (count<=10 && n===0)));
    if (!count) groups.append(node('p',guides.length?'위 문서 목록에서 지침을 확인하세요.':'일치하는 업무가 없습니다. 검색어나 분류를 바꿔 보세요.'));
  }
  async function load() {
    el('retry').hidden = true;
    el('status').textContent = '기준표를 불러오고 있습니다.';
    try {
      const response = await fetch('/data/admin_reference.json');
      if (!response.ok) throw Error('catalog');
      data = await response.json();
      if (!data.tasks.length || !data.guides.length) throw Error('empty');
      const {tasks,guides,categories,laws} = data;
      const byTask = tasks.map((_,id)=>guides.filter(g=>g.related.includes(id)));
      const keywords = item => (item.libraries||[]).map(k=>libraries[k][0]).join(' ');
      taskIndex = tasks.map((t,i)=>clean([t.name,t.group,t.when,t.who,t.docs,t.proof,t.source?.label,keywords(t),
        categories.find(g=>g.ids.includes(i)).title,...t.laws.map(k=>laws[k].slice(0,2).join(' ')),...byTask[i].map(g=>g.name)].join(' ')));
      guideIndex = guides.map(g=>clean([g.name,g.description,keywords(g),...g.related.map(i=>tasks[i].name)].join(' ')));
      for (const group of new Set(tasks.map(t=>t.group))) filter.append(new Option(group,group));
      render();
      el('status').hidden = true;
      el('catalog').hidden = false;
    } catch {
      el('status').dataset.status = 'error';
      el('status').textContent = '기준표를 불러오지 못했습니다. 로그인 상태를 확인한 후 다시 시도하세요.';
      el('retry').hidden = false;
    }
  }
  search.addEventListener('input',render);
  filter.addEventListener('change',render);
  el('reset').addEventListener('click',()=>{search.value=filter.value='';render();search.focus();});
  el('close').addEventListener('click',()=>dialog.close());
  dialog.addEventListener('close',()=>{if (!dialog.open) pending?.abort();});
  el('retry').addEventListener('click',load);
  load();
})();
