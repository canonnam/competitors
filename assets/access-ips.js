(() => {
  'use strict';
  const el = id => document.getElementById(id);
  const pageSize = 50;
  const clock = new Intl.DateTimeFormat('ko-KR', {timeZone: 'Asia/Seoul', year: 'numeric',
    month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'});
  const when = seconds => seconds ? clock.format(seconds * 1000) : '—';
  const hasPoint = row => Number.isFinite(row.lat) && Number.isFinite(row.lng);
  const pointKey = row => row.lat + ',' + row.lng;
  let key = '', data = null, page = 0, selectedPoint = '', map, markers, generation = 0, busy = false;

  function message(value = '', error = false) {
    el('message').textContent = value;
    el('message').toggleAttribute('data-error', error);
  }

  function lock() {
    generation++;
    key = '';
    data = null;
    busy = false;
    el('admin-key').value = '';
    el('admin-key').disabled = false;
    el('key-form').querySelector('button').disabled = false;
    el('search').value = '';
    el('state').value = '';
    selectedPoint = '';
    page = 0;
    if (map) map.remove();
    map = markers = null;
    el('ip-rows').replaceChildren();
    for (const id of ['period','map-summary','map-hint','row-count']) el(id).textContent = '';
    el('workspace').hidden = el('lock').hidden = true;
    el('key-form').hidden = false;
    message();
  }

  async function request(path, body) {
    const headers = {Authorization: 'Bearer ' + key};
    if (body) headers['Content-Type'] = 'application/json';
    const res = await fetch(path, {method: body ? 'POST' : 'GET', headers,
      body: body ? JSON.stringify(body) : undefined, cache: 'no-store', signal: AbortSignal.timeout(20000)});
    const json = await res.json();
    if (!res.ok) throw Object.assign(new Error(json.error || '요청을 완료하지 못했습니다.'), {status: res.status});
    return json;
  }

  function showMap(rows, fit) {
    const groups = new Map();
    for (const row of rows.filter(hasPoint)) {
      const id = pointKey(row);
      if (!groups.has(id)) groups.set(id, []);
      groups.get(id).push(row);
    }
    const located = rows.filter(hasPoint).length;
    el('map-summary').textContent = '위치 확인 ' + located + '개 IP · 위치 미확인 ' + (rows.length - located) + '개 IP';
    el('map-hint').textContent = !data.geoAvailable ? '위치 자료를 열 수 없습니다. IP 접속 정보는 아래 표에서 확인하세요.' :
      groups.size ? '' : '지도에 표시할 위치가 없습니다.';
    if (!window.L) { el('map-hint').textContent = '지도를 불러오지 못했습니다. 아래 표에서 지역을 확인하세요.'; return; }
    if (!map) {
      map = L.map('ip-map', {scrollWheelZoom: false, minZoom: 2, maxZoom: 12}).setView([36.4, 127.8], 7);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
      }).on('tileerror', () => { el('map-hint').textContent = '배경 지도를 불러오지 못했습니다. 아래 표에서 지역을 확인하세요.'; }).addTo(map);
      markers = L.layerGroup().addTo(map);
    }
    markers.clearLayers();
    const bounds = [];
    for (const [id, group] of groups) {
      const first = group[0], coords = [first.lat, first.lng];
      bounds.push(coords);
      const label = (first.place || '추정 위치') + ' · IP ' + group.length + '개';
      const popup = document.createElement('div');
      const title = document.createElement('p');
      title.textContent = label;
      const button = document.createElement('button');
      button.className = 'ui-button';
      button.textContent = '표에서 보기';
      button.onclick = () => {
        selectedPoint = id;
        page = 0;
        map.closePopup();
        render(false);
        el('clear-point').focus();
      };
      popup.append(title, button);
      const icon = L.divIcon({className: 'ip-marker', html: String(group.length), iconSize: [36, 36]});
      L.marker(coords, {icon, title: label, alt: label}).addTo(markers).bindPopup(popup);
    }
    if (fit && bounds.length) map.fitBounds(bounds, {padding: [28, 28], maxZoom: 9});
  }

  function cell(tr, value) {
    const td = tr.insertCell();
    td.textContent = value;
    return td;
  }

  function timeCell(tr, seconds) {
    if (!seconds) { cell(tr, '—'); return; }
    const td = tr.insertCell();
    const stamp = new Date(seconds * 1000);
    const day = document.createElement('time');
    day.className = 'ip-date';
    day.dateTime = stamp.toISOString();
    const parts = Object.fromEntries(clock.formatToParts(stamp).map(p => [p.type, p.value]));
    day.textContent = parts.year + '-' + parts.month + '-' + parts.day;
    const hour = document.createElement('span');
    hour.className = 'ip-time';
    hour.textContent = parts.hour + ':' + parts.minute;
    td.append(day, hour);
  }

  function render(fit = true) {
    if (!data) return;
    const query = el('search').value.trim().toLowerCase();
    const state = el('state').value;
    const rows = data.items.filter(row => (!state || (row.blockedAt ? 'blocked' : 'allowed') === state) &&
      (!query || [row.ip, row.place].some(v => v && v.toLowerCase().includes(query))) &&
      (!selectedPoint || pointKey(row) === selectedPoint));
    page = Math.max(0, Math.min(page, Math.ceil(rows.length / pageSize) - 1));
    const start = page * pageSize;
    const list = document.createDocumentFragment();
    for (const row of rows.slice(start, start + pageSize)) {
      const tr = document.createElement('tr'), ipCell = cell(tr, row.ip);
      if (row.firstSeen) window.NewsBadge?.appendToday(ipCell, new Date(row.firstSeen * 1000).toISOString());
      if (row.ip === data.currentIp) {
        const me = document.createElement('small'); me.className = 'ip-self'; me.textContent = '현재 내 IP'; ipCell.append(me);
      }
      cell(tr, row.place || '위치 미확인');
      timeCell(tr, row.firstSeen);
      timeCell(tr, row.lastSeen);
      cell(tr, row.hits.toLocaleString('ko-KR'));
      const status = document.createElement('span');
      status.className = 'ui-status';
      status.dataset.status = row.blockedAt ? 'error' : 'success';
      status.textContent = row.blockedAt ? '차단' : '허용';
      tr.insertCell().append(status);
      const button = document.createElement('button');
      button.className = 'ui-button';
      button.textContent = row.blockedAt ? '차단 해제' : '차단';
      button.setAttribute('aria-label', row.ip + ' ' + button.textContent);
      button.disabled = busy || (!row.blockedAt && (!data.currentIp || row.ip === data.currentIp));
      button.onclick = () => changeBlock(row);
      tr.insertCell().append(button);
      list.append(tr);
    }
    el('ip-rows').replaceChildren(list);
    el('empty').hidden = rows.length > 0;
    el('empty').textContent = data.items.length ? '조건에 맞는 접속 IP가 없습니다.' : '접속 기록이 아직 없습니다.';
    el('row-count').textContent = rows.length ? (start + 1) + '–' + Math.min(start + pageSize, rows.length) + ' / ' + rows.length + '개 IP' : '0개 IP';
    el('prev').disabled = page === 0;
    el('next').disabled = start + pageSize >= rows.length;
    el('clear-point').hidden = !selectedPoint;
    el('period').textContent = data.fromDate + '부터 최근 30일 · 한국시간 · ' + when(data.asOf) + ' 조회';
    showMap(rows, fit);
  }

  async function load(change) {
    if (busy) return;
    const id = ++generation;
    busy = true;
    let saved = false;
    el('key-form').querySelector('button').disabled = true;
    el('reload').disabled = true;
    if (data) render(false);
    message(change ? '차단 상태를 저장하고 있습니다.' : '접속 기록을 불러오고 있습니다.');
    try {
      if (change) { await request('/api/access-ips/block', change); saved = true; }
      if (id !== generation) return;
      const result = await request('/api/access-ips');
      if (id !== generation) return;
      data = result;
      el('workspace').hidden = el('lock').hidden = false;
      el('key-form').hidden = true;
      message(change ? change.ip + (change.blocked ? ' 접속을 차단했습니다.' : ' 차단을 해제했습니다.') : '');
    } catch (err) {
      if (id !== generation) return;
      if (!data || err.status === 401 || err.status === 403) lock();
      message(saved ? '변경을 저장했습니다. 목록을 새로고침해주세요.' : err.message, true);
    } finally {
      if (id === generation) {
        busy = false;
        el('key-form').querySelector('button').disabled = el('reload').disabled = false;
        render(!change);
      }
    }
  }

  function changeBlock(row) {
    const blocked = !row.blockedAt;
    const question = blocked ? row.ip + '의 지식 창고 접속을 차단할까요? 같은 IP를 쓰는 모든 기기에 적용됩니다.' :
      row.ip + '의 차단을 해제할까요?';
    if (window.confirm(question)) load({ip: row.ip, blocked});
  }

  el('key-form').onsubmit = e => { e.preventDefault(); key = el('admin-key').value.trim(); el('admin-key').value = ''; load(); };
  el('reload').onclick = () => load();
  el('lock').onclick = () => { lock(); el('admin-key').focus(); };
  for (const id of ['search','state']) el(id).addEventListener(id === 'search' ? 'input' : 'change', () => {
    page = 0; selectedPoint = ''; render();
  });
  el('clear-point').onclick = () => { selectedPoint = ''; page = 0; render(); };
  el('prev').onclick = () => { page--; render(false); };
  el('next').onclick = () => { page++; render(false); };
  window.addEventListener('pagehide', lock);
})();
