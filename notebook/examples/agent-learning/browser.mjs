import { SessionCore } from './session.mjs';
export { tools, scriptedModel } from './session.mjs';

// Use HTTPS or localhost for crypto.randomUUID(). Draft labels are local to
// the current session. Only a pending approval has a one-use confirmation ID.
const host = {
  approvalId: () => globalThis.crypto.randomUUID(),
  draftKey: payload => payload,
  draftId: (_key, number) => 'draft-' + number,
};

export class AgentSession extends SessionCore {
  constructor(options = {}) { super(options, host); }
}
