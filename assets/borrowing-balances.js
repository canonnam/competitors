(() => {
  'use strict';
  const status = document.getElementById('balance-status');
  const retry = document.getElementById('balance-retry');
  const list = document.getElementById('balance-branches');
  const format = new Intl.NumberFormat('ko-KR');
  const won = value => format.format(value) + '원';

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function repaymentTotal(loan) {
    return loan.repayments.reduce((total, payment) => total + payment.amount, 0);
  }

  function loanDetails(loan) {
    const details = element('details', 'principal-record');
    if (loan.highlight) {
      details.id = 'loan-' + loan.highlight;
      details.open = location.hash === '#' + details.id;
    }
    const summary = element('summary');
    const lender = element('strong', '', loan.lender);
    window.NewsBadge.appendToday(lender, loan.updatedAt);
    const title = element('span', 'principal-label');
    title.append(lender, element('small', '', loan.kind + (loan.principal === null ? '' : ' · 원금 ' + won(loan.principal))));
    const repayments = repaymentTotal(loan);
    const balance = loan.include ? '잔액 ' + won(loan.principal - repayments) : '잔액 확인 필요';
    summary.append(title, element('span', 'principal-amount', balance));
    const body = element('div', 'principal-evidence');
    const amounts = element('dl', 'principal-values');
    for (const [label, value] of [
      ['차입 원금', loan.principal === null ? '기초원금 미확인' : won(loan.principal)],
      ['대조한 원금 상환', loan.repayments.length ? won(repayments) : '연결된 거래 없음']
    ]) {
      const pair = element('div');
      pair.append(element('dt', '', label), element('dd', '', value));
      amounts.append(pair);
    }
    body.append(amounts, element('p', '', loan.origin + ' · ' + loan.note));
    if (loan.repayments.length) {
      const payments = element('ul', 'principal-payments');
      payments.setAttribute('aria-label', '대조한 원금 상환 내역');
      for (const p of loan.repayments) payments.append(element('li', '', p.date + '　' + won(p.amount) + (p.evidence ? ' · ' + p.evidence : '')));
      body.append(payments);
    }
    if (loan.review) body.append(element('p', 'principal-review', '확인 필요 · ' + loan.review));
    body.append(element('p', 'muted', '근거　' + loan.source));
    details.append(summary, body);
    return details;
  }

  function branchView(branch) {
    const card = element('article', 'branch-card principal-card ' + branch.id);
    card.append(element('h3', 'location', branch.name), element('p', 'principal-caption', branch.label));
    const included = branch.loans.filter(loan => loan.include);
    const total = included.reduce((n, loan) => n + loan.principal - repaymentTotal(loan), 0);
    card.append(element('strong', 'principal-total', included.length ? won(total) : '잔액 확인 필요'),
      element('p', 'principal-note', branch.description));
    branch.loans.forEach(loan => card.append(loanDetails(loan)));
    const documents = element('a', 'ui-button', '잔액·상환이력 원본');
    const url = new URL(location.href);
    url.searchParams.set('branch', branch.id);
    url.hash = 'borrowing-documents';
    documents.href = url.href;
    documents.setAttribute('aria-label', branch.name + ' 잔액·상환이력 원본 보기');
    documents.addEventListener('click', event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      const select = document.getElementById('bp-branch');
      select.value = branch.id;
      select.dispatchEvent(new Event('change'));
      document.getElementById('borrowing-documents').scrollIntoView();
      select.focus({preventScroll: true});
    });
    card.append(documents);
    return card;
  }

  function reportCard(branch, subtitle) {
    const card = element('article', 'branch-card principal-card ' + branch.id);
    card.append(element('h3', 'location', branch.name), element('p', 'principal-caption', subtitle));
    return card;
  }

  function payeeView(branch) {
    const card = reportCard(branch, branch.paymentPeriod + ' · 은행 거래 기준');
    const table = element('table', 'payee-table');
    const header = table.createTHead().insertRow();
    for (const label of ['실제 수취인', '원금', '순이자']) {
      const th = element('th', '', label);
      th.scope = 'col';
      header.append(th);
    }
    const body = table.createTBody();
    const notes = element('details', 'payment-details');
    notes.append(element('summary', '', '거래일·적요 및 분류 근거'));
    let principal = 0, interest = 0;
    for (const party of branch.payees) {
      const row = body.insertRow();
      const name = element('th', '', party.name);
      name.scope = 'row';
      window.NewsBadge.appendToday(name, party.updatedAt);
      row.append(name);
      let p = 0, i = 0;
      for (const t of party.transactions) {
        if (t.kind === '원금') p += t.amount;
        if (t.kind === '이자') i += t.amount;
      }
      row.insertCell().textContent = won(p);
      row.insertCell().textContent = won(i);
      principal += p;
      interest += i;
      notes.append(element('h4', '', party.name));
      if (party.note) notes.append(element('p', '', party.note));
      if (party.transactions.length) {
        const list = element('ul', 'principal-payments');
        for (const t of party.transactions) {
          list.append(element('li', '', t.date + ' · ' + t.memo + ' · ' + t.kind + ' ' + won(t.amount)));
        }
        notes.append(list);
      }
    }
    const total = table.createTFoot().insertRow();
    total.append(element('th', '', '지점 합계'));
    total.insertCell().textContent = won(principal);
    total.insertCell().textContent = won(interest);
    table.setAttribute('aria-label', branch.name + ' 실제 수취인별 지급액');
    card.append(table, element('p', 'principal-note', branch.paymentNote), notes);
    return card;
  }

  function filingView(branch) {
    const card = reportCard(branch, branch.authority + ' · 신고서 기재 원금 합계');
    const amount = branch.filings.reduce((sum, record) => sum + record.amount, 0);
    card.append(element('strong', 'principal-total', won(amount)), element('p', 'principal-review', branch.filingStatus));
    for (const record of branch.filings) {
      const line = element('div', 'filing-line');
      const heading = element('strong', '', record.lender);
      window.NewsBadge.appendToday(heading, record.updatedAt);
      line.append(heading, element('span', 'principal-amount', won(record.amount)),
        element('p', 'principal-caption', record.date + ' · ' + record.kind + ' · ' + record.source));
      card.append(line);
    }
    return card;
  }

  function showReports(id, branches, render) {
    document.getElementById(id + '-branches').replaceChildren(...branches.map(render));
    document.getElementById(id + '-section').hidden = !branches.length;
  }

  async function load() {
    retry.hidden = true;
    status.hidden = false;
    status.textContent = '차입 원금을 대조한 자료를 불러오고 있습니다.';
    try {
      const response = await fetch('/api/borrowing-balances', {cache: 'no-store'});
      if (!response.ok) throw Error();
      const snapshot = await response.json();
      if (!snapshot.asOf || !snapshot.branches?.length) throw Error();
      const views = snapshot.branches.map(branchView);
      document.getElementById('balance-date').textContent = snapshot.asOf.replaceAll('-', '.') + ' 거래 기준';
      list.replaceChildren(...views);
      showReports('payee', snapshot.branches.filter(b => b.payees?.length), payeeView);
      showReports('filing', snapshot.branches.filter(b => b.filings?.length), filingView);
      const linked = document.getElementById(location.hash.slice(1));
      if (linked && list.contains(linked)) linked.scrollIntoView();
      status.hidden = true;
    } catch {
      status.textContent = '원금 대조 자료를 불러오지 못했습니다.';
      retry.hidden = false;
    }
  }
  retry.addEventListener('click', load);
  load();
})();
