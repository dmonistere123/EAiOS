import {handlePlannerApi} from './plannerProduction.ts';
import {ProjectStore} from './projectStore.ts';
import {extractProjectDocument} from './projectExtraction.ts';
import {PlannerStore} from './plannerStore.ts';
import {DatabaseSync} from 'node:sqlite';
import { handleErmApi } from './ermApi.ts';
import {handleDcrProduction} from './dcrProduction.ts';
import { assistantName, boxIdentity } from './identity.ts';
import { converseTravel } from './travelConversation.ts';
import { completionApprovals, decideCompletion, updateChecklist, requestHumanCompletion, issueAssistantAccess, revokeAssistantAccess } from './humanCompletion.ts';
import { prepareTravelHandoff } from './travelHandoff.ts';
import { todayActivity, reviewActivity } from './todayActivity.ts';
import { todayMeetings } from './todayMeetings.ts';
import { moduleConfig } from './modules.ts';
import {outlookHistory,associateOutlookSource,prepareOutlookEnvelope} from './mailSources.ts';
import {saveOutlookDraft,decideOutlookDraft} from './mailDrafts.ts';
import { sendArtifactBytes } from './artifactMedia.ts';
import { deleteSocialPost, socialApprovals, submitSocialApproval, decideSocialApproval } from './socialPublishing.ts';
import { socialConnectionChoices, connectSocialAccount, bindSocialAccount } from './socialPublishingProvider.ts';
import { requestArtifactShare, decideArtifactShare, publicShares, shareSnapshot, retryArtifactShare } from './artifactSharing.ts';
import { searchConversationSessions } from './conversationIndex.ts';
import { insightsSnapshot, generateInsights, insightDays, InsightsError } from './executiveInsights.ts';
import { deleteArtifact } from './artifactDelete.ts';
import { bindReplyApproval, decideReplyApproval, listReplySources } from './mailReplies.ts';
import { changeHumanSender, taskAttachments, submitHumanApproval, humanApprovals, decideHumanApproval, updateHumanStatus } from './humanApproval.ts';
import { prepareHumanDraft } from './humanDelegation.ts';
import { requireReviewedSender } from '../src/domain/mailRouting.ts';
import { mailboxChoices, mailSettings, saveMailSettings, verifyMailbox } from './mailRouting.ts';
import { HumanDelegationError, listHumanContacts, createHumanContact, updateHumanContact, listHumanDelegations, getHumanDelegation } from './humanDelegation.ts';
import { socialBoard, socialStore, SocialError } from './socialStore.ts';
import { socialCapabilities, manualSocial, generateSocial, editSocial, generateSocialImage } from './social.ts';
import { keyContext, keySettings, saveKey, KeySettingsError } from './apiKeys.ts';
import type { ApiKeyScope } from '../src/domain/apiKeys.ts';
import { readCronPrompts } from './cronPrompts.ts';
import { reconcileReleaseArtifact, releaseArtifact, listReleaseArtifacts } from './releaseArtifacts.ts';
import { readConversation, listTelegramConversations } from './assistantConversations.ts';
import { conciergeInfo, conciergeReply, ConciergeError } from './concierge.ts';
import { assistantRequests, terminal } from './assistantRequests.ts';
import { requestArtifacts } from './assistantArtifacts.ts';
import { ApprovalGateError, decideApprovalTask, editApprovalTask, resumeApprovedTask, setApprovalExecutorTask } from './approvalGate.ts';
import {travelPlaces,travelRecommendations} from './travelGuide.ts';
import { travelAction } from './travelBooking.ts';
/// <reference types="node" />
/**
 * httpApi (Phase 8.1, F10) — one router for every EAiOS /api endpoint,
 * shared by the production server (server/prod.ts). Handlers are plain
 * node:http functions so they run with zero framework deps. Caches (30s)
 * mirror the dev middleware; write endpoints bust them on mutation.
 *
 * Endpoints (semantics identical to vite.config.ts's dev middleware):
 *   GET  /api/skills-index        frontmatter walk of <hermesHome>/skills
 *   GET  /api/playbooks-index     playbooks index; PUT = confined write (W7)
 *   POST /api/skill-create        confined SKILL.md create, 409 on exists (W7)
 *   GET  /api/profile-env         key EXISTENCE only (never values)
 *   POST /api/profile-env         write one allowlisted key, chmod 600
 *   GET  /api/usage               state.db session_model_usage aggregates
 *   GET  /api/usage/daily?days=N  rate-card $ per local day, all profiles (F29)
 *   GET  /api/eaios-settings      EAiOS settings (settings.local.json)
 *   PUT  /api/eaios-settings      allowlisted patch, atomic
 *   GET  /api/artifacts           kanban task_attachments index
 *   GET  /api/artifacts/<id>/raw  confined file stream (+?download=1)
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { readFileSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import {
  latestTaskActivity,
  listArtifacts,
  summarizeKanbanTasks,
  listKanbanRuns,
  listKanbanTasks,
  loadRateCard,
  queryDailySpend,
  queryUsage,
  rawArtifact,
  readBuildVersion,
  readSettings,
  readUpdateLog,
  rootExists,
  scanPlaybooks,
  scanSkills,
  writeSettings,
} from './apiCore.ts';
import { TravelApiError, updateTravelTrip, addTravelPlan, createTrip, decideTravelApproval, getTrip, listTrips, proposeBooking, searchTravel, travelAgent } from './travel.ts';
import { deletePlaybook, deleteSkill, updatePlaybookEnabled, updateSkillStatus, writePlaybook, writeSkill } from './authoring.ts';
import type { PlaybookInput, SkillInput } from './authoring.ts';
import type { CreateTripInput, TravelSearchParams } from '../src/adapters/interfaces.ts';
import type { BuildVersion } from './apiCore.ts';
import type { ApprovalDecision } from '../src/domain/types.ts';
import { hasProfileEnvKey, setProfileEnvKey } from './profileEnv.ts';
import { dismissWorkItem, listDismissed, recordedDismissalIds, undismissWorkItem } from './dismissed.ts';
import { optionsFor, requireSameOriginJson, checkUpdates, getUpdateStatus, launchReleaseInstall } from './updates.ts';
import { allyChat, allyChatStream } from './allyGateway.ts';
import { detectMedia, startBackupJob, listJobs, humanSize } from './backupCore.ts';
import type { BackupJob } from './backupCore.ts';

export interface ApiContext {
  /** Hermes home (default ~/.hermes) — skills/, profiles/, state.db, kanban.db. */
  hermesHome: string;
  /** EAiOS root (the dir ABOVE app/) — playbooks/, settings.local.json. */
  eaiosRoot: string;
  dataRoot?: string;
  /** Production captures its manifest at startup; null means unavailable. */
  buildVersion?: BuildVersion | null;
  /** Hermes gateway HTTP base for server-to-server calls (default http://127.0.0.1:9119). */
  hermesGatewayUrl?: string;
  /** Hermes gateway auth token; loaded from EAIOS_HERMES_TOKEN_FILE by default. */
  hermesGatewayToken?: string;
}

interface CacheEntry {
  at: number;
  body: string;
}
const CACHE_TTL = 30_000;
let skillsCache: CacheEntry | undefined;
let playbooksCache: CacheEntry | undefined;
let usageCache: { key: string } & CacheEntry | undefined;
let usageDailyCache: { key: string } & CacheEntry | undefined;
let artifactsCache: CacheEntry | undefined;
let kanbanCache: (CacheEntry & { summary: string }) | undefined;
let kanbanRunsCache: CacheEntry | undefined;

function readJsonBody(req: IncomingMessage, maxBytes = Infinity): Promise<Record<string, unknown>> {
  return new Promise((resolvePromise, reject) => {
    let body = ''; let bytes = 0; let tooLarge = false;
    req.on('data', (chunk: Buffer) => {
      bytes += chunk.length;
      if (bytes > maxBytes) { tooLarge = true; reject(new Error('Request body too large')); return; }
      body += chunk;
    });
    req.on('end', () => {
      if (tooLarge) return;
      try {
        resolvePromise(JSON.parse(body || '{}'));
      } catch (e) {
        reject(e);
      }
    });
    req.on('error', reject);
    req.on('aborted', () => reject(new Error('Request aborted')));
  });
}

function json(res: ServerResponse, status: number, body: string) {
  res.statusCode = status;
  res.setHeader('content-type', 'application/json');
  res.end(body);
}

function errMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/** Issue a server-to-server request to the Hermes gateway. Falls back to
 * 127.0.0.1:9119 when no override is provided so tests and the prod server
 * both resolve the same default. */
async function hermesGatewayFetch(ctx: ApiContext, path: string, init?: RequestInit & { timeoutMs?: number }): Promise<Response> {
  const base = (ctx.hermesGatewayUrl ?? 'http://127.0.0.1:9119').replace(/\/$/, '');
  const token = ctx.hermesGatewayToken ?? '';
  const headers: Record<string, string> = {};
  if (token) headers['authorization'] = `Bearer ${token}`;
  const upstreamHeaders = init?.headers as Record<string, string> | undefined;
  if (upstreamHeaders) {
    for (const [k, v] of Object.entries(upstreamHeaders)) headers[k] = v;
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), init?.timeoutMs ?? 10_000);
  try {
    return await fetch(`${base}${path}`, { ...init, headers, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
}

/** Route one request. Returns true when the path was handled (response
 * ended); false when the caller should continue (static/proxy/404). */
export async function handleApiRequest(req: IncomingMessage, res: ServerResponse, ctx: ApiContext): Promise<boolean> {
  return keyContext.run({ ...ctx, requestKeys: new Map() }, () => routeApiRequest(req, res, ctx));
}
async function routeApiRequest(req: IncomingMessage, res: ServerResponse, ctx: ApiContext): Promise<boolean> {
  if (await handleDcrProduction(req,res,ctx)) return true;
  if (await handleErmApi(req,res,ctx)) return true;
  if (await handlePlannerApi(req,res,ctx)) return true;
  const url = new URL(req.url ?? '', 'http://localhost');
  const path = url.pathname;
  const skillsRoot = join(ctx.hermesHome, 'skills');
  const profilesRoot = join(ctx.hermesHome, 'profiles');
  const dataRoot = ctx.dataRoot ?? ctx.eaiosRoot;
  const playbooksRoot = join(dataRoot, 'playbooks');
  const settingsFile = join(dataRoot, 'settings.local.json');

  try {
    if (path === '/api/projects' || path.startsWith('/api/projects/')) {
      res.setHeader('cache-control','no-store');
      if(process.env.EAIOS_PROJECTS_ENABLED!=='1'){json(res,404,JSON.stringify({error:'Projects is not enabled.'}));return true;}
      const store=new ProjectStore(dataRoot);
      try {
        const match=path.match(/^\/api\/projects\/([a-f0-9-]{36})(?:\/(archive|restore|sources|search))?$/i);
        const fileMatch=path.match(/^\/api\/projects\/([a-f0-9-]{36})\/sources\/([a-f0-9-]{36})\/file$/i);
        if(req.method==='GET'&&fileMatch){const file=store.file(fileMatch[1],fileMatch[2]);if(!file)json(res,404,JSON.stringify({error:'File unavailable.'}));else{res.setHeader('content-type','application/octet-stream');res.setHeader('x-content-type-options','nosniff');res.setHeader('content-disposition',`attachment; filename*=UTF-8''${encodeURIComponent(file.name)}`);res.end(Buffer.from(file.data));}}
        else if(req.method==='GET'&&path==='/api/projects')json(res,200,JSON.stringify(store.list(url.searchParams.get('archived')==='1')));
        else if(req.method==='GET'&&match&&!match[2]){const value=store.get(match[1]);json(res,value?200:404,JSON.stringify(value??{error:'Project not found.'}));}
        else if(req.method==='GET'&&match?.[2]==='sources')json(res,200,JSON.stringify(store.sources(match[1])));
        else if(req.method==='GET'&&match?.[2]==='search')json(res,200,JSON.stringify(store.search(match[1],url.searchParams.get('q')??'')));
        else if(req.method==='POST'){
          try{requireSameOriginJson(req);}catch{json(res,403,JSON.stringify({error:'A same-origin JSON request is required.'}));return true;}const body=await readJsonBody(req,5_500_000);
          if(path==='/api/projects'){
            if(body.taskId!==undefined){
              if(typeof body.taskId!=='string')throw new Error('Invalid task');
              const planner=new PlannerStore(dataRoot);
              const history=planner.history('local-executive',body.taskId);const task=history[0]?.task;if(!task||task.archived||!['one','three','five'].includes(task.lane))throw new Error('Task is unavailable');
            }
            json(res,200,JSON.stringify(store.create({title:String(body.title??''),purpose:String(body.purpose??''),...(typeof body.taskId==='string'?{taskId:body.taskId}:{})})));
          }else if(match?.[2]==='sources'){
            const project=store.get(match[1]);if(!project||project.archivedAt)throw new Error('Project unavailable');
            if(typeof body.name!=='string'||!body.name.trim()||body.name.length>256||/[\\/\x00-\x1f]/.test(body.name)||typeof body.content!=='string'||!body.content||!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(body.content))throw new Error('Invalid file');
            const bytes=Buffer.from(body.content,'base64');if(bytes.length>4_000_000||!bytes.length)throw new Error('Invalid file');
            const text=await extractProjectDocument(body.name,bytes);
            json(res,200,JSON.stringify({id:store.addExtractedText(match[1],body.name,text,bytes)}));
          }else if(match&&!match[2])json(res,200,JSON.stringify({ok:store.update(match[1],String(body.title??''),String(body.purpose??''))}));
          else if(match&&(match[2]==='archive'||match[2]==='restore'))json(res,200,JSON.stringify({ok:store.setArchived(match[1],match[2]==='archive')}));
          else json(res,404,JSON.stringify({error:'Unknown project action.'}));
        }else json(res,405,JSON.stringify({error:'Method not supported.'}));
      }catch(e){const message=e instanceof Error&&e.message==='Could not extract searchable text from this file.'?e.message:'Project request could not be completed.';json(res,400,JSON.stringify({error:message}));}finally{store.close();}
      return true;
    }
    if (path === '/api/identity') {
      res.setHeader('cache-control', 'no-store');
      json(res, req.method === 'GET' ? 200 : 405, JSON.stringify(req.method === 'GET' ? boxIdentity(ctx) : { error: 'Method not supported.' }));
      return true;
    }
    if (path.startsWith('/api/today/')) {
      res.setHeader('cache-control','no-store');
      try {
        if (path==='/api/today/activity' && req.method==='GET') json(res,200,JSON.stringify(todayActivity(ctx)));
        else if (path==='/api/today/meetings' && req.method==='GET') json(res,200,JSON.stringify(await todayMeetings(ctx,url.searchParams.get('start')??'',url.searchParams.get('end')??'')));
        else if (path==='/api/today/review' && req.method==='POST') {
          try {requireSameOriginJson(req);} catch {json(res,403,JSON.stringify({error:'A same-origin JSON request is required.'}));return true;}
          const body=await readJsonBody(req,2048);
          json(res,200,JSON.stringify({reviewed:reviewActivity(ctx.hermesHome,body.key)}));
        } else json(res,405,JSON.stringify({error:'Method not supported.'}));
      } catch {json(res,503,JSON.stringify({error:'This Today source is unavailable. Refresh to try again.'}));}
      return true;
    }
    if(path==='/api/modules' && req.method==='GET'){json(res,200,JSON.stringify(moduleConfig(dataRoot)));return true;}
    if (path === '/api/executive-insights' || path === '/api/executive-insights/generate') {
      res.setHeader('cache-control','no-store');
      try {
        if (path === '/api/executive-insights' && req.method === 'GET') json(res,200,JSON.stringify(insightsSnapshot(ctx,insightDays(url.searchParams.get('days') ?? 30))));
        else if (path.endsWith('/generate') && req.method === 'POST') {
          try { requireSameOriginJson(req); } catch { throw new InsightsError(403,'A same-origin JSON request is required.'); }
          const body=await readJsonBody(req,2048);
          json(res,200,JSON.stringify(await generateInsights(ctx,insightDays(body.days))));
        } else json(res,405,JSON.stringify({error:'Method not allowed.'}));
      } catch(e) { json(res,e instanceof InsightsError?e.status:503,JSON.stringify({error:e instanceof InsightsError?e.message:'Executive Insights is temporarily unavailable.'})); }
      return true;
    }

    if (path === '/api/mail-routing' || path === '/api/mail-routing/choices' || path === '/api/mail-routing/messages' || path === '/api/mail-routing/history' || path === '/api/mail-routing/prepare-envelope') {
      res.setHeader('cache-control','no-store');
      try {
        if(req.method==='POST'&&path.endsWith('/prepare-envelope')){try{requireSameOriginJson(req);}catch{throw new HumanDelegationError(403,'A same-origin JSON request is required.');}json(res,200,JSON.stringify(await prepareOutlookEnvelope(ctx,await readJsonBody(req,120000))));}
        else if(req.method==='GET') json(res,200,JSON.stringify(path.endsWith('/history')?await outlookHistory(ctx,url.searchParams.get('connectionId')??'',url.searchParams.get('messageId')??''):path.endsWith('/choices')?await mailboxChoices(ctx,url.searchParams.get('purpose')==='outlook-send'):path.endsWith('/messages')?await listReplySources(ctx,url.searchParams.get('connectionId')??'',url.searchParams.get('subject')??''):mailSettings(ctx.hermesHome)));
        else if(req.method==='PUT' && path==='/api/mail-routing') {
          try {requireSameOriginJson(req);}catch{throw new HumanDelegationError(403,'A same-origin JSON request is required.');}
          json(res,200,JSON.stringify(await saveMailSettings(ctx,await readJsonBody(req,4000))));
        } else throw new HumanDelegationError(405,'Method not supported.');
      } catch(e){json(res,e instanceof HumanDelegationError?e.status:503,JSON.stringify({error:e instanceof HumanDelegationError?e.message:'Mailbox settings are unavailable.'}));}
      return true;
    }
    if (path === '/api/human-contacts' || path.startsWith('/api/human-contacts/') || path === '/api/human-delegations' || path.startsWith('/api/human-delegations/')) {
      res.setHeader('cache-control','no-store');
      try {
        const contactRoute=path.match(/^\/api\/human-contacts\/(hc_[a-f0-9-]{36})$/);
        const delegationRoute=path.match(/^\/api\/human-delegations\/(hd_[a-f0-9-]{36})$/);
        const actionRoute=path.match(/^\/api\/human-delegations\/(hd_[a-f0-9-]{36})\/(submit|decision|status|sender|checklist|completion|completion-decision|access|revoke-access)$/);
        if(req.method==='GET' && path==='/api/human-delegations/approvals') json(res,200,JSON.stringify([...humanApprovals(ctx.hermesHome),...completionApprovals(ctx.hermesHome)]));
        else if(req.method==='GET' && path==='/api/human-delegations/attachments') json(res,200,JSON.stringify(taskAttachments(ctx.hermesHome,url.searchParams.get('taskId')??'')));
        else if(req.method==='POST' && actionRoute){
          try{requireSameOriginJson(req);}catch{throw new HumanDelegationError(403,'A same-origin JSON request is required.');}
          const input=await readJsonBody(req,16000);
          if(['checklist','completion','completion-decision','access','revoke-access'].includes(actionRoute[2])) {
            const id=actionRoute[1],action=actionRoute[2];
            let result:unknown;
            if(action==='checklist')result=updateChecklist(ctx.hermesHome,id,input);
            else if(action==='completion')result=requestHumanCompletion(ctx.hermesHome,id,input);
            else if(action==='completion-decision')result=decideCompletion(ctx.hermesHome,id,input);
            else if(action==='revoke-access'){revokeAssistantAccess(ctx.hermesHome,id);result={ok:true};}
            else {
              const origin=process.env.EAIOS_ASSISTANT_ORIGIN;
              if(!origin)throw new HumanDelegationError(503,'The separate assistant service has not been configured.');
              const access=issueAssistantAccess(ctx.hermesHome,id);result={url:origin+'/assistant-task#'+access.token,expiresAt:access.expiresAt};
            }
            json(res,200,JSON.stringify(result));return true;
          }
          json(res,200,JSON.stringify(actionRoute[2]==='sender'?await changeHumanSender(ctx,actionRoute[1],input):actionRoute[2]==='submit'?await submitHumanApproval(ctx,actionRoute[1],input):actionRoute[2]==='status'?updateHumanStatus(ctx.hermesHome,actionRoute[1],input):await decideHumanApproval(ctx,actionRoute[1],input)));
        }
        else if(req.method==='GET' && path==='/api/human-contacts') json(res,200,JSON.stringify(listHumanContacts(ctx.hermesHome)));
        else if(req.method==='GET' && path==='/api/human-delegations') json(res,200,JSON.stringify(listHumanDelegations(ctx.hermesHome)));
        else if(req.method==='GET' && delegationRoute) json(res,200,JSON.stringify(getHumanDelegation(ctx.hermesHome,delegationRoute[1])));
        else if(req.method==='POST' && path==='/api/human-delegations/drafts') {
          try {requireSameOriginJson(req);}catch{throw new HumanDelegationError(403,'A same-origin JSON request is required.');}
          const input=await readJsonBody(req,16000);
          const expected=mailSettings(ctx.hermesHome).delegationSender;
          if(!expected)throw new HumanDelegationError(409,'Choose a Human EA sender in Settings first.');
          const current=await verifyMailbox(ctx,expected.connectionId);
          try {requireReviewedSender(expected,current);}catch{throw new HumanDelegationError(409,'The configured sender changed. Review it in Settings.');}
          json(res,201,JSON.stringify(prepareHumanDraft(ctx.hermesHome,input,current)));
        }
        else if((req.method==='POST' && path==='/api/human-contacts') || (contactRoute && ['PATCH','DELETE'].includes(req.method??''))) {
          try {requireSameOriginJson(req);}catch{throw new HumanDelegationError(403,'A same-origin JSON request is required.');}
          const body=await readJsonBody(req,12000);
          if(!body || Array.isArray(body))throw new HumanDelegationError(400,'Invalid contact request.');
          const result=contactRoute?updateHumanContact(ctx.hermesHome,contactRoute[1],body,req.method==='DELETE'):createHumanContact(ctx.hermesHome,body);
          json(res,req.method==='POST'?201:200,JSON.stringify(result));
        } else throw new HumanDelegationError(405,'Human email delegation is not enabled yet. No email was sent.');
      } catch(e) {json(res,e instanceof HumanDelegationError?e.status:500,JSON.stringify({error:e instanceof HumanDelegationError?e.message:'Human assistant storage could not complete this request.'}));}
      return true;
    }
    if (path === '/api/social' || path.startsWith('/api/social/')) {
      res.setHeader('cache-control', 'no-store');
      try {
        if (req.method === 'GET' && path === '/api/social/approvals') {
          json(res,200,JSON.stringify(socialApprovals(dataRoot)));
        } else if (req.method === 'GET' && /^\/api\/social\/accounts\/[a-z0-9-]+\/choices$/.test(path)) {
          json(res,200,JSON.stringify(await socialConnectionChoices(ctx,path.split('/')[4])));
        } else if (req.method === 'GET' && path === '/api/social') {
          json(res, 200, JSON.stringify(socialBoard(dataRoot)));
        } else if (req.method === 'GET' && path === '/api/social/capabilities') {
          json(res, 200, JSON.stringify(socialCapabilities(ctx)));
        } else if (req.method === 'GET' && /^\/api\/social\/images\/[a-f0-9-]{36}$/.test(path)) {
          const row = socialStore(dataRoot, db => db.prepare('SELECT data FROM images WHERE id=?').get(path.split('/').at(-1)!)) as {data: Uint8Array} | undefined;
          if (!row) throw new SocialError(404, 'Image not found.');
          res.setHeader('content-type', 'image/png'); res.setHeader('x-content-type-options', 'nosniff'); res.end(Buffer.from(row.data));
        } else if (req.method === 'POST' || req.method === 'PUT') {
          try { requireSameOriginJson(req); } catch { throw new SocialError(403, 'A same-origin JSON request is required.'); }
          const body = await readJsonBody(req, 64000);
          const accountAction=path.match(/^\/api\/social\/accounts\/([a-z0-9-]+)\/(connect|bind)$/);
          const deletion=path.match(/^\/api\/social\/posts\/([a-f0-9-]{36})\/delete$/);
          if(req.method==='POST' && deletion){json(res,200,JSON.stringify(deleteSocialPost(dataRoot,deletion[1],body.revision)));return true;}
          const submission=path.match(/^\/api\/social\/posts\/([a-f0-9-]{36})\/submit$/);
          const decision=path.match(/^\/api\/social\/approvals\/([a-f0-9-]{36})\/decision$/);
          if(req.method==='POST' && accountAction){json(res,200,JSON.stringify(accountAction[2]==='connect'?await connectSocialAccount(ctx,accountAction[1]):await bindSocialAccount(ctx,accountAction[1],body)));return true;}
          if(req.method==='POST' && submission){json(res,200,JSON.stringify(submitSocialApproval(dataRoot,submission[1],body.revision)));return true;}
          if(req.method==='POST' && decision){json(res,200,JSON.stringify(decideSocialApproval(dataRoot,decision[1],body)));return true;}
          const match = path.match(/^\/api\/social\/posts\/([a-f0-9-]{36})(\/image)?$/);
          if (req.method === 'POST' && path === '/api/social/generate') json(res, 200, JSON.stringify(await generateSocial(ctx, body)));
          else if (req.method === 'POST' && path === '/api/social/manual') json(res, 200, JSON.stringify(manualSocial(ctx, body)));
          else if (req.method === 'POST' && match?.[2]) json(res, 200, JSON.stringify(await generateSocialImage(ctx, match[1], body)));
          else if (req.method === 'PUT' && match && !match[2]) json(res, 200, JSON.stringify(editSocial(dataRoot, match[1], body)));
          else throw new SocialError(404, 'Unknown Social Media action.');
        } else throw new SocialError(405, 'Method not supported.');
      } catch (e) { json(res, e instanceof SocialError ? e.status : 500, JSON.stringify({ error: e instanceof SocialError ? e.message : 'Social Media could not complete this request.', ...(e instanceof SocialError && e.provider ? { provider: e.provider } : {}) })); }
      return true;
    }
    if (path === '/api/settings/api-keys') {
      res.setHeader('cache-control', 'no-store');
      try {
        if (req.method === 'GET') {
          json(res, 200, JSON.stringify(keySettings(ctx, (url.searchParams.get('scope') ?? 'app') as ApiKeyScope)));
        } else if (req.method === 'PUT') {
          try { requireSameOriginJson(req); } catch { throw new KeySettingsError(403, 'A same-origin JSON request is required.'); }
          let body: Record<string, unknown>;
          try { body = await readJsonBody(req, 8192); } catch { throw new KeySettingsError(400, 'Invalid key update request.'); }
          if (!body || Array.isArray(body)) throw new KeySettingsError(400, 'Invalid key update request.');
          saveKey(ctx, body);
          json(res, 200, JSON.stringify({ ok: true }));
        } else json(res, 405, JSON.stringify({ error: 'Method not allowed.' }));
      } catch (e) {
        json(res, e instanceof KeySettingsError ? e.status : 503, JSON.stringify({ error: e instanceof KeySettingsError ? e.message : 'Key settings are unavailable. No key values are returned.' }));
      }
      return true;
    }

    if (path === '/api/assistant/telegram-conversations' && req.method === 'GET') {
      res.setHeader('cache-control', 'no-store');
      try {
        const params = new URL(req.url ?? '/', 'http://localhost').searchParams;
        const profile = params.get('profile') || undefined;
        const filter = { query: params.get('q') || '', day: params.get('day') || '' };
        const sessions = listTelegramConversations(ctx.hermesHome, profile, filter);
        json(res, 200, JSON.stringify({ sessions: [...sessions, ...(filter.query || filter.day ? searchConversationSessions(ctx.hermesHome, profile, filter) : [])] }));
      } catch { json(res, 503, JSON.stringify({ error: 'Telegram history is unavailable.' })); }
      return true;
    }

    const conversationHistory = path.match(/^\/api\/assistant\/conversations\/([^/]+)\/history$/);
    if (conversationHistory && req.method === 'GET') {
      try {
        const query = new URL(req.url ?? '/', 'http://localhost').searchParams;
        const profile = query.get('profile') || undefined;
        const history = readConversation(ctx.hermesHome, decodeURIComponent(conversationHistory[1]), profile);
        res.setHeader('cache-control', 'no-store');
        json(res, 200, JSON.stringify(history));
      } catch { json(res, 503, JSON.stringify({ error: 'Conversation history could not be loaded. No session was started.' })); }
      return true;
    }

    if (path === '/api/assistant/requests' || path.startsWith('/api/assistant/requests/')) {
      const manager = assistantRequests(dataRoot, ctx.hermesHome);
      const parts = path.slice('/api/assistant/requests'.length).split('/').filter(Boolean);
      const view = (id: string) => { const row = manager.get(id); return row ? { ...row, ...requestArtifacts(ctx.hermesHome, manager.sessionRoots(id), row.profile) } : undefined; };
      res.setHeader('cache-control', 'no-store');
      if (req.method === 'POST') {
        try {
          requireSameOriginJson(req);
          const body = await readJsonBody(req, 4200000);
          if (!parts.length) {
            const settings = readSettings(settingsFile) as { allyProfile?: string | null };
            const attachments = Array.isArray(body.attachments) ? body.attachments : [];
            if (attachments.some(a => !a || typeof a.name !== 'string' || typeof a.content !== 'string' || typeof a.mimeType !== 'string' || !['text', 'base64'].includes(a.encoding))) throw new Error('Invalid attachments');
            const conversation = body.conversation as { id?: unknown; profile?: unknown } | undefined;
            if (conversation && (typeof conversation.id !== 'string' || (conversation.profile !== undefined && (typeof conversation.profile !== 'string' || !/^[a-zA-Z0-9_-]+$/.test(conversation.profile))))) throw new Error('Invalid conversation');
            const profile = conversation ? conversation.profile as string | undefined : settings.allyProfile ?? undefined;
            const receipt = manager.accept(String(body.id ?? ''), String(body.text ?? ''), attachments, profile, conversation?.id as string | undefined);
            json(res, 202, JSON.stringify(receipt));
          } else if (parts.length === 2 && parts[1] === 'cancel') {
            const row = manager.cancel(parts[0]); json(res, row ? 200 : 404, JSON.stringify(row ?? { error: 'Request not found' }));
          } else json(res, 404, JSON.stringify({ error: 'Unknown request route' }));
        } catch (e) { json(res, [409, 429].includes(Number((e as { code?: number })?.code)) ? Number((e as { code?: number }).code) : 400, JSON.stringify({ error: errMessage(e) })); }
      } else if (req.method === 'GET' && !parts.length) {
        json(res, 200, JSON.stringify({ requests: manager.list().map(r => view(r.id)) }));
      } else if (req.method === 'GET' && parts.length === 1) {
        const row = view(parts[0]); json(res, row ? 200 : 404, JSON.stringify(row ?? { error: 'Request not found' }));
      } else if (req.method === 'GET' && parts.length === 2 && parts[1] === 'events') {
        if (!manager.get(parts[0])) { json(res, 404, JSON.stringify({ error: 'Request not found' })); return true; }
        res.setHeader('content-type', 'text/event-stream');
        res.flushHeaders();
        // Each event is a complete versioned snapshot: reconnect needs no lossy delta replay.
        let previous = ''; let heartbeat: ReturnType<typeof setInterval> | undefined;
        const cleanup = () => { clearInterval(heartbeat); res.off('close', cleanup); };
        const tick = () => {
          if (res.destroyed) { cleanup(); return; }
          if (res.writableLength > 1000000) { cleanup(); res.end(); return; }
          const row = view(parts[0]); if (!row) { cleanup(); res.end(); return; }
          const payload = JSON.stringify(row);
          if (payload !== previous) { res.write(`id: ${row.revision}\nevent: snapshot\ndata: ${payload}\n\n`); previous = payload; }
          else res.write(': heartbeat\n\n');
          // Completed requests remain pollable for later linked artifacts.
          if (terminal(row)) { cleanup(); res.end(); }
        };
        heartbeat = setInterval(tick, 2000); res.on('close', cleanup); tick();
      } else { json(res, 405, JSON.stringify({ error: 'Method not allowed' })); }
      return true;
    }

    if (path === '/api/concierge/context' || path === '/api/concierge/chat') {
      res.setHeader('Cache-Control', 'no-store');
      const controller = new AbortController();
      const disconnected = () => { if (!res.writableEnded) controller.abort(); };
      res.on('close', disconnected);
      req.on('aborted', disconnected);
      try {
        if (path === '/api/concierge/context' && req.method === 'GET') {
          json(res, 200, JSON.stringify(conciergeInfo(ctx.eaiosRoot, ctx.hermesHome)));
        } else if (path === '/api/concierge/chat' && req.method === 'POST') {
          try { requireSameOriginJson(req); } catch { throw new ConciergeError(403, 'Same-origin JSON request required'); }
          const body = await readJsonBody(req, 160000);
          controller.signal.throwIfAborted();
          const reply = await conciergeReply(ctx.eaiosRoot, ctx.hermesHome, body, controller.signal);
          if (!res.destroyed) json(res, 200, JSON.stringify(reply));
        } else json(res, 405, JSON.stringify({ error: 'Method not allowed' }));
      } catch (error) {
        if (!res.destroyed) json(res, error instanceof ConciergeError ? error.status : 400,
          JSON.stringify({ error: error instanceof ConciergeError ? error.message : 'Invalid or interrupted Concierge request. No retry was sent.' }));
      } finally { res.off('close', disconnected); req.off('aborted', disconnected); }
      return true;
    }

    if (path === '/api/updates' || path === '/api/updates/check' || path === '/api/updates/install') {
      try {
        if (ctx.buildVersion === null) throw new Error('Running build unavailable');
        const current = ctx.buildVersion ?? readBuildVersion(ctx.eaiosRoot);
        if (path === '/api/updates' && req.method === 'GET') {
          json(res, 200, JSON.stringify(getUpdateStatus(optionsFor(ctx), current.version)));
        } else if (req.method === 'POST' && path !== '/api/updates') {
          try { requireSameOriginJson(req); } catch { json(res, 403, JSON.stringify({ error: { safeMessage: 'Same-origin JSON request required' } })); return true; }
          if (path === '/api/updates/check') {
            await checkUpdates(optionsFor(ctx));
            json(res, 200, JSON.stringify(getUpdateStatus(optionsFor(ctx), current.version)));
          } else {
            const body = await readJsonBody(req);
            if (!Number.isSafeInteger(body.releaseId) || Number(body.releaseId) <= 0) throw new Error('A checked release is required');
            json(res, 202, JSON.stringify(await launchReleaseInstall(ctx, current.version, Number(body.releaseId))));
          }
        } else json(res, 405, JSON.stringify({ error: { safeMessage: 'Method not allowed' } }));
      } catch (error) { json(res, 409, JSON.stringify({ error: { safeMessage: errMessage(error) } })); }
      return true;
    }
    /* version + update history */
    if (path === '/api/version' && req.method === 'GET') {
      try {
        if (ctx.buildVersion === null) throw new Error('Build version manifest unavailable at startup');
        const current = ctx.buildVersion ?? readBuildVersion(ctx.eaiosRoot);
        const log = readUpdateLog(join(ctx.hermesHome, 'state.db'));
        json(res, 200, JSON.stringify({ current, log }));
      } catch (e) {
        json(res, 503, JSON.stringify({ error: String(e) }));
      }
      return true;
    }

    /* skills index */
    if (path === '/api/skills-index' && req.method === 'GET') {
      if (!skillsCache || Date.now() - skillsCache.at > CACHE_TTL) {
        skillsCache = { at: Date.now(), body: JSON.stringify({ skills: rootExists(skillsRoot) ? scanSkills(skillsRoot) : [] }) };
      }
      json(res, 200, skillsCache.body);
      return true;
    }

    if (path === '/api/skills-index' && (req.method === 'PUT' || req.method === 'DELETE')) {
      try {
        const body = await readJsonBody(req);
        const slug = String(body.slug ?? '');
        const category = String(body.category ?? '');
        if (req.method === 'PUT') {
          const status = String(body.status ?? '');
          if (status !== 'enabled' && status !== 'disabled') {
            json(res, 400, JSON.stringify({ error: 'status must be enabled or disabled' }));
            return true;
          }
          updateSkillStatus(skillsRoot, category, slug, status);
        } else {
          deleteSkill(skillsRoot, category, slug);
        }
        skillsCache = undefined; // bust
        json(res, 200, JSON.stringify({ ok: true }));
      } catch (e) {
        json(res, 400, JSON.stringify({ error: errMessage(e) }));
      }
      return true;
    }

    /* playbooks index (GET) + confined write (PUT) + lifecycle (PUT/DELETE /api/playbooks-index) */
    if (path === '/api/playbooks-index') {
      if (req.method === 'PUT') {
        try {
          const body = (await readJsonBody(req)) as unknown as PlaybookInput & { enabled?: boolean };
          if (body.enabled !== undefined && !body.body && !body.name) {
            // enable/disable lifecycle toggle
            const slug = String(body.id ?? '');
            if (!slug) {
              json(res, 400, JSON.stringify({ error: 'id is required' }));
              return true;
            }
            updatePlaybookEnabled(playbooksRoot, slug, Boolean(body.enabled));
            playbooksCache = undefined;
            json(res, 200, JSON.stringify({ ok: true }));
            return true;
          }
          const saved = writePlaybook(playbooksRoot, body);
          playbooksCache = undefined; // bust — the next GET re-scans
          const playbook = scanPlaybooks(playbooksRoot).find((p) => p.id === saved.id);
          json(res, saved.created ? 201 : 200, JSON.stringify({ playbook: { ...(playbook ?? {}), id: saved.id, version: saved.version, status: saved.status } }));
        } catch (e) {
          json(res, 400, JSON.stringify({ error: errMessage(e) }));
        }
        return true;
      }
      if (req.method === 'DELETE') {
        try {
          const body = await readJsonBody(req);
          const slug = String(body.id ?? '');
          if (!slug) {
            json(res, 400, JSON.stringify({ error: 'id is required' }));
            return true;
          }
          deletePlaybook(playbooksRoot, slug);
          playbooksCache = undefined;
          json(res, 200, JSON.stringify({ ok: true }));
        } catch (e) {
          json(res, 400, JSON.stringify({ error: errMessage(e) }));
        }
        return true;
      }
      if (req.method === 'GET') {
        if (!playbooksCache || Date.now() - playbooksCache.at > CACHE_TTL) {
          playbooksCache = { at: Date.now(), body: JSON.stringify({ playbooks: rootExists(playbooksRoot) ? scanPlaybooks(playbooksRoot) : [] }) };
        }
        json(res, 200, playbooksCache.body);
        return true;
      }
    }

    /* skill create (confined; create-only) */
    if (path === '/api/skill-create') {
      if (req.method !== 'POST') {
        json(res, 405, JSON.stringify({ error: 'POST only' }));
        return true;
      }
      try {
        const body = (await readJsonBody(req)) as unknown as SkillInput;
        const saved = writeSkill(skillsRoot, body);
        skillsCache = undefined; // bust — the next GET re-walks
        json(res, 201, JSON.stringify({ name: saved.name, category: saved.category }));
      } catch (e) {
        const code = (e as { code?: string }).code === 'already_exists' ? 409 : 400;
        json(res, code, JSON.stringify({ error: errMessage(e) }));
      }
      return true;
    }

    /* agent lifecycle: delete a staff agent and its Hermes profile */
    const agentDeleteMatch = path.match(/^\/api\/agents\/([^/]+)$/);
    if (agentDeleteMatch && req.method === 'DELETE') {
      try {
        const agentId = agentDeleteMatch[1];
        if (!agentId || agentId === 'default' || agentId === 'ally') {
          json(res, 403, JSON.stringify({ error: 'cannot delete the default orchestrator profile' }));
          return true;
        }
        if (!/^[a-z0-9_-]+$/.test(agentId)) {
          json(res, 400, JSON.stringify({ error: 'invalid agent id' }));
          return true;
        }

        // Clear EAiOS-local references first so a failed Hermes call still leaves EAiOS consistent.
        const currentSettings = readSettings(settingsFile) as { allyProfile?: string | null };
        if (currentSettings.allyProfile === agentId) {
          writeSettings(settingsFile, { allyProfile: null });
        }

        // Ask Hermes Desktop to delete the linked profile.
        const upstream = await hermesGatewayFetch(ctx, `/api/profiles/${encodeURIComponent(agentId)}`, { method: 'DELETE', timeoutMs: 15_000 });
        if (!upstream.ok) {
          const text = await upstream.text().catch(() => 'Hermes gateway error');
          json(res, upstream.status >= 400 && upstream.status < 500 ? upstream.status : 502, JSON.stringify({ error: text }));
          return true;
        }
        json(res, 200, JSON.stringify({ ok: true, agentId }));
      } catch (e) {
        json(res, 500, JSON.stringify({ error: errMessage(e) }));
      }
      return true;
    }

    /* profile env (telegram bot binding; existence-only reads) */
    if (path === '/api/profile-env') {
      if (req.method === 'GET') {
        try {
          json(res, 200, JSON.stringify({ present: hasProfileEnvKey(profilesRoot, url.searchParams.get('profile') ?? '', url.searchParams.get('key') ?? '') }));
        } catch (e) {
          json(res, 400, JSON.stringify({ error: errMessage(e) }));
        }
        return true;
      }
      if (req.method === 'POST') {
        try {
          const body = await readJsonBody(req);
          setProfileEnvKey(profilesRoot, String(body.profile ?? ''), String(body.key ?? ''), String(body.value ?? ''));
          json(res, 200, JSON.stringify({ ok: true })); // never echoes the value
        } catch (e) {
          json(res, 400, JSON.stringify({ error: errMessage(e) }));
        }
        return true;
      }
      json(res, 405, JSON.stringify({ error: 'GET or POST only' }));
      return true;
    }

    /* kanban board read (dogfood 2026-08-29: cli.exec truncates at 48000
     * chars — this endpoint is the truncation-proof board read; short cache
     * because the board is the app's most-polled slice) */
    const sourceAssociation=path.match(/^\/api\/kanban\/approvals\/([^/]+)\/associate-outlook-source$/);
    if(req.method==='POST'&&sourceAssociation){try{try{requireSameOriginJson(req);}catch{throw new HumanDelegationError(403,'A same-origin JSON request is required.');}const result=await associateOutlookSource(ctx,decodeURIComponent(sourceAssociation[1]),await readJsonBody(req,120000));kanbanCache=undefined;json(res,200,JSON.stringify(result));}catch(e){json(res,e instanceof HumanDelegationError?e.status:503,JSON.stringify({error:e instanceof HumanDelegationError?e.message:'Source association failed. Nothing was sent.'}));}return true;}
    const draftSave=path.match(/^\/api\/kanban\/approvals\/([^/]+)\/save-outlook-draft$/);
    if(req.method==='POST'&&draftSave){
      try{try{requireSameOriginJson(req);}catch{throw new HumanDelegationError(403,'A same-origin JSON request is required.');}const result=await saveOutlookDraft(ctx,decodeURIComponent(draftSave[1]),await readJsonBody(req,120000));kanbanCache=undefined;json(res,200,JSON.stringify(result));}
      catch(e){json(res,e instanceof HumanDelegationError?e.status:503,JSON.stringify({error:e instanceof HumanDelegationError?e.message:'Draft could not be saved. Your edits have not been sent.'}));}return true;
    }
    const mailPreparation=path.match(/^\/api\/kanban\/approvals\/([^/]+)\/prepare-mail$/);
    if(mailPreparation&&req.method==='POST'){
      try{requireSameOriginJson(req);const result=await bindReplyApproval(ctx,decodeURIComponent(mailPreparation[1]),await readJsonBody(req,120000));kanbanCache=undefined;json(res,200,JSON.stringify(result));}
      catch(e){json(res,e instanceof HumanDelegationError?e.status:400,JSON.stringify({error:e instanceof HumanDelegationError?e.message:'Could not verify this reply. Check the mailbox and original message.'}));}return true;
    }
    const approvalDecision = path.match(/^\/api\/kanban\/approvals\/([^/]+)\/decision$/);
    if (approvalDecision && req.method === 'POST') {
      try {
        requireSameOriginJson(req);
        const input=await readJsonBody(req);
        const result = await decideArtifactShare(ctx,decodeURIComponent(approvalDecision[1]),input) ?? await decideOutlookDraft(ctx,decodeURIComponent(approvalDecision[1]),input) ?? await decideReplyApproval(ctx,decodeURIComponent(approvalDecision[1]),input) ?? decideApprovalTask(join(ctx.hermesHome, 'kanban.db'), decodeURIComponent(approvalDecision[1]), input);
        kanbanCache = undefined;
        json(res, 200, JSON.stringify(result));
      } catch (e) {
        json(res, e instanceof ApprovalGateError ? e.status : 400, JSON.stringify({ error: errMessage(e) }));
      }
      return true;
    }
    const approvalExecutor = path.match(/^\/api\/kanban\/approvals\/([^/]+)\/executor$/);
    if (approvalExecutor && req.method === 'POST') {
      try { requireSameOriginJson(req); const result=setApprovalExecutorTask(join(ctx.hermesHome,'kanban.db'),decodeURIComponent(approvalExecutor[1]),await readJsonBody(req)); kanbanCache=undefined; json(res,200,JSON.stringify(result)); }
      catch(e){json(res,e instanceof ApprovalGateError?e.status:400,JSON.stringify({error:errMessage(e)}));} return true;
    }
    const approvalResume = path.match(/^\/api\/kanban\/approvals\/([^/]+)\/resume$/);
    if (approvalResume && req.method === 'POST') {
      try { requireSameOriginJson(req); const result=resumeApprovedTask(join(ctx.hermesHome,'kanban.db'),decodeURIComponent(approvalResume[1]),await readJsonBody(req)); kanbanCache=undefined; json(res,200,JSON.stringify(result)); }
      catch(e){json(res,e instanceof ApprovalGateError?e.status:400,JSON.stringify({error:errMessage(e)}));} return true;
    }
    const quickEmailDetail=path.match(/^\/api\/kanban\/approvals\/(crm_mail_[a-f0-9]{32})$/);
    if(quickEmailDetail&&req.method==='GET'){
      if(req.headers['sec-fetch-site'] && !['same-origin','none'].includes(String(req.headers['sec-fetch-site']))){json(res,403,JSON.stringify({error:'Use Approvals from this application.'}));return true;}
      if(!moduleConfig(dataRoot).enabled.includes('erm')){json(res,404,JSON.stringify({error:'E-CRM is not enabled.'}));return true;}
      const db=new DatabaseSync(join(ctx.hermesHome,'kanban.db'),{readOnly:true});
      try {
        const row=db.prepare("SELECT id,title,body,status,assignee,created_at,block_kind FROM tasks WHERE id=? AND json_valid(body) AND json_extract(body,'$.ermQuickEmail') IS NOT NULL").get(quickEmailDetail[1]);
        json(res,row?200:404,JSON.stringify(row??{error:'This E-CRM approval is no longer available.'}));
      } finally {db.close();}
      return true;
    }

    if (path === '/api/kanban') {
      if (req.method === 'GET') {
        try {
          const detail = new URL(req.url ?? '/', 'http://localhost').searchParams.get('detail');
          res.setHeader('Cache-Control', 'no-store');
          res.setHeader('Vary', 'X-EAIOS-Board-View');
          if (detail) {
            const task = listKanbanTasks(join(ctx.hermesHome, 'kanban.db')).tasks.find(t => t.id === detail);
            json(res, task ? 200 : 404, JSON.stringify({ tasks: task ? [task] : [] }));
          } else {
            if (!kanbanCache || Date.now() - kanbanCache.at > 5_000) {
              const board = listKanbanTasks(join(ctx.hermesHome, 'kanban.db'));
              kanbanCache = { at: Date.now(), body: JSON.stringify(board), summary: JSON.stringify(summarizeKanbanTasks(board)) };
            }
            json(res, 200, req.headers['x-eaios-board-view'] === 'summary' ? kanbanCache.summary : kanbanCache.body);
          }
        } catch (e) {
          json(res, 503, JSON.stringify({ error: String(e) }));
        }
        return true;
      }
      if (req.method === 'PUT') {
        try {
          requireSameOriginJson(req);
          const body = await readJsonBody(req);
          const result = editApprovalTask(join(ctx.hermesHome, 'kanban.db'), String(body.id ?? ''), String(body.body ?? ''), body.expectedBody);
          kanbanCache = undefined;
          json(res, 200, JSON.stringify(result));
        } catch (e) {
          json(res, e instanceof ApprovalGateError ? e.status : 400, JSON.stringify({ error: errMessage(e) }));
        }
        return true;
      }
    }

    /* delegated runs: tasks joined to worker sessions (ATTACH state.db —
     * the gateway deny-lists kanban sessions from session.list, but
     * resume+history works; the rail renders the transcript from this) */
    if (path === '/api/kanban-runs' && req.method === 'GET') {
      try {
        if (!kanbanRunsCache || Date.now() - kanbanRunsCache.at > 5_000) {
          kanbanRunsCache = { at: Date.now(), body: JSON.stringify(listKanbanRuns(join(ctx.hermesHome, 'kanban.db'), join(ctx.hermesHome, 'state.db'))) };
        }
        json(res, 200, kanbanRunsCache.body);
      } catch (e) {
        json(res, 503, JSON.stringify({ error: String(e) }));
      }
      return true;
    }

    /* usage aggregates */
    if (path === '/api/usage' && req.method === 'GET') {
      try {
        const now = new Date();
        const from = url.searchParams.get('from') ?? new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
        const to = url.searchParams.get('to') ?? now.toISOString();
        const key = `${from}|${to}`;
        if (!usageCache || usageCache.key !== key || Date.now() - usageCache.at > CACHE_TTL) {
          usageCache = { key, at: Date.now(), body: JSON.stringify(queryUsage(join(ctx.hermesHome, 'state.db'), from, to)) };
        }
        json(res, 200, usageCache.body);
      } catch (e) {
        // DB missing/locked/error → 503 → adapter falls back to mock (spec §2)
        json(res, 503, JSON.stringify({ error: String(e) }));
      }
      return true;
    }

    /* daily estimated spend (F29) — rate-card $ per local day, all profiles */
    if (path === '/api/usage/daily' && req.method === 'GET') {
      try {
        const days = Number(url.searchParams.get('days') ?? 14) || 14;
        const settings = readSettings(settingsFile) as { dailySpendAlertUsd?: number };
        const threshold = typeof settings.dailySpendAlertUsd === 'number' ? settings.dailySpendAlertUsd : 5.0;
        const key = `${days}|${threshold}`;
        if (!usageDailyCache || usageDailyCache.key !== key || Date.now() - usageDailyCache.at > CACHE_TTL) {
          const card = loadRateCard(ctx.eaiosRoot);
          const dbPaths = [join(ctx.hermesHome, 'state.db')];
          try {
            for (const p of readdirSync(join(ctx.hermesHome, 'profiles'), { withFileTypes: true })) {
              if (p.isDirectory()) dbPaths.push(join(ctx.hermesHome, 'profiles', p.name, 'state.db'));
            }
          } catch {
            // no profiles dir = default-only, honest
          }
          usageDailyCache = { key, at: Date.now(), body: JSON.stringify(queryDailySpend(dbPaths, days, card.rates, card.fallback, threshold)) };
        }
        json(res, 200, usageDailyCache.body);
      } catch (e) {
        json(res, 503, JSON.stringify({ error: String(e) }));
      }
      return true;
    }

    /* eaios settings */
    if (path === '/api/eaios-settings') {
      if (req.method === 'PUT') {
        try {
          const patch = await readJsonBody(req);
          json(res, 200, JSON.stringify(writeSettings(settingsFile, patch)));
        } catch (e) {
          const msg = errMessage(e);
          json(res, msg.startsWith('keys must be') || msg.includes('must be a positive number') ? 400 : 500, JSON.stringify({ error: msg }));
        }
        return true;
      }
      json(res, 200, JSON.stringify(readSettings(settingsFile)));
      return true;
    }

    /* Version-aware dismissals: baseline legacy IDs once, then only meaningful
     * revision changes resurface an item. No TTL and no production task writes. */
    if (path === '/api/dismissed' || path.startsWith('/api/dismissed/')) {
      res.setHeader('Cache-Control', 'no-store');
      try {
        const activity = (extra?: string) => latestTaskActivity(join(ctx.hermesHome, 'kanban.db'), [...recordedDismissalIds(dataRoot), ...(extra ? [extra] : [])]);
        if (path === '/api/dismissed' && req.method === 'GET') {
          json(res, 200, JSON.stringify({ ids: listDismissed(dataRoot, activity()) }));
        } else if (path === '/api/dismissed' && req.method === 'POST') {
          const body = await readJsonBody(req);
          const id = typeof body.id === 'string' ? body.id : '';
          if (!id.trim()) { json(res, 400, JSON.stringify({ error: 'id is required' })); return true; }
          json(res, 200, JSON.stringify({ ids: dismissWorkItem(dataRoot, id, activity(id)) }));
        } else if (path.startsWith('/api/dismissed/') && req.method === 'DELETE') {
          const id = decodeURIComponent(path.slice('/api/dismissed/'.length));
          if (!id) { json(res, 400, JSON.stringify({ error: 'id is required' })); return true; }
          json(res, 200, JSON.stringify({ ids: undismissWorkItem(dataRoot, id, activity()) }));
        } else {
          json(res, 405, JSON.stringify({ error: path === '/api/dismissed' ? 'GET or POST only' : 'DELETE only' }));
        }
      } catch (e) {
        json(res, 503, JSON.stringify({ error: errMessage(e) }));
      }
      return true;
    }

    if (path === '/api/cron-prompts') {
      if (req.method !== 'GET') { json(res, 405, JSON.stringify({ error: 'GET only' })); return true; }
      try { json(res, 200, JSON.stringify(readCronPrompts(ctx.hermesHome, url.searchParams.get('profile') || undefined))); }
      catch { json(res, 503, JSON.stringify({ error: 'Full schedule instructions could not be loaded. Retry before editing.' })); }
      return true;
    }

    const shareRequest = path.match(/^\/api\/artifacts\/([^/]+)\/share$/);
    const shareFile = path.match(/^\/api\/artifact-shares\/([a-f0-9]{48})\/snapshot$/);
    const shareRetry = path.match(/^\/api\/artifact-shares\/([a-f0-9]{48})\/retry$/);
    if (shareRequest || shareFile || shareRetry || path === '/api/artifact-shares') {
      try {
        if (shareRequest && req.method === 'POST') {
          requireSameOriginJson(req);
          const result = requestArtifactShare(ctx, decodeURIComponent(shareRequest[1]));
          kanbanCache=undefined;json(res,200,JSON.stringify(result));
        } else if (shareRetry && req.method === 'POST') {
          requireSameOriginJson(req);
          const result=await retryArtifactShare(ctx,shareRetry[1]);kanbanCache=undefined;json(res,200,JSON.stringify(result));
        } else if (shareFile && req.method === 'GET') {
          const file=shareSnapshot(ctx.hermesHome,shareFile[1]);
          if(!file){json(res,404,JSON.stringify({error:'Share not found.'}));return true;}
          res.setHeader('content-type','application/octet-stream');res.setHeader('x-content-type-options','nosniff');
          res.setHeader('cache-control','no-store');
          res.setHeader('content-disposition',`attachment; filename*=UTF-8''${encodeURIComponent(file.filename)}`);
          res.end(Buffer.from(file.content));
        } else if (path === '/api/artifact-shares' && req.method === 'GET') {
          res.setHeader('cache-control','no-store');json(res,200,JSON.stringify({shares:publicShares(ctx.hermesHome)}));
        } else json(res,405,JSON.stringify({error:'Method not allowed.'}));
      } catch(e) { json(res,e instanceof ApprovalGateError?e.status:400,JSON.stringify({error:e instanceof ApprovalGateError?e.message:'Could not process this share. The artifact remains available locally.'})); }
      return true;
    }

    const deleteArtifactMatch = path.match(/^\/api\/artifacts\/(att-[1-9]\d*)$/);
    if (deleteArtifactMatch && req.method === 'DELETE') {
      try { requireSameOriginJson(req); } catch { json(res, 403, JSON.stringify({error:'A same-origin JSON request is required.'})); return true; }
      try { const result=deleteArtifact(ctx.hermesHome,deleteArtifactMatch[1]);artifactsCache=undefined;json(res,200,JSON.stringify(result)); }
      catch { json(res,409,JSON.stringify({error:'Could not delete this artifact. Refresh and retry; the file may be missing or outside artifact storage.'})); }
      return true;
    }

    /* artifacts index + confined raw stream */
    if (path === '/api/artifacts' || path.startsWith('/api/artifacts/')) {
      try {
        // Retry reconciliation on viewing Artifacts, including after a server restart.
        try { reconcileReleaseArtifact(ctx); } catch { /* Keep existing artifacts available. */ }
        const releaseMatch = path.match(/^\/api\/artifacts\/(release-[^/]+)\/raw$/);
        if (releaseMatch) {
          const rec = releaseArtifact(ctx, releaseMatch[1]);
          if (!rec) { json(res, 404, JSON.stringify({ error: 'not found' })); return true; }
          res.setHeader('content-type', 'text/markdown; charset=utf-8');
          res.setHeader('x-content-type-options', 'nosniff');
          if (url.searchParams.get('download') === '1') res.setHeader('content-disposition', `attachment; filename="${rec.filename}"`);
          res.end(rec.content);
          return true;
        }
        const rawMatch = path.match(/^\/api\/artifacts\/(?:att-)?(\d+)\/raw$/);
        if (rawMatch) {
          const rec = rawArtifact(join(ctx.hermesHome, 'kanban.db'), join(ctx.hermesHome, 'kanban', 'attachments'), rawMatch[1]);
          if (!rec) {
            json(res, 404, JSON.stringify({ error: 'not found' }));
            return true;
          }
          res.statusCode = 200;
          res.setHeader('content-type', rec.mime);
          res.setHeader('x-content-type-options', 'nosniff');
          if (url.searchParams.get('download') === '1') {
            res.setHeader('content-disposition', `attachment; filename="${rec.filename.replace(/"/g, '')}"`);
          }
          sendArtifactBytes(req, res, readFileSync(rec.path));
          return true;
        }
        if (path !== '/api/artifacts') return false; // unknown subpath → 404 by caller
        if (!artifactsCache || Date.now() - artifactsCache.at > CACHE_TTL) {
          artifactsCache = { at: Date.now(), body: JSON.stringify(listArtifacts(join(ctx.hermesHome, 'kanban.db'))) };
        }
        json(res, 200, JSON.stringify({ artifacts: [...JSON.parse(artifactsCache.body).artifacts, ...listReleaseArtifacts(ctx)] }));
      } catch (e) {
        json(res, 503, JSON.stringify({ error: String(e) }));
      }
      return true;
    }

    const handoffRoute=path.match(/^\/api\/travel\/trips\/([^/]+)\/handoff$/);
    if(handoffRoute && req.method==='POST') {
      try {
        requireSameOriginJson(req);
        const expected=mailSettings(ctx.hermesHome).delegationSender;
        if(!expected)throw new HumanDelegationError(409,'Choose a delegation sender in Settings first.');
        const identity=await verifyMailbox(ctx,expected.connectionId);requireReviewedSender(expected,identity);
        json(res,201,JSON.stringify(await prepareTravelHandoff(ctx,handoffRoute[1],await readJsonBody(req,12000),identity)));
      }catch(e){json(res,e instanceof HumanDelegationError||e instanceof TravelApiError?e.status:400,JSON.stringify({error:e instanceof Error?e.message:'Could not prepare itinerary.'}));}
      return true;
    }
    /* travel (F31) — Duffel/browser-use/OpenTable proxy; 503 when no provider is configured */
    if (path === '/api/travel/trips' && req.method === 'GET') {
      try {
        json(res, 200, JSON.stringify({ trips: await listTrips(ctx.dataRoot ?? ctx.eaiosRoot) }));
      } catch (e) {
        json(res, e instanceof TravelApiError ? e.status : 503, JSON.stringify({ error: e instanceof TravelApiError ? e.message : String(e) }));
      }
      return true;
    }
    const conversationMatch = path.match(/^\/api\/travel\/trips\/([^/]+)\/conversation$/);
    if(conversationMatch && req.method==='POST') {
      try {requireSameOriginJson(req);json(res,200,JSON.stringify(await converseTravel(conversationMatch[1],await readJsonBody(req,12000),ctx.dataRoot??ctx.eaiosRoot)));}
      catch(error){json(res,error instanceof TravelApiError?error.status:503,JSON.stringify({error:error instanceof TravelApiError?error.message:`${assistantName()} is temporarily unavailable. Please retry.`}));}
      return true;
    }
    const detailsMatch = path.match(/^\/api\/travel\/trips\/([^/]+)\/details$/);
    const recommendationsMatch = path.match(/^\/api\/travel\/trips\/([^/]+)\/recommendations$/);
    if ((path === '/api/travel/places' && req.method === 'GET') || (recommendationsMatch && req.method === 'GET') || (detailsMatch && req.method === 'POST')) {
      try {
        const result = detailsMatch ? await updateTravelTrip(detailsMatch[1],await readJsonBody(req) as unknown as CreateTripInput,ctx.dataRoot??ctx.eaiosRoot)
          : recommendationsMatch ? {shortlists:await travelRecommendations(recommendationsMatch[1],ctx.dataRoot??ctx.eaiosRoot,url.searchParams.get('kinds')?.split(','))}
          : {places:await travelPlaces(url.searchParams.get('query')??'')};
        json(res,200,JSON.stringify(result));
      } catch(error) {json(res,error instanceof TravelApiError?error.status:503,JSON.stringify({error:error instanceof Error?error.message:'Travel request failed.'}));}
      return true;
    }
    const planMatch = path.match(/^\/api\/travel\/trips\/([^/]+)\/plans$/);
    const confirmationMatch = path.match(/^\/api\/travel\/trips\/([^/]+)\/bookings\/([^/]+)\/action$/);
    if ((planMatch || confirmationMatch) && req.method === 'POST') {
      try {
        const body = await readJsonBody(req);
        const result = planMatch
          ? await addTravelPlan(planMatch[1], body as unknown as import('../src/domain/travelPlan.ts').TravelPlanInput, ctx.dataRoot ?? ctx.eaiosRoot)
          : await travelAction(confirmationMatch![1], confirmationMatch![2], body as unknown as import('../src/domain/travelPlan.ts').TravelAction, ctx.dataRoot ?? ctx.eaiosRoot);
        json(res, 200, JSON.stringify(result));
      } catch (error) {
        json(res, error instanceof TravelApiError ? error.status : 503, JSON.stringify({ error: error instanceof Error ? error.message : String(error) }));
      }
      return true;
    }
    if (path.startsWith('/api/travel/trips/')) {
      const tripMatch = path.match(/^\/api\/travel\/trips\/([^/]+)$/);
      if (tripMatch && req.method === 'GET') {
        try {
          json(res, 200, JSON.stringify({ trip: await getTrip(tripMatch[1], ctx.dataRoot ?? ctx.eaiosRoot) }));
        } catch (e) {
          json(res, e instanceof TravelApiError ? e.status : 503, JSON.stringify({ error: e instanceof TravelApiError ? e.message : String(e) }));
        }
        return true;
      }
      const proposalMatch = path.match(/^\/api\/travel\/trips\/([^/]+)\/(proposals|choices)$/);
      if (proposalMatch && req.method === 'POST') {
        try {
          const body = await readJsonBody(req);
          const result = await proposeBooking(proposalMatch[1], String(body.resultId ?? ''), String(body.note ?? ''), ctx.dataRoot ?? ctx.eaiosRoot, proposalMatch[2] === 'choices');
          json(res, result.ok ? 200 : 400, JSON.stringify(result));
        } catch (e) {
          json(res, e instanceof TravelApiError ? e.status : 503, JSON.stringify({ error: e instanceof TravelApiError ? e.message : String(e) }));
        }
        return true;
      }
    }
    if (path === '/api/travel/trips' && req.method === 'POST') {
      try {
        const body = (await readJsonBody(req)) as unknown as CreateTripInput;
        const result = await createTrip(body, ctx.dataRoot ?? ctx.eaiosRoot);
        json(res, result.ok ? 201 : 400, JSON.stringify(result));
      } catch (e) {
        json(res, e instanceof TravelApiError ? e.status : 503, JSON.stringify({ error: e instanceof TravelApiError ? e.message : String(e) }));
      }
      return true;
    }
    if (path === '/api/travel/search' && req.method === 'GET') {
      try {
        const params: TravelSearchParams = {
          latitude: url.searchParams.has('latitude') ? Number(url.searchParams.get('latitude')) : undefined,
          longitude: url.searchParams.has('longitude') ? Number(url.searchParams.get('longitude')) : undefined,
          kind: url.searchParams.get('kind') as TravelSearchParams['kind'],
          origin: url.searchParams.get('origin') ?? undefined,
          destination: url.searchParams.get('destination') ?? undefined,
          checkIn: url.searchParams.get('checkIn') ?? undefined,
          checkOut: url.searchParams.get('checkOut') ?? undefined,
          departureDate: url.searchParams.get('departureDate') ?? undefined,
          returnDate: url.searchParams.get('returnDate') ?? undefined,
          date: url.searchParams.get('date') ?? undefined,
          pickupLocation: url.searchParams.get('pickupLocation') ?? undefined,
          dropoffLocation: url.searchParams.get('dropoffLocation') ?? undefined,
          partySize: url.searchParams.has('partySize') ? Number(url.searchParams.get('partySize')) : undefined,
        };
        json(res, 200, JSON.stringify({ results: await searchTravel(params, ctx.dataRoot ?? ctx.eaiosRoot) }));
      } catch (e) {
        json(res, e instanceof TravelApiError ? e.status : 503, JSON.stringify({ error: e instanceof TravelApiError ? e.message : String(e) }));
      }
      return true;
    }
    if (path.startsWith('/api/travel/approvals/')) {
      const approvalMatch = path.match(/^\/api\/travel\/approvals\/([^/]+)$/);
      if (approvalMatch && req.method === 'POST') {
        try {
          const body = (await readJsonBody(req)) as unknown as ApprovalDecision;
          const result = await decideTravelApproval(approvalMatch[1], body, ctx.dataRoot ?? ctx.eaiosRoot);
          json(res, result.ok ? 200 : 400, JSON.stringify(result));
        } catch (e) {
          json(res, e instanceof TravelApiError ? e.status : 503, JSON.stringify({ error: e instanceof TravelApiError ? e.message : String(e) }));
        }
        return true;
      }
    }

    /* travel agent — NL query → structured search */
    if (path === '/api/travel/agent' && req.method === 'POST') {
      try {
        const body = await readJsonBody(req);
        const query = String(body.query ?? '').trim();
        if (!query) {
          json(res, 400, JSON.stringify({ error: 'query is required' }));
          return true;
        }
        const result = await travelAgent({ query }, ctx);
        json(res, 200, JSON.stringify(result));
      } catch (e) {
        json(res, e instanceof TravelApiError ? e.status : 503, JSON.stringify({ error: e instanceof TravelApiError ? e.message : String(e) }));
      }
      return true;
    }

    /* travel browser-use status (archived post-beta; always disabled) */
    if (path === '/api/travel/browser-status' && req.method === 'GET') {
      json(res, 200, JSON.stringify({
        enabled: false,
        vaultUnlocked: false,
        configuredSites: [] as string[],
        sessionSites: [] as string[],
        playbooks: [],
      }));
      return true;
    }

    /* ally chat — REST bridge to the Hermes gateway for My Assistant */
    if (path === '/api/chat-ally' && req.method === 'POST') {
      try {
        const body = await readJsonBody(req);
        const text = String(body.text ?? '').trim();
        const attachments = Array.isArray(body.attachments) ? body.attachments : undefined;
        if (!text && !attachments?.length) {
          json(res, 400, JSON.stringify({ error: 'text or attachments are required' }));
          return true;
        }
        const settings = readSettings(settingsFile) as { allyProfile?: string | null };
        const result = await allyChat(text, { profile: settings.allyProfile ?? undefined, attachments });
        json(res, result.error ? 503 : 200, JSON.stringify(result));
      } catch (e) {
        json(res, 500, JSON.stringify({ error: errMessage(e) }));
      }
      return true;
    }

    /* ally chat streaming — SSE spike */
    if (path === '/api/chat-ally/stream' && req.method === 'POST') {
      let ka: ReturnType<typeof setInterval> | undefined;
      const cleanup = () => clearInterval(ka);
      res.on('close', cleanup);
      try {
        const body = await readJsonBody(req);
        const text = String(body.text ?? '').trim();
        const attachments = Array.isArray(body.attachments) ? body.attachments : undefined;
        if (!text && !attachments?.length) {
          res.statusCode = 400;
          res.setHeader('content-type', 'text/event-stream');
          res.setHeader('cache-control', 'no-cache');
          res.end(`event: error\ndata: ${JSON.stringify({ error: 'text or attachments are required' })}\n\n`);
          return true;
        }
        res.statusCode = 200;
        res.setHeader('content-type', 'text/event-stream');
        res.setHeader('cache-control', 'no-cache');
        res.setHeader('connection', 'keep-alive');
        res.write('event: start\ndata: {}\n\n');
        // Keepalive: real Ally turns run 2-70 min; comment heartbeats stop
        // proxies/browsers from idle-cutting the SSE stream mid-turn.
        ka = setInterval(() => { try { res.write(': ka\n\n'); } catch { /* client gone */ } }, 15_000);
        const streamSettings = readSettings(settingsFile) as { allyProfile?: string | null };
        await allyChatStream(text, {
          onDelta: (delta) => res.write(`event: delta\ndata: ${JSON.stringify({ text: delta })}\n\n`),
          onProgress: (text) => res.write(`event: progress\ndata: ${JSON.stringify({ text })}\n\n`),
          onComplete: (result) => {
            clearInterval(ka);
            res.write(`event: complete\ndata: ${JSON.stringify(result)}\n\n`);
            res.end();
          },
          onError: (error) => {
            clearInterval(ka);
            res.write(`event: error\ndata: ${JSON.stringify({ error })}\n\n`);
            res.end();
          },
        }, { profile: streamSettings.allyProfile ?? undefined, attachments });
      } catch (e) {
        clearInterval(ka);
        res.statusCode = 500;
        res.setHeader('content-type', 'text/event-stream');
        res.setHeader('cache-control', 'no-cache');
        res.end(`event: error\ndata: ${JSON.stringify({ error: errMessage(e) })}\n\n`);
      } finally { cleanup(); res.off('close', cleanup); }
      return true;
    }

    /* backup to removable media (Hermes + EAiOS, excludes Ollama models) */
    if (path === '/api/backup/media' && req.method === 'GET') {
      try {
        const media = await detectMedia();
        json(res, 200, JSON.stringify({ media }));
      } catch (e) {
        json(res, 500, JSON.stringify({ error: errMessage(e) }));
      }
      return true;
    }
    if (path === '/api/backup' && req.method === 'POST') {
      try {
        const body = await readJsonBody(req);
        const target = String(body.target ?? '').trim();
        const job = await startBackupJob(target, {
          hermesHome: ctx.hermesHome,
          eaiosRoot: ctx.eaiosRoot,
          eaiosDataRoot: dataRoot,
          systemdUser: join(homedir(), '.config', 'systemd', 'user'),
        });
        json(res, 202, JSON.stringify({
          jobId: job.id,
          status: job.status,
          archivePath: job.archivePath,
          sources: job.sources,
        }));
      } catch (e) {
        const status = e && typeof e === 'object' && 'status' in e ? Number(e.status) : 500;
        json(res, status, JSON.stringify({ error: errMessage(e) }));
      }
      return true;
    }
    if (path === '/api/backup/status' && req.method === 'GET') {
      try {
        const jobId = url.searchParams.get('jobId') ?? '';
        const jobs = await listJobs({
          hermesHome: ctx.hermesHome,
          eaiosRoot: ctx.eaiosRoot,
          eaiosDataRoot: dataRoot,
          systemdUser: join(homedir(), '.config', 'systemd', 'user'),
        });
        const job = jobs.find((j: BackupJob) => j.id === jobId);
        if (!job) {
          json(res, 404, JSON.stringify({ error: 'job not found' }));
          return true;
        }
        const payload: Record<string, unknown> = {
          id: job.id,
          status: job.status,
          startedAt: job.startedAt,
          updatedAt: job.finishedAt ?? job.startedAt,
        };
        if (job.archivePath) payload.archivePath = job.archivePath;
        if (job.archiveSizeBytes !== undefined) {
          payload.archiveSizeBytes = job.archiveSizeBytes;
          payload.archiveSize = humanSize(job.archiveSizeBytes);
        }
        if (job.sources) payload.sources = job.sources;
        if (job.exclusions) payload.exclusions = job.exclusions;
        if (job.finishedAt) payload.finishedAt = job.finishedAt;
        if (job.warning) payload.warning = job.warning;
        if (job.error) payload.error = job.error;
        json(res, 200, JSON.stringify(payload));
      } catch (e) {
        json(res, 500, JSON.stringify({ error: errMessage(e) }));
      }
      return true;
    }

    return false;
  } catch (e) {
    json(res, 500, JSON.stringify({ error: String(e) }));
    return true;
  }
}
