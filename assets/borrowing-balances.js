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
    return card;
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
