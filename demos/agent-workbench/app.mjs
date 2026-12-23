import { AgentSession, scriptedModel } from '../../notebook/examples/agent-learning/browser.mjs';

const $ = id => document.getElementById(id);
const text = (id, value) => { $(id).textContent = value; };
const t = (zh, en) => document.documentElement.lang.startsWith('zh') ? zh : en;
const formatRun = number => 'RUN ' + String(number).padStart(2, '0');
const history = [];
let active;
let runNumber = 0;

const english = {
  async: ['Late responses in an async interface', 'Show waiting, output, cancellation and failure as distinct states.'],
  tools: ['Tool arguments and permissions', 'Validate arguments. A tool result cannot grant write permission.'],
  eval: ['Test the failures too', 'Record the outcome, tool calls and reason for failure.'],
};

function child(parent, tag, label) {
  const item = document.createElement(tag);
  if (label !== undefined) item.textContent = label;
  parent.append(item);
  return item;
}

function renderSources(notes) {
  $('sources').replaceChildren();
  for (const note of notes) {
    const row = child($('sources'), 'li');
    const [title, detail] = english[note.id] || [note.title, note.text];
    child(row, 'strong', t(note.title, title));
    child(row, 'code', note.id);
    child(row, 'p', t(note.text, detail));
  }
}

// The search and the write have independent receipts. Both call IDs can recur
// in the next session, so look only inside the snapshot for the current run.
function inspect({ state, request }) {
  const { events, messages, drafts, status } = state;
  const receipt = id => events.find(e => e.type === 'tool_result' && e.callId === id);
  const search = messages.find(m => m.tool?.name === 'search_notes');
  const notes = receipt(search?.callId)?.result.data ?? [];
  const event = receipt(request?.callId);
  const result = event?.result;
  const saved = result?.ok === true && drafts.some(d => d.id === result.data?.id);
  let kind = 'running';
  if (saved) kind = 'saved';
  else if (result?.error === 'USER_DENIED') kind = 'denied';
  else if (result?.error === 'APPROVAL_EXPIRED') kind = 'expired';
  else if (status === 'cancelled') kind = 'cancelled';
  else if (status === 'awaiting_approval') kind = 'pending';
  else if (['failed', 'limit', 'done'].includes(status)) kind = 'unverified';
  return { kind, notes, search, event };
}

function labels() {
  return {
    pending: [t('等待确认', 'Awaiting approval'), t('允许保存后，草稿将写入本次会话。', 'Approval saves this draft in the current session.')],
    saved: [t('已保存到本次会话', 'Saved in this session'), t('回执编号与草稿一致', 'Receipt ID matches the draft')],
    denied: [t('已拒绝，未保存草稿', 'Declined · no draft saved'), t('保留检索结果', 'Notes remain visible')],
    expired: [t('确认已过期，未保存草稿', 'Expired · no draft saved'), t('模拟时间已到截止点', 'Simulated time reached the deadline')],
    cancelled: [t('已取消运行', 'Run cancelled'), t('请求已撤销，没有保存回执。', 'Request withdrawn. No save receipt.')],
    running: [t('正在运行', 'Running'), t('正在检索本地笔记…', 'Searching local notes…')],
    unverified: [t('无法确认保存结果', 'Save unverified'), t('请使用新版浏览器和 HTTPS 或 localhost 重试。', 'Retry in a current browser over HTTPS or localhost.')],
  };
}

function recordRun(run, restarted = false) {
  const { event } = inspect(run);
  history.unshift({
    number: run.number,
    outcome: event?.result.error ?? event?.result.data?.id,
    count: run.state.drafts.length,
    status: run.state.status,
    restarted,
  });
  history.splice(3);
}

function renderHistory() {
  $('entries').replaceChildren();
  $('history').hidden = !history.length;
  for (const { number, outcome, count, status, restarted } of history) {
    const row = child($('entries'), 'li');
    child(row, 'code', formatRun(number));
    child(row, 'strong', restarted ? t('重跑时取消', 'Cancelled on restart') : outcome ?? t('无回执', 'No receipt'));
    child(row, 'code', status);
    child(row, 'span', t('草稿数 ', 'Drafts ') + count);
  }
}

function render() {
  const { state, request, number } = active;
  const { kind, notes, search, event } = inspect(active);
  const pending = kind === 'pending';
  const [heading, explanation] = labels()[kind];
  const code = event?.result.error ?? event?.result.data?.id;
  const description = code ? code + ' · ' + explanation : explanation;
  document.body.dataset.outcome = kind;
  text('run', formatRun(number));
  text('status', state.status);
  text('terminal', pending || kind === 'running' ? '' : state.status + ' · ');
  text('message', heading);
  text('result', description);
  text('count', state.drafts.length);
  renderSources(notes);
  $('actions').hidden = !pending;
  $('payload').hidden = !event;
  text('receipt-json', event ? JSON.stringify(event, null, 2) : '');

  $('read').dataset.step = notes.length ? 'ok' : 'next';
  text('read-code', search ? search.callId + ' / search_notes' : 'search_notes');
  text('read-text', t('找到 ' + notes.length + ' 条来源', notes.length + ' sources found'));
  $('write').dataset.step = pending ? 'now' : kind === 'saved' ? 'ok' : 'next';
  text('write-code', request ? request.callId + ' / save_draft' : 'save_draft');
  text('write-text', pending ? t('等待你的决定', 'Waiting for your decision') : heading);
  $('check').dataset.step = !event ? 'next' : kind === 'saved' ? 'ok' : 'declined';
  text('check-text', event ? 'ok = ' + event.result.ok + ' · ' + code :
    pending ? t('决定后查看保存结果', 'Review the result after deciding') : t('没有保存回执', 'No save receipt'));
  renderHistory();
}

async function restart(moveFocus) {
  if (active) {
    const pending = active.state.status === 'awaiting_approval';
    active.state = active.session.cancel();
    if (pending) recordRun(active, true);
  }
  // Only the expiry exercise advances this teaching clock, so readers can
  // review the source notes at their own pace without a wall-clock deadline.
  const clock = { now: 0 };
  const session = new AgentSession({ model: scriptedModel, now: () => clock.now });
  const run = { session, clock, number: ++runNumber, state: session.snapshot() };
  active = run;
  $('payload').open = false;
  render();
  const state = await session.run();
  if (run !== active) return;
  run.request = state.pending;
  run.state = state;
  render();
  if (moveFocus && state.pending) {
    $('message').focus({ preventScroll: true });
    $('outcome').scrollIntoView({ block: 'nearest' });
  }
}

async function decide(action) {
  const run = active;
  if (!run.state.pending) return;
  const { session, request } = run;
  if (action === 'cancel') {
    run.state = session.cancel();
  } else {
    if (action === 'expire') run.clock.now = request.expiresAt;
    run.state = session.decide(request.id, action !== 'deny');
    const state = await session.run();
    if (run !== active) return;
    run.state = state;
  }
  recordRun(run);
  render();
  $('message').focus({ preventScroll: true });
  $('outcome').scrollIntoView({ block: 'nearest' });
}

$('restart').addEventListener('click', () => restart(true));
$('restart').disabled = false;
for (const id of ['allow', 'deny', 'expire', 'cancel']) {
  $(id).addEventListener('click', () => decide(id));
}
document.addEventListener('portfolio-language-change', render);
restart(false);
