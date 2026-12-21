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
  let selected = policy ? 'regular' : 10;
  const buttons = (policy ? rules.map(r => r.key) : rates).map(value => {
    const button = make(controls, 'button');
    button.type = 'button';
    button.dataset.choice = value;
    button.addEventListener('click', () => { selected = value; paint(); });
    return button;
  });

  const matrix = make(box, 'table', 'rain-matrix');
  const chart = make(box, 'div', 'rain-chart');
  const sliders = make(box, 'label', 'rain-cost');
  sliders.hidden = !policy;
  const prompt = make(sliders, 'span');
  const slider = make(sliders, 'input');
  Object.assign(slider, { type: 'range', min: '0', max: '8', step: '0.5', value: '5' });
  slider.addEventListener('input', paint);
  const outcome = make(box, 'div', 'rain-outcome');
  outcome.setAttribute('role', 'status');
  outcome.setAttribute('aria-atomic', 'true');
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
      const r = Number(slider.value);
      prompt.textContent = t('一次漏报的代价（空报为 1）', 'Cost per miss (false alarm = 1)') + '  ·  ' + r;
      const costs = rules.map(x => x.falseAlarms + r * (100 - x.hits));
      const best = Math.min(...costs);
      const winners = rules.filter((x, i) => costs[i] === best).map(x => t(...x.name)).join(t('、', ' + '));
      const noAlert = alerts ? '' : t('未发出提醒，FAR 无定义。', 'No alerts. FAR is undefined. ');
      outcome.textContent = noAlert + t('当前代价 ', 'Current cost ') + f + ' + ' + m + ' × ' + r + ' = ' + (f + m * r)
        + t('。三种规则里代价最低的是', '. Lowest cost among these rules · ') + winners + ' (' + best + ')';
    } else {
      bar(t('提醒后达标比例', 'Event given an alert'), h, alerts, 'other');
      outcome.textContent = t('命中 ' + h + ' 次。查漏报看 ' + events + ' 次达标记录，查提醒是否可信看 ' + alerts + ' 条提醒。',
        h + ' hits. Check misses against ' + events + ' events and alert precision against ' + alerts + ' alerts.') + ' P(E|A) = ' + pct(h, alerts);
    }
  }
  document.addEventListener('portfolio-language-change', paint);
  paint();
  box.hidden = false;
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => {
      document.body.classList.toggle('rain-in-view', entry.isIntersecting);
    }).observe(box);
  }
})();
