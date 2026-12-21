import { createHash, randomUUID } from 'node:crypto';
import { SessionCore } from './session.mjs';
export { tools, scriptedModel } from './session.mjs';

const host = {
  approvalId: randomUUID,
  draftKey: payload => createHash('sha256').update(payload).digest('hex').slice(0, 16),
  draftId: key => key,
};

export class AgentSession extends SessionCore {
  constructor(options = {}) { super(options, host); }
}
