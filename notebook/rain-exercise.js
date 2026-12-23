// Counts for 1,000 invented station-hours. An event is at least 10 mm in one hour.
(() => {
  'use strict';
  const box = document.querySelector('[data-rain-exercise]');
  if (!box) return;
  const policy = box.dataset.rainExercise === 'policy';
  const t = (zh, en) => document.documentElement.lang.startsWith('zh') ? zh : en;
  const pct = (n, d) => d ? Number((100 * n / d).toFixed(1)) + '%' : '—';
  const rules = [
    { key: 'regular', hits: 80, falseAlarms: 90, name: ['常规', 'Regular'] },
    { key: 'strict', hits: 60, falseAlarms: 30, name: ['严格', 'Strict'] },
    { key: 'none', hits: 0, falseAlarms: 0, name: ['从不提醒', 'Never alert'] }
  ];
  const rates = [1, 5, 10, 20, 50];
  const make = (parent, tag, cls) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    parent.append(node);
    return node;
  };
  const legend = make(box, 'strong', 'rain-label');
  const controls = make(box, 'div', 'rain-options');
  controls.setAttribute('role', 'group');
  const choices = policy ? rules.map(r => r.key) : rates;
  const parameter = policy ? 'rule' : 'rate';
  const initial = policy ? 'regular' : 10;
  let selected = initial;
  const buttons = choices.map(value => {
    const button = make(controls, 'button');
    button.type = 'button';
    button.dataset.choice = value;
    button.addEventListener('click', () => {
      if (selected === value) return;
      selected = value;
      record();
      paint();
    });
    return button;
  });

  const matrix = make(box, 'table', 'rain-matrix');
  const chart = make(box, 'div', 'rain-chart');
  const sliders = make(box, 'label', 'rain-cost');
  sliders.hidden = !policy;
  const prompt = make(sliders, 'span');
  const slider = make(sliders, 'input');
  Object.assign(slider, { type: 'range', min: '0', max: '8', step: '0.5', value: '5', autocomplete: 'off' });
  const comparison = make(box, 'dl', 'rain-comparison');
  comparison.hidden = !policy;
  const outcome = make(box, 'div', 'rain-outcome');
  outcome.setAttribute('role', 'status');
  outcome.setAttribute('aria-atomic', 'true');
  const share = make(box, 'div', 'rain-share');
  const copy = make(share, 'button');
  copy.type = 'button';
  const message = make(share, 'span');
  message.setAttribute('aria-live', 'polite');
  const manual = make(share, 'input');
  manual.readOnly = true;
  manual.hidden = true;
  manual.addEventListener('focus', () => manual.select());
  let copyAttempt = 0;
  let copied = false;

  function currentURL() {
    const url = new URL(location.href);
    url.searchParams.set(parameter, selected);
    if (policy) url.searchParams.set('cost', slider.value);
    return url;
  }

  function translateShare() {
    copy.textContent = t('复制练习链接', 'Copy exercise link');
    manual.setAttribute('aria-label', t('本次练习链接', 'Link to these settings'));
    message.textContent = !manual.hidden ? t('请手动复制下方链接。', 'Copy the link below manually.')
      : copied ? t('已复制，打开链接即可查看当前设置。', 'Copied. The link includes these settings.') : '';
  }

  function resetShare() {
    copyAttempt++;
    copied = false;
    manual.hidden = true;
    message.textContent = '';
  }

  copy.addEventListener('click', async () => {
    resetShare();
    const attempt = copyAttempt;
    const url = currentURL();
    url.hash = 'exercise';
    try {
      await navigator.clipboard.writeText(url.href);
      if (attempt !== copyAttempt) return;
      copied = true;
    } catch {
      if (attempt !== copyAttempt) return;
      manual.value = url.href;
      manual.hidden = false;
      manual.focus();
      manual.select();
    }
    translateShare();
  });

  // Store only complete changes. Group consecutive arrow keys into one undo step.
  let adjusting = false;
  function record(replace = false) {
    resetShare();
    const url = currentURL();
    if (location.href === url.href) return;
    try {
      history[replace ? 'replaceState' : 'pushState'](history.state, '', url);
    } catch { /* Sharing still works when the browser restricts history. */ }
  }

  function restore() {
    adjusting = false;
    resetShare();
    const params = new URLSearchParams(location.search);
    selected = choices.find(v => String(v) === params.get(parameter)) ?? initial;
    const cost = params.get('cost');
    slider.value = policy && /^(?:[0-7](?:\.5)?|8)$/.test(cost) ? cost : '5';
    paint();
  }

  slider.addEventListener('input', () => { resetShare(); paintCost(); });
  slider.addEventListener('change', () => { record(adjusting); adjusting = true; });
  slider.addEventListener('blur', () => { adjusting = false; });
  slider.addEventListener('pointerdown', () => { adjusting = false; });
  window.addEventListener('popstate', restore);
  window.addEventListener('pageshow', event => { if (event.persisted) restore(); });

  function paintCost() {
    const rule = rules.find(r => r.key === selected);
    const r = Number(slider.value);
    const f = rule.falseAlarms, m = 100 - rule.hits;
    prompt.textContent = t('一次漏报的代价（空报为 1）', 'Cost per miss (false alarm = 1)') + '  ·  ' + r;
    const costs = rules.map(x => x.falseAlarms + r * (100 - x.hits));
    const best = Math.min(...costs);
    comparison.setAttribute('aria-label', t('各规则的总代价', 'Total cost by rule'));
    comparison.replaceChildren();
    rules.forEach((item, i) => {
      const cell = make(comparison, 'div', costs[i] === best ? 'rain-best' : '');
      make(cell, 'dt').textContent = t(...item.name);
      make(cell, 'dd').textContent = costs[i] + (costs[i] === best ? t(' 最低', ' (best)') : '');
    });
    const winners = rules.filter((x, i) => costs[i] === best).map(x => t(...x.name)).join(t('、', ' + '));
    const noAlert = rule.hits + f ? '' : t('未发出提醒，FAR 无定义。', 'No alerts. FAR is undefined. ');
    outcome.textContent = noAlert + t('当前代价 ', 'Current cost ') + f + ' + ' + m + ' × ' + r + ' = ' + (f + m * r)
      + t('。三种规则里代价最低的是', '. Lowest cost among these rules · ') + winners + ' (' + best + ')';
  }
  function row(parent, values, heading = false) {
    const tr = make(parent, 'tr');
    values.forEach((value, i) => {
      const cell = make(tr, heading || !i ? 'th' : 'td');
      cell.textContent = value;
      if (heading || !i) cell.scope = heading ? 'col' : 'row';
    });
  }
  function bar(label, n, d, accent) {
    const item = make(chart, 'div', 'rain-bar ' + accent);
    make(item, 'span').textContent = label;
    make(item, 'strong').textContent = d ? n + ' / ' + d + ' = ' + pct(n, d) : '—';
    const track = make(item, 'div');
    make(track, 'i').style.width = d ? (100 * n / d) + '%' : '0';
  }
  function paint() {
    translateShare();
    const rule = rules.find(r => r.key === selected);
    const events = policy ? 100 : selected * 10;
    const h = policy ? rule.hits : events * 8 / 10;
    const m = events - h;
    const f = policy ? rule.falseAlarms : (1000 - events) / 10;
    const c = 1000 - events - f;
    const alerts = h + f;
    legend.textContent = policy ? t('提醒规则', 'Alert rule') : t('实况达标的时段占比', 'Observed event rate');
    controls.setAttribute('aria-label', legend.textContent);
    buttons.forEach((btn, i) => {
      btn.textContent = policy ? t(...rules[i].name) : rates[i] + '%';
      btn.setAttribute('aria-pressed', String(String(selected) === btn.dataset.choice));
    });
    matrix.replaceChildren();
    make(matrix, 'caption').textContent = t('1,000 个站点时段 · 自拟数据', '1,000 synthetic station-hours');
    row(make(matrix, 'thead'), [t('实况', 'Observed'), t('已提醒', 'Alert'), t('未提醒', 'No alert'), t('合计', 'Total')], true);
    const body = make(matrix, 'tbody');
    row(body, [t('达标', 'Event'), 'H · ' + h, 'M · ' + m, events]);
    row(body, [t('未达标', 'No event'), 'F · ' + f, 'C · ' + c, 1000 - events]);
    row(make(matrix, 'tfoot'), [t('合计', 'Total'), alerts, 1000 - alerts, 1000]);
    chart.replaceChildren();
    bar(t('命中率 POD', 'Hit rate · POD'), h, events, 'hit');
    if (policy) {
      bar(t('虚警率 FAR', 'False alarm ratio · FAR'), f, alerts, 'false');
      bar(t('假阳性率 FPR', 'False positive rate · FPR'), f, f + c, 'other');
      bar(t('准确率', 'Accuracy'), h + c, 1000, 'total');
      paintCost();
    } else {
      bar(t('提醒后达标比例', 'Event given an alert'), h, alerts, 'other');
      outcome.textContent = t('命中 ' + h + ' 次。查漏报看 ' + events + ' 次达标记录，查提醒是否可信看 ' + alerts + ' 条提醒。',
        h + ' hits. Check misses against ' + events + ' events and alert precision against ' + alerts + ' alerts.') + ' P(E|A) = ' + pct(h, alerts);
    }
  }
  document.addEventListener('portfolio-language-change', paint);
  restore();
  box.hidden = false;
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => {
      document.body.classList.toggle('rain-in-view', entry.isIntersecting);
    }).observe(box);
  }
})();
