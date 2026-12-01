(function () {
  'use strict';
  const data = typeof module === 'object' && module.exports ? require('./statistics-data.js') : window.STATISTICS_LIBRARY;
  const docs = new Map(data.documents.map(doc => [doc.id, doc]));
  const validIds = new Set(data.bookmarks.map(item => item.id));
  const normalize = value => String(value || '').normalize('NFKC').toLocaleLowerCase('ko').replace(/\s+/g, ' ').trim();
  function readSaved(raw) {
    try { const parsed = JSON.parse(raw); return new Set(Array.isArray(parsed) ? parsed.filter(id => validIds.has(id)) : []); }
    catch { return new Set(); }
  }
  function filterItems({view='bookmarks', query='', topic='', savedOnly=false, saved=new Set(), documentId=''} = {}) {
    const words = normalize(query).split(' ').filter(Boolean);
    return (view === 'documents' ? data.documents : data.bookmarks).filter(item => {
      const doc = view === 'documents' ? item : docs.get(item.documentId);
      if (topic && !(view === 'documents' ? item.topics.includes(topic) : item.topic === topic)) return false;
      if (view === 'bookmarks' && ((savedOnly && !saved.has(item.id)) || (documentId && item.documentId !== documentId))) return false;
      const haystack = normalize([doc.title, doc.author, doc.publisher, doc.survey, doc.published, doc.summary, ...(doc.topics || []), item.title, item.insight, item.action, item.figure, item.metric, item.metricLabel, ...(item.rows || []).flat()].join(' '));
      return words.every(word => haystack.includes(word));
    });
  }
  if (typeof module === 'object' && module.exports) { module.exports = {readSaved, filterItems}; return; }
  const $ = id => document.getElementById(id);
  const escape = value => String(value).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  const icon = '<svg width="15" height="17" viewBox="0 0 16 18" fill="none" aria-hidden="true"><path d="M3 2h10v14l-5-3-5 3V2Z" stroke="currentColor" stroke-width="1.5"/></svg>';
  const storageKey = 'vida.statistics.bookmarks.v1';
  let saved = new Set();
  try { saved = readSaved(localStorage.getItem(storageKey)); } catch { /* Private browsing still allows this session's bookmarks. */ }
  const state = {view:'bookmarks',query:'',topic:'',savedOnly:false,documentId:''};
  let activeBookmark = null, toastTimer;
  const saveButton = item => `<button class="save-button" data-save="${item.id}" aria-pressed="${saved.has(item.id)}" aria-label="${escape(item.title)} ${saved.has(item.id) ? '저장 해제' : '책갈피 저장'}">${icon}<span>${saved.has(item.id) ? '저장됨' : '저장'}</span></button>`;
  const sourceLink = item => {
    const doc = docs.get(item.documentId);
    if (item.sourceAnchor) return doc.sourceUrl + '#' + item.sourceAnchor;
    return doc.downloadUrl ? doc.downloadUrl + '#page=' + item.pdfPage : doc.sourceUrl;
  };
  const external = (url, label, cls='') => `<a href="${escape(url)}" target="_blank" rel="noopener noreferrer"${cls ? ` class="${cls}"` : ''}>${escape(label)}</a>`;
  const publisher = doc => doc.publisher || '한국보건사회연구원';
  const publication = doc => doc.publication || '보건복지포럼';
  const period = (doc, item) => (item && item.periodLabel) || doc.periodLabel || `조사 ${doc.year}년`;
  const relatedSource = doc => doc.relatedUrl ? `<div class="related-source">${external(doc.relatedUrl,doc.relatedLabel)}<p>${escape(doc.relatedNote)}</p></div>` : '';
  const reportTable = (item, doc) => `<div class="report-panel"><span class="report-kind">${doc.format === 'article' ? '기사 인용 통계' : '원문 표 요약'}</span><strong>${escape(item.metric)}</strong><span>${escape(item.metricLabel)}</span><table><caption class="sr-only">${escape(item.title)}</caption><tbody>${item.rows.map(([label,value]) => `<tr><th scope="row">${escape(label)}</th><td>${escape(value)}</td></tr>`).join('')}</tbody></table></div>`;
  function sourceLocation(item, doc) {
    if (doc.format === 'viewer') return `뷰어 ${item.viewerPage}쪽 · 본문 ${item.printedPage}쪽 ${item.figure}`;
    if (doc.format === 'article') return '기사 인용 · 보건복지부 국회 제출자료';
    if (doc.format === 'journal') return `${publisher(doc)} · ${item.figure}`;
    return `본문 ${item.printedPage}쪽 · PDF ${item.pdfPage}/${doc.pdfPages} · ${publisher(doc)}`;
  }
  function sourceLabel(doc, pdfLabel) {
    if (doc.format === 'viewer') return '국회도서관 원문 보기 ↗';
    if (doc.format === 'article') return '보도 기사 원문 보기 ↗';
    if (doc.format === 'journal') return '학술지 원문 보기 ↗';
    return pdfLabel;
  }
  function documentLinks(doc) {
    if (!doc.downloadUrl) return external(doc.sourceUrl,sourceLabel(doc),'action-link primary');
    return external(doc.downloadUrl,'원문 PDF 다운로드 ↗','action-link primary')
      + external(doc.sourceUrl,'발행기관 자료 페이지 ↗','action-link');
  }
  function documentExtent(doc) {
    if (doc.format === 'viewer') return `원문 뷰어 ${doc.viewerPages}쪽`;
    if (doc.format === 'article') return '기사 인용';
    if (doc.format === 'journal') return `본문 ${doc.pages}쪽`;
    return `본문 ${doc.pages}쪽 · PDF ${doc.pdfPages}페이지`;
  }
  function bookmarkCard(item) {
    const doc = docs.get(item.documentId);
    return `<article class="bookmark-card" id="${item.id}">
      ${item.rows ? reportTable(item,doc) : `<button class="capture-button" data-open="${item.id}" aria-label="${escape(item.title)} 원문 캡처 확대"><img src="${item.image}" alt="${escape(item.alt)}" width="${item.capture[2]-item.capture[0]}" height="${item.capture[3]-item.capture[1]}" loading="lazy"><span>원문 캡처 확대 ↗</span></button>`}
      <div class="bookmark-content"><div class="bookmark-top"><span class="topic-tag">${item.topic}</span>${saveButton(item)}</div>
      <h3><button data-open="${item.id}">${item.title}</button></h3><p class="insight">${item.insight}</p>
      <div class="application"><strong>현장에서 살펴볼 점</strong>${item.action}</div><p class="caveat">${item.caveat}</p>
      <div class="bookmark-source"><span>${doc.survey} · ${doc.author} · 발행 ${doc.published}</span>${external(sourceLink(item),sourceLabel(doc,`원문 ${item.printedPage}쪽 · ${item.figure} 보기 ↗`))}<span>${sourceLocation(item,doc)}</span></div>${relatedSource(doc)}</div></article>`;
  }
  function documentCard(doc) {
    const count = data.bookmarks.filter(item => item.documentId === doc.id).length;
    return `<article class="document-card"><div class="doc-number" aria-hidden="true">${String(data.documents.indexOf(doc)+1).padStart(2,'0')}</div><div>
      <div class="doc-meta">${publication(doc)} · ${publisher(doc)} · ${doc.author}</div><h3>${doc.title}</h3><p>${doc.summary}</p>
      <div class="doc-meta">${period(doc)} · 발행 ${doc.published} · ${documentExtent(doc)}</div><p>${doc.scope}</p>${doc.viewerNote ? `<p>${escape(doc.viewerNote)}</p>` : ''}${relatedSource(doc)}
      <div>${doc.topics.map(topic => `<span class="topic-tag">${topic}</span>`).join(' ')}</div></div><div class="doc-actions">
      ${documentLinks(doc)}<button data-document="${doc.id}">선정한 책갈피 ${count}개 보기 →</button></div></article>`;
  }
  function updateSavedButtons() {
    document.querySelectorAll('[data-save]').forEach(button => {
      const item = data.bookmarks.find(entry => entry.id === button.dataset.save), isSaved = saved.has(item.id);
      button.setAttribute('aria-pressed', String(isSaved));
      button.setAttribute('aria-label', item.title + (isSaved ? ' 저장 해제' : ' 책갈피 저장'));
      button.querySelector('span').textContent = isSaved ? '저장됨' : '저장';
    });
    $('saved-count').textContent = saved.size;
  }
  function render() {
    const items = filterItems({...state,saved});
    const isBookmarks = state.view === 'bookmarks';
    $('bookmarks-view').hidden = !isBookmarks;
    $('documents-view').hidden = isBookmarks;
    $('saved-only').hidden = !isBookmarks;
    $('saved-only').setAttribute('aria-pressed',String(state.savedOnly));
    $('bookmarks-tab').setAttribute('aria-pressed',String(isBookmarks));
    $('documents-tab').setAttribute('aria-pressed',String(!isBookmarks));
    document.querySelectorAll('[data-topic]').forEach(button => button.setAttribute('aria-pressed',String(button.dataset.topic === state.topic)));
    $('results-count').textContent = `${state.documentId ? docs.get(state.documentId).title + ' · ' : ''}${isBookmarks ? '책갈피' : '자료'} ${items.length}개`;
    $('results-hint').textContent = isBookmarks ? '제목을 누르면 출처와 해석을 자세히 볼 수 있습니다.' : '원문 링크는 새 창에서 열립니다.';
    const list = $(isBookmarks ? 'bookmarks-view' : 'documents-view');
    list.innerHTML = items.map(isBookmarks ? bookmarkCard : documentCard).join('');
    items.forEach((item, index) => window.NewsBadge.appendToday(list.children[index].querySelector('h3'), item.updatedAt));
    $('empty-state').hidden = items.length !== 0;
    $('empty-message').textContent = state.savedOnly && !saved.size ? '마음에 드는 자료에서 저장 버튼을 눌러보세요. 이 브라우저에 보관됩니다.' : '검색어를 줄이거나 다른 주제를 선택해 보세요.';
    updateSavedButtons();
  }
  function openBookmark(id) {
    const item = data.bookmarks.find(entry => entry.id === id);
    if (!item) return;
    activeBookmark = item;
    const doc = docs.get(item.documentId);
    $('capture-title').textContent = item.title;
    window.NewsBadge.appendToday($('capture-title'), item.updatedAt);
    $('capture-topic').textContent = `${item.topic} · ${period(doc,item)}`;
    $('capture-content').innerHTML = `${item.rows ? reportTable(item,doc) : `<figure class="dialog-figure"><img src="${item.image}" alt="${escape(item.alt)}" width="${item.capture[2]-item.capture[0]}" height="${item.capture[3]-item.capture[1]}"><figcaption>${doc.author}, 「${doc.title}」, ${publication(doc)} ${doc.published}, ${publisher(doc)}.<br>본문 ${item.printedPage}쪽 ${item.figure} · PDF ${item.pdfPage}페이지 / ${doc.pdfPages}. 제목·단위·주석을 포함한 원문 발췌.</figcaption></figure>`}
      <div class="dialog-copy"><p class="insight">${item.insight}</p><div class="application"><strong>현장에서 살펴볼 점 · 더비다의 활용 아이디어</strong>${item.action}</div><p class="caveat">${item.caveat}</p><p class="dialog-document">${doc.scope}</p>${doc.format === 'viewer' ? `<p class="dialog-document">${publisher(doc)} · ${publication(doc)}<br>${sourceLocation(item,doc)}<br>국회도서관에서 ‘원문보기’를 누른 뒤 뷰어 쪽수를 입력하세요.</p>` : ''}${relatedSource(doc)}</div>
      <div class="dialog-actions">${external(sourceLink(item),sourceLabel(doc,'해당 페이지 원문 ↗'),'action-link primary')}${doc.downloadUrl ? `${external(doc.downloadUrl,'원문 PDF 다운로드 ↗','action-link')}${item.image ? external(item.image,'캡처 크게 열기 ↗','action-link') : ''}` : ''}${saveButton(item)}</div>`;
    const dialog = $('capture-dialog');
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
    document.body.style.overflow = 'hidden';
  }
  function notify(message) {
    clearTimeout(toastTimer); $('save-status').textContent = message;
    toastTimer = setTimeout(() => { $('save-status').textContent = ''; }, 3500);
  }
  function toggleSaved(id) {
    if (!validIds.has(id)) return;
    if (saved.has(id)) saved.delete(id); else saved.add(id);
    let persistent = true;
    try { localStorage.setItem(storageKey, JSON.stringify([...saved])); } catch { persistent = false; }
    if (state.savedOnly && !$('capture-dialog').open) render(); else updateSavedButtons();
    notify(persistent ? (saved.has(id) ? '이 브라우저에 책갈피를 저장했습니다.' : '저장한 책갈피를 해제했습니다.') : '브라우저 저장이 제한되어 이번 화면에서만 유지됩니다.');
  }
  $('topics').innerHTML = ['',...data.topics].map(topic => `<button class="topic-button" data-topic="${topic}" aria-pressed="${!topic}">${topic || '전체'}</button>`).join('');
  $('document-total').textContent = `선정 자료 ${data.documents.length}편`;
  $('bookmark-total').textContent = `통계 책갈피 ${data.bookmarks.length}개`;
  $('documents-tab').querySelector('.tab-count').textContent = data.documents.length;
  $('bookmarks-tab').querySelector('.tab-count').textContent = data.bookmarks.length;
  const highlights = {'choosing-a-home':'입소 상담','facility-evaluation':'기관평가의 분포','fall-repeat':'낙상 기록'};
  $('highlights').innerHTML = Object.keys(highlights).map(id => {
    const item = data.bookmarks.find(entry => entry.id === id), doc = docs.get(item.documentId);
    return `<button class="highlight" data-open="${id}"><small>${highlights[id]}</small><strong>${item.metric}</strong><span>${item.metricLabel}</span><em>${period(doc,item)} · 원문과 해석 보기 ↗</em></button>`;
  }).join('');
  $('highlights').querySelectorAll('[data-open]').forEach(button => {
    const item = data.bookmarks.find(entry => entry.id === button.dataset.open);
    window.NewsBadge.appendToday(button.querySelector('small'), item.updatedAt);
  });
  $('statistics-search').addEventListener('input', event => {state.query = event.target.value; state.documentId = ''; render();});
  document.addEventListener('click', event => {
    const open = event.target.closest('[data-open]'), save = event.target.closest('[data-save]'), topic = event.target.closest('[data-topic]'), doc = event.target.closest('[data-document]');
    if (open) openBookmark(open.dataset.open);
    if (save) toggleSaved(save.dataset.save);
    if (topic) {state.topic = topic.dataset.topic; state.documentId = ''; render();}
    if (doc) {Object.assign(state,{view:'bookmarks',query:'',topic:'',savedOnly:false,documentId:doc.dataset.document}); $('statistics-search').value = ''; render(); $('library').scrollIntoView({block:'start'}); $('bookmarks-tab').focus({preventScroll:true});}
  });
  for (const view of ['bookmarks','documents']) $(view+'-tab').addEventListener('click', () => {state.view = view; state.documentId = ''; render();});
  $('saved-only').addEventListener('click', () => {state.savedOnly = !state.savedOnly; render();});
  $('reset-filters').addEventListener('click', () => {Object.assign(state,{query:'',topic:'',savedOnly:false,documentId:''}); $('statistics-search').value = ''; render(); $('statistics-search').focus();});
  $('close-capture').addEventListener('click', () => $('capture-dialog').close());
  $('capture-dialog').addEventListener('close', () => {
    document.body.style.overflow = '';
    if (state.savedOnly) {const id = activeBookmark && activeBookmark.id; render(); const opener = document.querySelector(`[data-open="${id}"]`); (opener || $('saved-only')).focus({preventScroll:true});}
    activeBookmark = null;
  });
  window.addEventListener('storage', event => {if (event.key === storageKey || event.key === null) {saved = readSaved(event.key === null ? null : event.newValue); render();}});
  render();
  const initialId = location.hash.slice(1);
  if (validIds.has(initialId)) openBookmark(initialId);
})();
