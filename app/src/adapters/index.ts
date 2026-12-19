export {podcastPromo} from './podcastPromo';
export {dcr} from './dcr';
import {liveTravel} from './live/LiveTravelAdapter';
/**
 * Adapter entry — the ONLY adapter import pages/state are allowed to use.
 * Live mode when VITE_HERMES_LIVE=1 (with per-method mock fallback inside
 * LiveHermesAdapter), pure mock otherwise.
 */
import type { HermesAdapter } from './interfaces';
import { hermes as mock } from './mock/MockHermesAdapter';
import { mockMobileRequests } from './mock/MockMobileRequests';
import { live, mapArtifactRow } from './live/LiveHermesAdapter';
import { composio as mockComposio } from './mock/MockComposioAdapter';
import { liveComposio } from './live/LiveComposioAdapter';
import { liveKnowledge } from './live/LiveKnowledgeAdapter';
import { knowledge as mockKnowledge } from './mock/MockKnowledgeAdapter';
import { livePodcasts } from './live/LivePodcastAdapter';
import { podcasts as mockPodcasts } from './mock/MockPodcastAdapter';
import { podcastPromoPreview } from './mock/MockPodcastPromoAdapter';

const useLive = import.meta.env.VITE_HERMES_LIVE === '1';

const travelOnly = import.meta.env.VITE_TRAVEL_LIVE === '1';
export const travelMode = useLive || travelOnly ? 'live' : 'mock';
const travelMethods = new Set(['chooseTravelOption','travelPlaces','travelRecommendations','updateTravelTrip','listTrips','getTrip','searchTravel','travelAgent','createTrip','proposeBooking','decideTravelApproval','addTravelPlan','travelAction']);
export const hermes: HermesAdapter = travelOnly ? new Proxy(mock, {get(target, property, receiver) {
  if(import.meta.env.VITE_TRAVEL_HANDOFF==='1' && property==='listArtifacts')return async()=>{const r=await fetch('/api/artifacts');if(!r.ok)throw new Error('Staging artifacts unavailable.');return (await r.json()).artifacts.map(mapArtifactRow);};
  if(import.meta.env.VITE_TRAVEL_HANDOFF==='1' && property==='getArtifactPreview')return async(id:string)=>{const r=await fetch('/api/artifacts/'+encodeURIComponent(id)+'/raw');return r.ok?r.text():null;};
  if (travelMethods.has(String(property))) {const value = Reflect.get(liveTravel, property); return typeof value === 'function' ? value.bind(liveTravel) : value;}
  const value = Reflect.get(target, property, receiver); return typeof value === 'function' ? value.bind(target) : value;
}}) : useLive ? live : mock;
export const adapterMode: 'live' | 'mock' = useLive ? 'live' : 'mock';
// Mobile uses the identical durable request client in production; preview stays synthetic.
export const mobileAssistant = useLive ? live : mockMobileRequests(mock);
// LiveComposioAdapter self-detects a missing/invalid key and falls back to mock.
export const composio = liveComposio;
// Live mode: sidecar-backed, self-detects a down sidecar → mock fallback.
export const knowledge = useLive ? liveKnowledge : mockKnowledge;
// Live mode: podcast sidecar (OpenRouter LLM + Edge TTS) on /podcasts-api.
export const podcasts = useLive ? livePodcasts : (import.meta.env.VITE_PODCAST_PROMO_PREVIEW === '1' || import.meta.env.VITE_PODCAST_PROMO_LIVE === '1') ? podcastPromoPreview : mockPodcasts;
export { live, mockComposio };
export { apiKeys } from './apiKeys';
export { social } from './social';
export { liveHumanDirectory as humanDirectory, humanDelegation } from './humanDirectory';
export { mailRouting } from './mailRouting';

import { today as liveToday } from './today';
const mockReviews = new Set<string>();
export const today: typeof liveToday = useLive ? liveToday : {
  activity: async (_signal?:AbortSignal) => ({runs:[],links:{},reviewed:[...mockReviews],report:null,warnings:[]}),
  meetings: async (_start:string,_end:string,_signal?:AbortSignal) => ({calendars:[],fetchedAt:new Date().toISOString()}),
  review: async (key:string) => {mockReviews.add(key);return [...mockReviews];},
};

export { travelHandoff, assistantTask } from './travelHandoff';
export { erm } from './erm';

import {liveRecordings} from './recordings';
import {mockRecordings} from './mock/MockRecordings';
export const recordings=useLive?liveRecordings:mockRecordings;
export {recordingDrafts} from './recordingDrafts';
export {syncRecordingDraft} from './recordings';
