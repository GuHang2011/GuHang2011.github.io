import test from 'node:test';
import assert from 'node:assert/strict';
import { AgentSession, scriptedModel } from './browser.mjs';

// The scripted search and the write each produce a tool_result. Always inspect
// the result of the proposed write, even when the search succeeded.
const receipt = (state, callId) => state.events.find(
  e => e.type === 'tool_result' && e.callId === callId
)?.result;

for (const [name, allow, elapsed, error] of [
  ['approve', true, 99, null],
  ['deny', false, 10, 'USER_DENIED'],
  ['expire at deadline', true, 100, 'APPROVAL_EXPIRED'],
]) {
  test('browser adapter: ' + name + ' ends the script with a separate write receipt', async () => {
    let now = 1000;
    const session = new AgentSession({ model: scriptedModel, approvalTtlMs: 100, now: () => now });
    const preview = await session.run();
    assert.equal(preview.status, 'awaiting_approval');
    assert.equal(preview.pending.name, 'save_draft');
    assert.equal(preview.pending.expiresAt, 1100);
    assert.equal(preview.drafts.length, 0);
    const { id, callId } = preview.pending;
    assert.equal(receipt(preview, callId), undefined);
    now += elapsed;
    const decided = session.decide(id, allow);
    assert.equal(decided.status, 'ready');
    assert.equal(decided.pending, null);
    assert.throws(() => session.decide(id, true), /NO_MATCHING_APPROVAL/);

    const done = await session.run();
    assert.equal(done.status, 'done');
    const result = receipt(done, callId);
    assert.deepEqual(receipt(decided, callId), result);
    if (error) {
      assert.deepEqual(result, { ok: false, error });
      assert.equal(done.drafts.length, 0);
    } else {
      assert.deepEqual(result, { ok: true, data: { id: 'draft-1', duplicate: false, storage: 'memory-only' } });
      assert.deepEqual(done.drafts, [{ id: result.data.id, ...preview.pending.args }]);
    }
  });
}

test('browser adapter: a cancelled approval cannot confirm a restarted session', async () => {
  const first = new AgentSession({ model: scriptedModel });
  const old = await first.run();
  const cancelled = first.cancel();
  assert.equal(cancelled.status, 'cancelled');
  assert.equal(cancelled.pending, null);
  assert.equal(receipt(cancelled, old.pending.callId), undefined);
  const second = new AgentSession({ model: scriptedModel });
  const next = await second.run();
  assert.equal(old.pending.callId, next.pending.callId);
  assert.notEqual(old.pending.id, next.pending.id);
  for (const session of [first, second]) {
    assert.throws(() => session.decide(old.pending.id, true), /NO_MATCHING_APPROVAL/);
    assert.equal(session.snapshot().drafts.length, 0);
  }
  assert.equal(second.snapshot().pending.id, next.pending.id);
});

test('browser adapter: duplicate payload keeps its receipt ID after a different write', async () => {
  const save = title => ({ kind: 'tool', name: 'save_draft', args: { title, noteIds: ['tools'] } });
  const steps = [
    { kind: 'tool', name: 'search_notes', args: { query: 'Agent' } },
    save('First'), save('Second'), save('First'), { kind: 'answer', text: 'Done' },
  ];
  const session = new AgentSession({ model: async () => steps.shift() });
  for (const [id, duplicate] of [['draft-1', false], ['draft-2', false], ['draft-1', true]]) {
    const { pending } = await session.run();
    const decided = session.decide(pending.id, true);
    assert.deepEqual(receipt(decided, pending.callId).data, { id, duplicate, storage: 'memory-only' });
  }
  const done = await session.run();
  assert.deepEqual(done.drafts.map(d => d.title), ['First', 'Second']);
});
