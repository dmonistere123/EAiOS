export type RequestState = 'accepted' | 'running' | 'reconnecting' | 'cancelling' | 'completed' | 'recovered' | 'cancelled' | 'interrupted';
export interface AssistantRequest {
  timeBlockId?: string; projectId?: string; projectSources?: {sourceId:string;name:string;chunkNo:number;content:string}[];
  id: string; text: string; state: RequestState; revision: number; createdAt: string; updatedAt: string;
  response: string; progress: string; conversationId?: string; storedSessionId?: string; runtimeSessionId?: string;
  responseLimited?: boolean; stale?: boolean; cacheLimited?: boolean; attachmentNames?: string[]; lastActivityAt?: string; profile?: string; cancelRequested?: boolean; error?: string; recovered?: boolean;
}
export interface RequestArtifact { id: string; name: string; taskId: string; url: string; }
export interface RequestView extends AssistantRequest { artifacts?: RequestArtifact[]; taskIds?: string[]; linkageLimited?: boolean; linkageUnavailable?: boolean; }

export interface AssistantConversation { source?: string; id: string; title: string; profile?: string; }
