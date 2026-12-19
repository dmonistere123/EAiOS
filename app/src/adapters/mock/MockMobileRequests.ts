import type { HermesAdapter } from '../interfaces';
import type { RequestView } from '../../domain/assistantRequest';
import type { ChatMessage } from '../../domain/types';

/** Isolated UI preview only. No network, providers, or persistent records. */
export function mockMobileRequests(base: HermesAdapter): Pick<HermesAdapter, 'listAssistantRequests' | 'cachedAssistantRequests' | 'createAssistantRequest' | 'cancelAssistantRequest' | 'getSessionTranscript'> {
  const rows: RequestView[] = [];
  return {
    cachedAssistantRequests: () => [...rows],
    listAssistantRequests: async () => [...rows],
    createAssistantRequest: async (text, attachments, conversation) => {
      const at = new Date().toISOString();
      const row: RequestView = { id: crypto.randomUUID(), text, response: 'Sample response: I can help you turn that into a clear next step. This preview has not contacted an AI provider or changed your real plan.', state: 'completed', revision: 1, createdAt: at, updatedAt: at, progress: 'Preview complete', profile: conversation?.profile ?? 'default', conversationId: conversation?.id ?? crypto.randomUUID(), attachmentNames: attachments?.map(a => a.name) };
      rows.push(row); return row;
    },
    cancelAssistantRequest: async id => {
      const row = rows.find(r => r.id === id);
      if (!row) throw Error('Preview request not found');
      return row;
    },
    getSessionTranscript: async (profile, id) => {
      const own = rows.filter(r => r.conversationId === id && (r.profile ?? 'default') === (profile ?? 'default'));
      if (!own.length) return base.getSessionTranscript(profile, id);
      return own.flatMap(r => [{ id: r.id + '-user', role: 'you', text: r.text, at: r.createdAt }, { id: r.id + '-reply', role: 'ally', text: r.response, at: r.updatedAt }] as ChatMessage[]);
    },
  };
}
