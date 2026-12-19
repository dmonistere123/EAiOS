import {MAX_PROJECT_TEXT_CHARS} from '../src/domain/uploadLimits.ts';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID, createHash } from 'node:crypto';
import { chmodSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

export type ProjectStatus = 'open'|'paused'|'closed'|'archived';
export interface ProjectRow {status:ProjectStatus;id:string;title:string;purpose:string;createdAt:string;archivedAt:string|null;taskId:string|null}
export interface SourceMatch {sourceId:string;name:string;chunkNo:number;content:string}
/** Project files, artifacts and indexed evidence stay in a single durable database. */
export class ProjectStore {
  private db: DatabaseSync;
  constructor(root: string) {
    const dir=join(root,'projects'); mkdirSync(dir,{recursive:true,mode:0o700});
    const file=join(dir,'projects.sqlite'); this.db=new DatabaseSync(file); chmodSync(file,0o600);
    this.db.exec(`PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
      CREATE TABLE IF NOT EXISTS projects (id TEXT PRIMARY KEY,title TEXT NOT NULL,purpose TEXT NOT NULL,created_at TEXT NOT NULL,archived_at TEXT);
      CREATE TABLE IF NOT EXISTS planner_links (task_id TEXT PRIMARY KEY,project_id TEXT NOT NULL REFERENCES projects(id));
      CREATE TABLE IF NOT EXISTS project_sources (id TEXT PRIMARY KEY,project_id TEXT NOT NULL REFERENCES projects(id),name TEXT NOT NULL,created_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS project_files (source_id TEXT PRIMARY KEY REFERENCES project_sources(id),data BLOB NOT NULL);
      CREATE TABLE IF NOT EXISTS project_artifacts (id TEXT PRIMARY KEY,project_id TEXT NOT NULL REFERENCES projects(id),origin TEXT NOT NULL,name TEXT NOT NULL,data BLOB NOT NULL,created_at TEXT NOT NULL,UNIQUE(project_id,origin));
      CREATE TABLE IF NOT EXISTS project_contacts (project_id TEXT NOT NULL REFERENCES projects(id),contact_id TEXT NOT NULL,body TEXT NOT NULL,PRIMARY KEY(project_id,contact_id));
      CREATE VIRTUAL TABLE IF NOT EXISTS project_chunks USING fts5(source_id UNINDEXED,project_id UNINDEXED,chunk_no UNINDEXED,content);`);
    const columns=this.db.prepare('PRAGMA table_info(projects)').all() as {name:string}[];
    if(!columns.some(c=>c.name==='status')) {
      this.db.exec("ALTER TABLE projects ADD COLUMN status TEXT NOT NULL DEFAULT 'open'; UPDATE projects SET status='archived' WHERE archived_at IS NOT NULL;");
    }
  }
  close(){this.db.close();}
  get(id:string){return this.list(true).find(p=>p.id===id);}
  list(includeArchived=false){return this.db.prepare(`SELECT p.id,p.title,p.purpose,p.status,p.created_at AS createdAt,p.archived_at AS archivedAt,l.task_id AS taskId FROM projects p LEFT JOIN planner_links l ON l.project_id=p.id ${includeArchived?'':'WHERE p.archived_at IS NULL'} ORDER BY p.created_at DESC,p.rowid DESC`).all() as unknown as ProjectRow[];}
  create(input:{title:string;purpose?:string;taskId?:string}) {
    const title=typeof input.title==='string'?input.title.trim():'';
    const purpose=typeof input.purpose==='string'?input.purpose.trim():'';
    if(!title||title.length>180||purpose.length>8000||input.taskId!==undefined&&!/^[a-zA-Z0-9_-]{1,128}$/.test(input.taskId))throw new Error('Invalid project details');
    this.db.exec('BEGIN IMMEDIATE');
    try {
      if(input.taskId){const existing=this.db.prepare('SELECT project_id FROM planner_links WHERE task_id=?').get(input.taskId) as {project_id:string}|undefined;if(existing){this.db.exec('COMMIT');return {id:existing.project_id,created:false};}}
      const id=randomUUID(),createdAt=new Date().toISOString();
      this.db.prepare('INSERT INTO projects(id,title,purpose,created_at) VALUES(?,?,?,?)').run(id,title,purpose,createdAt);
      if(input.taskId)this.db.prepare('INSERT INTO planner_links(task_id,project_id) VALUES(?,?)').run(input.taskId,id);
      this.db.exec('COMMIT'); return {id,created:true};
    } catch(e){this.db.exec('ROLLBACK');throw e;}
  }
  setArchived(id:string,archived:boolean){return this.setStatus(id,archived?'archived':'open');}
  setStatus(id:string,status:ProjectStatus){if(!['open','paused','closed','archived'].includes(status))throw new Error('Invalid project status');return Number(this.db.prepare('UPDATE projects SET status=?,archived_at=? WHERE id=?').run(status,status==='archived'?new Date().toISOString():null,id).changes)>0;}
  update(id:string,title:string,purpose:string){
    if(typeof title!=='string'||!title.trim()||title.length>180||typeof purpose!=='string'||purpose.length>8000)throw new Error('Invalid project details');
    return Number(this.db.prepare('UPDATE projects SET title=?,purpose=? WHERE id=? AND archived_at IS NULL').run(title.trim(),purpose.trim(),id).changes)>0;
  }
  sources(projectId:string){return this.db.prepare('SELECT id,name,created_at AS createdAt FROM project_sources WHERE project_id=? ORDER BY created_at DESC').all(projectId);}
  /** Persist already-extracted text under a project. Upload and extraction are separate concerns. */
  addExtractedText(projectId:string,name:string,text:string,original?:Buffer){
    if(!name.trim()||name.length>256||!text.trim()||text.length>MAX_PROJECT_TEXT_CHARS)throw new Error('Invalid source');
    const project=this.db.prepare('SELECT archived_at FROM projects WHERE id=?').get(projectId) as {archived_at:string|null}|undefined;
    if(!project||project.archived_at)throw new Error('Project unavailable');
    const digest=original?createHash('sha256').update(original).digest('hex'):null;
    if(digest){const old=this.db.prepare('SELECT s.id,f.data FROM project_sources s JOIN project_files f ON f.source_id=s.id WHERE s.project_id=? AND s.name=?').all(projectId,name) as {id:string;data:Uint8Array}[];const found=old.find(r=>createHash('sha256').update(r.data).digest('hex')===digest);if(found)return found.id;}
    const id=randomUUID();
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db.prepare('INSERT INTO project_sources(id,project_id,name,created_at) VALUES(?,?,?,?)').run(id,projectId,name,new Date().toISOString());
      if(original)this.db.prepare('INSERT INTO project_files(source_id,data) VALUES(?,?)').run(id,original);
      const insert=this.db.prepare('INSERT INTO project_chunks(source_id,project_id,chunk_no,content) VALUES(?,?,?,?)');
      for(let start=0,index=0;start<text.length;start+=1600,index++)insert.run(id,projectId,index,text.slice(start,start+1800));
      this.db.exec('COMMIT');return id;
    } catch(e){this.db.exec('ROLLBACK');throw e;}
  }
  /** Remove the original and all retrieval chunks together, scoped to an active project. */
  deleteSource(projectId:string,sourceId:string){
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const project=this.db.prepare('SELECT archived_at FROM projects WHERE id=?').get(projectId) as {archived_at:string|null}|undefined;
      if(!project||project.archived_at)throw new Error('Project unavailable');
      const source=this.db.prepare('SELECT id FROM project_sources WHERE project_id=? AND id=?').get(projectId,sourceId);
      if(!source){this.db.exec('COMMIT');return false;}
      this.db.prepare('DELETE FROM project_chunks WHERE project_id=? AND source_id=?').run(projectId,sourceId);
      this.db.prepare('DELETE FROM project_files WHERE source_id=?').run(sourceId);
      this.db.prepare('DELETE FROM project_sources WHERE project_id=? AND id=?').run(projectId,sourceId);
      this.db.exec('COMMIT');return true;
    }catch(e){this.db.exec('ROLLBACK');throw e;}
  }
  file(projectId:string,sourceId:string){return this.db.prepare('SELECT s.name,f.data FROM project_sources s JOIN project_files f ON f.source_id=s.id WHERE s.project_id=? AND s.id=?').get(projectId,sourceId) as {name:string;data:Uint8Array}|undefined;}
  /** Read the complete extracted document in bounded pages, removing indexing overlap. */
  sourceText(projectId:string,sourceId:string,offset=0,limit=12000){
    if(!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(limit)||limit<1||limit>24000)throw new Error('Invalid document range');
    const source=this.db.prepare('SELECT name FROM project_sources WHERE project_id=? AND id=?').get(projectId,sourceId) as {name:string}|undefined;
    if(!source)return undefined;
    const last=this.db.prepare('SELECT chunk_no AS chunkNo,content FROM project_chunks WHERE project_id=? AND source_id=? ORDER BY CAST(chunk_no AS INTEGER) DESC LIMIT 1').get(projectId,sourceId) as {chunkNo:number;content:string}|undefined;
    const totalChars=last?Number(last.chunkNo)*1600+last.content.length:0;
    const start=Math.min(offset,totalChars),end=Math.min(start+limit,totalChars),first=Math.floor(start/1600);
    const chunks=end>start?this.db.prepare('SELECT chunk_no AS chunkNo,content FROM project_chunks WHERE project_id=? AND source_id=? AND CAST(chunk_no AS INTEGER) BETWEEN ? AND ? ORDER BY CAST(chunk_no AS INTEGER)').all(projectId,sourceId,first,Math.floor((end-1)/1600)) as {chunkNo:number;content:string}[]:[];
    const text=chunks.map(c=>c.content.slice(0,1600)).join('').slice(start-first*1600,end-first*1600);
    return {sourceId,name:source.name,offset:start,totalChars,text,nextOffset:end<totalChars?end:null};
  }
  search(projectId:string,query:string){
    const words=query.match(/[\p{L}\p{N}]+/gu)?.slice(0,20)??[];
    if(!words.length)return [];
    const match=words.map(word=>`"${word}"`).join(' OR ');
    return this.db.prepare(`SELECT s.id AS sourceId,s.name,c.chunk_no AS chunkNo,c.content FROM project_chunks c JOIN project_sources s ON s.id=c.source_id AND s.project_id=c.project_id JOIN projects p ON p.id=s.project_id WHERE project_chunks MATCH ? AND c.project_id=? AND p.archived_at IS NULL ORDER BY bm25(project_chunks) LIMIT 8`).all(match,projectId) as unknown as SourceMatch[];
  }
  evidence(projectId:string,query:string,sourceIds:string[]=[]){
    const direct=sourceIds.flatMap(id=>this.db.prepare('SELECT s.id AS sourceId,s.name,c.chunk_no AS chunkNo,c.content FROM project_chunks c JOIN project_sources s ON s.id=c.source_id WHERE c.project_id=? AND s.project_id=? AND s.id=? ORDER BY CAST(c.chunk_no AS INTEGER) LIMIT 4').all(projectId,projectId,id)) as unknown as SourceMatch[];
    const ranked=this.search(projectId,query);
    const overview=this.db.prepare('SELECT s.id AS sourceId,s.name,c.chunk_no AS chunkNo,c.content FROM project_chunks c JOIN project_sources s ON s.id=c.source_id WHERE c.project_id=? AND s.project_id=? AND c.chunk_no=0 ORDER BY s.created_at DESC LIMIT 8').all(projectId,projectId) as unknown as SourceMatch[];
    return [...new Map([...direct,...ranked,...overview].map(v=>[v.sourceId+':'+v.chunkNo,v])).values()].slice(0,12);
  }
  hasArtifact(projectId:string,origin:string){return !!this.db.prepare('SELECT id FROM project_artifacts WHERE project_id=? AND origin=?').get(projectId,origin);}
  artifacts(projectId:string){return this.db.prepare('SELECT id,name,created_at AS createdAt FROM project_artifacts WHERE project_id=? ORDER BY created_at DESC').all(projectId);}
  artifact(projectId:string,id:string){return this.db.prepare('SELECT name,data FROM project_artifacts WHERE project_id=? AND id=?').get(projectId,id) as {name:string;data:Uint8Array}|undefined;}
  saveArtifact(projectId:string,origin:string,name:string,data:Buffer){
    if(!this.get(projectId)||!name||name.length>256||data.length>32_000_000)throw new Error('Invalid project artifact');
    const old=this.db.prepare('SELECT id FROM project_artifacts WHERE project_id=? AND origin=?').get(projectId,origin);if(old)return String(old.id);
    const id=randomUUID();this.db.prepare('INSERT INTO project_artifacts VALUES(?,?,?,?,?,?)').run(id,projectId,origin,name,data,new Date().toISOString());return id;
  }
  projectsForContact(contactId:string){return this.db.prepare('SELECT p.id,p.title,p.status,p.archived_at AS archivedAt FROM projects p JOIN project_contacts c ON c.project_id=p.id WHERE c.contact_id=? ORDER BY p.created_at DESC,p.rowid DESC').all(contactId);}
  contacts(projectId:string){return this.db.prepare('SELECT body FROM project_contacts WHERE project_id=?').all(projectId).map(r=>JSON.parse(String(r.body)) as {id:string;name:string;company:string;title:string});}
  linkContact(projectId:string,contact:{id:string;name:string;company:string;title:string},remove=false){if(remove)this.db.prepare('DELETE FROM project_contacts WHERE project_id=? AND contact_id=?').run(projectId,contact.id);else this.db.prepare('INSERT INTO project_contacts VALUES(?,?,?) ON CONFLICT(project_id,contact_id) DO UPDATE SET body=excluded.body').run(projectId,contact.id,JSON.stringify(contact));}

}
