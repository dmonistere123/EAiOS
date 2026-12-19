import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, cpSync, rmSync, existsSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { checkUpdates, getUpdateStatus, atomicJson, WEEK_MS } from '../check-updates.mjs';
import { installRelease, runCommand, assertIdle, backupPersistentData } from '../install-release.mjs';
import { generateVersion } from '../generate-version.mjs';
import { runMigrations } from '../run-migrations.mjs';

const scripts = join(dirname(fileURLToPath(import.meta.url)), '..');
const release = { id: 42, tag_name: 'v0.2.0', name: 'EAiOS 0.2.0', body: 'Release notes', draft: false, prerelease: false, published_at: '2026-09-16T12:00:00Z' };
function write(path, value) { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, value); }
function git(cwd, ...args) { return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim(); }
function temp(t) { const path = mkdtempSync(join(tmpdir(), 'eaios-release-test-')); t.after(() => rmSync(path, { recursive: true, force: true })); return path; }
function options(t, fetcher) { const dir = temp(t); return { stateDir: join(dir, 'state'), hermesHome: join(dir, 'hermes'), dataRoot: join(dir, 'data'), codeRoot: join(dir, 'data'), fetcher }; }

test('manual and weekly check discover a published release without modifying persistent data', async t => {
  let calls = 0;
  const opts = options(t, async () => { calls++; return Response.json(release); });
  write(join(opts.dataRoot, 'settings.local.json'), '{"sentinel":true}');
  await checkUpdates(opts); const info = getUpdateStatus(opts, '0.1.0');
  assert.equal(info.status, 'available'); assert.equal(info.checkIntervalDays, 7); assert.equal(calls, 1);
  assert.equal(readFileSync(join(opts.dataRoot, 'settings.local.json'), 'utf8'), '{"sentinel":true}');
  assert.equal(getUpdateStatus(opts, '0.2.0').status, 'current'); assert.equal(getUpdateStatus(opts, '0.3.0').status, 'ahead');
});
test('no release is distinguished from inaccessible repositories; failures retain previous success', async t => {
  const opts = options(t, async () => Response.json(release)); await checkUpdates(opts);
  const success = getUpdateStatus(opts, '0.1.0').lastSuccessfulCheckAt;
  opts.fetcher = async () => new Response('', { status: 403 }); await checkUpdates(opts);
  const failed = getUpdateStatus(opts, '0.1.0'); assert.equal(failed.status, 'check_failed'); assert.equal(failed.lastSuccessfulCheckAt, success);
  opts.fetcher = async url => url.endsWith('/releases/latest') ? new Response('', { status: 404 }) : Response.json({ name: 'EAiOS' });
  await checkUpdates(opts); assert.equal(getUpdateStatus(opts, '0.1.0').status, 'no_releases');
  opts.fetcher = async () => new Response('', { status: 404 }); await checkUpdates(opts); assert.equal(getUpdateStatus(opts, '0.1.0').status, 'check_failed');
});
test('drafts, prereleases and malformed versions cannot become install candidates', async t => {
  const opts = options(t, async () => Response.json(release));
  for (const patch of [{ draft: true }, { prerelease: true }, { tag_name: 'v0.2.0-beta' }, { tag_name: 'v0.02.0' }]) {
    opts.fetcher = async () => Response.json({ ...release, ...patch }); await checkUpdates(opts);
    assert.equal(getUpdateStatus(opts, '0.1.0').status, 'check_failed');
  }
});
test('concurrent checks share a request within a process', async t => {
  let calls = 0; const opts = options(t, async () => { calls++; await new Promise(resolve => setTimeout(resolve, 20)); return Response.json(release); });
  await Promise.all([checkUpdates(opts), checkUpdates(opts)]); assert.equal(calls, 1);
});

async function installFixture(t, failure = '') {
  const dir = temp(t), root = join(dir, 'repo'); mkdirSync(root);
  git(root, 'init', '--initial-branch=main'); git(root, 'config', 'user.name', 'Release Test'); git(root, 'config', 'user.email', 'release@example.invalid');
  write(join(root, '.gitignore'), 'app/dist/\napp/public/version.json\napp/.env.local\nsidecar/.env\nsidecar/data/\nsidecar/.venv/\nsettings.local.json\ndismissed.json\n');
  for (const file of ['generate-version.mjs', 'run-migrations.mjs']) cpSync(join(scripts, file), join(root, 'scripts', file));
  write(join(root, 'app/package.json'), JSON.stringify({ version: '0.1.0' }));
  write(join(root, 'release-manifest.json'), JSON.stringify({ schemaVersion: 1, version: '0.1.0', minimumNodeMajor: 24, dataRootSupported: true, migrationPolicy: 'additive' }));
  write(join(root, 'sidecar/requirements.txt'), '# test'); write(join(root, 'playbooks/owned.md'), 'Customer-authored playbook');
  write(join(root, 'scripts/install-systemd-user.sh'), '# fixture'); write(join(root, 'scripts/verify-install.sh'), '# fixture');
  git(root, 'add', '.'); git(root, 'commit', '-m', 'bootstrap'); const a = git(root, 'rev-parse', 'HEAD');
  write(join(root, 'app/package.json'), JSON.stringify({ version: '0.2.0' }));
  write(join(root, 'release-manifest.json'), JSON.stringify({ schemaVersion: 1, version: '0.2.0', minimumNodeMajor: 24, dataRootSupported: failure !== 'manifest', migrationPolicy: 'additive' }));
  write(join(root, 'playbooks/owned.md'), 'Different release defaults must not overwrite customer playbooks');
  write(join(root, 'migrations/001-additive.sql'), 'CREATE TABLE IF NOT EXISTS release_feature (id INTEGER);');
  git(root, 'add', '.'); git(root, 'commit', '-m', 'release'); const b = git(root, 'rev-parse', 'HEAD'); git(root, 'tag', 'v0.2.0');
  const remote = join(dir, 'origin.git'); git(dir, 'clone', '--bare', root, remote); git(root, 'remote', 'add', 'origin', remote); git(root, 'reset', '--hard', a);
  git(root,'tag','v0.1.0',a);
  generateVersion(root); mkdirSync(join(root, 'app/dist'), { recursive: true }); cpSync(join(root, 'app/public/version.json'), join(root, 'app/dist/version.json'));
  const sentinels = ['modules.local.json', 'settings.local.json', 'dismissed.json', 'app/.env.local', 'sidecar/.env', 'sidecar/data/podcasts/audio/saved.mp3'];
  for (const name of sentinels) write(join(root, name), `keep:${name}`);
  const hermesHome = join(dir, 'hermes'); mkdirSync(hermesHome);
  const state = new DatabaseSync(join(hermesHome, 'state.db')); state.exec("PRAGMA journal_mode=WAL; CREATE TABLE customer_records (text); INSERT INTO customer_records VALUES ('keep chat');"); state.close();
  mkdirSync(join(root, 'travel-data'));
  const travel = new DatabaseSync(join(root, 'travel-data/travel.db')); travel.exec("CREATE TABLE trips (body TEXT); INSERT INTO trips VALUES ('custom itinerary and confirmation');"); travel.close();
  mkdirSync(join(root, 'social-data'));
  writeFileSync(join(root,'social-data/accounts.json'),'[]');
  const social = new DatabaseSync(join(root, 'social-data/social.db'));
  social.exec("CREATE TABLE posts (body TEXT); INSERT INTO posts VALUES ('customer social draft and approved image reference');"); social.close();
  mkdirSync(join(hermesHome,'eaios'),{recursive:true});
  const human = new DatabaseSync(join(hermesHome,'eaios','human-delegation.db'));
  human.exec("CREATE TABLE customer_human_state (body TEXT); INSERT INTO customer_human_state VALUES ('private contacts, sender choices and approval receipts');");human.close();
  const today=new DatabaseSync(join(hermesHome,'eaios','today-state.db'));today.exec("CREATE TABLE reviews(key TEXT PRIMARY KEY, reviewed_at INTEGER);INSERT INTO reviews VALUES('work:test:1',123);");today.close();
  writeFileSync(join(hermesHome,'eaios','today-calendars.json'),'{"emails":["executive@example.com"]}');
  let activeRoot = root; const calls = [];
  const opts = { codeRoot: root, dataRoot: root, repoRoot: root, hermesHome, stateDir: join(hermesHome, 'eaios'), releasesDir: join(dir, 'releases'), fetcher: async () => Response.json(release), idleCheck: () => {},
    healthFetcher: async () => Response.json({ current: JSON.parse(readFileSync(join(activeRoot, 'app/dist/version.json'), 'utf8')) }),
    runner: async (command, args, config) => {
      calls.push({ command, args, cwd: config.cwd });
      if (command === 'git') {
        if (args.includes('get-url')) return { stdout: 'https://github.com/dmonistere123/EAiOS.git\n' };
        return runCommand(command, args, config);
      }
      if (command === 'systemctl' && args.includes('WorkingDirectory')) return {stdout:join(root,'app')+'\n'};
      if (command === 'npm' && args[0] === 'run') {
        if (failure === 'build') throw new Error('Build failure');
        const target = dirname(config.cwd); generateVersion(target); mkdirSync(join(config.cwd, 'dist')); cpSync(join(config.cwd, 'public/version.json'), join(config.cwd, 'dist/version.json'));
      }
      if (command === 'uv') {
        if (failure === 'dependencies') throw new Error('Dependency failure');
        write(join(config.cwd, '.venv/bin/python'), '# test');
      }
      if (args[0] === 'scripts/run-migrations.mjs') await runMigrations({ dbPath: join(hermesHome, 'state.db'), migrationsDir: join(config.cwd, 'migrations') });
      if (command === 'bash' && args[0].includes('install-systemd')) activeRoot = config.cwd;
      if (command === 'bash' && args[0].includes('verify-install') && failure === 'verification' && config.cwd !== root) throw new Error('Verification failure');
      return { stdout: '' };
    } };
  await checkUpdates(opts);
  return { root, a, b, opts, calls, sentinels, active: () => activeRoot };
}
for (const failure of ['', 'manifest', 'build', 'dependencies', 'verification']) {
  test(`release installation ${failure || 'success'} preserves customer files and shared data`, async t => {
    const f = await installFixture(t, failure); const result = await installRelease(42, f.opts);
    assert.equal(result.ok, !failure, result.error);
    for (const name of f.sentinels) assert.equal(readFileSync(join(f.root, name), 'utf8'), `keep:${name}`);
    assert.equal(readFileSync(join(f.root, 'playbooks/owned.md'), 'utf8'), 'Customer-authored playbook');
    assert.equal(git(f.root, 'rev-parse', 'HEAD'), f.a, 'original checkout was not changed');
    const db = new DatabaseSync(join(f.opts.hermesHome, 'state.db')); assert.equal(db.prepare('SELECT text FROM customer_records').get().text, 'keep chat'); db.close();
    const travel = new DatabaseSync(join(f.root, 'travel-data/travel.db')); assert.equal(travel.prepare('SELECT body FROM trips').get().body, 'custom itinerary and confirmation'); travel.close();
    const social = new DatabaseSync(join(f.root, 'social-data/social.db'), {readOnly:true});
    assert.equal(social.prepare('SELECT body FROM posts').get().body, 'customer social draft and approved image reference'); social.close();
    assert.equal(readFileSync(join(f.root,'social-data/accounts.json'),'utf8'),'[]');
    const human = new DatabaseSync(join(f.opts.hermesHome,'eaios','human-delegation.db'),{readOnly:true});
    assert.equal(human.prepare('SELECT body FROM customer_human_state').get().body,'private contacts, sender choices and approval receipts');human.close();
    const today=new DatabaseSync(join(f.opts.hermesHome,'eaios','today-state.db'),{readOnly:true});assert.equal(today.prepare('SELECT key FROM reviews').get().key,'work:test:1');today.close();
    if (!failure) {
      const todayBackup=new DatabaseSync(join(getUpdateStatus(f.opts,'0.2.0').install.backupDir,'today-state.db'),{readOnly:true});assert.equal(todayBackup.prepare('SELECT key FROM reviews').get().key,'work:test:1');todayBackup.close();
      assert.equal(readFileSync(join(getUpdateStatus(f.opts,'0.2.0').install.backupDir,'today-calendars.json'),'utf8'),'{"emails":["executive@example.com"]}');
      const humanBackup=new DatabaseSync(join(getUpdateStatus(f.opts,'0.2.0').install.backupDir,'human-delegation.db'),{readOnly:true});
      assert.equal(humanBackup.prepare('SELECT body FROM customer_human_state').get().body,'private contacts, sender choices and approval receipts');humanBackup.close();
      assert.equal(readFileSync(join(getUpdateStatus(f.opts,'0.2.0').install.backupDir,'social-accounts.json'),'utf8'),'[]');
      const socialBackup = new DatabaseSync(join(getUpdateStatus(f.opts, '0.2.0').install.backupDir, 'social.db'), {readOnly:true});
      assert.equal(socialBackup.prepare('SELECT body FROM posts').get().body, 'customer social draft and approved image reference'); socialBackup.close();
    }
    if (failure === 'verification') { assert.equal(f.active(), f.root); assert.equal(getUpdateStatus(f.opts, '0.1.0').install.recovered, true); }
    else if (failure) assert.equal(f.calls.some(call => call.command === 'systemctl'), false);
    else { assert.notEqual(f.active(), f.root); assert.equal(getUpdateStatus(f.opts, '0.2.0').status, 'current'); assert.ok(readdirSync(join(f.opts.stateDir, 'release-backups')).length); const backupDir = getUpdateStatus(f.opts, '0.2.0').install.backupDir; const backup = new DatabaseSync(join(backupDir, 'travel.db'), {readOnly:true}); assert.equal(backup.prepare('SELECT body FROM trips').get().body, 'custom itinerary and confirmation'); backup.close(); }
  });
}
test('expired checks and changed release identities cannot install', async t => {
  const f = await installFixture(t); const path = join(f.opts.stateDir, 'update-check.json');
  const state = JSON.parse(readFileSync(path, 'utf8')); state.lastSuccessfulCheckAt = new Date(Date.now() - WEEK_MS - 1000).toISOString(); atomicJson(path, state);
  assert.equal((await installRelease(42, f.opts)).ok, false); assert.equal(f.calls.length, 0);
  await checkUpdates(f.opts); assert.equal((await installRelease(99, f.opts)).ok, false); assert.equal(f.calls.length, 0);
});
test('active delegated or podcast work blocks activation', t => {
  const dir = temp(t), opts = { hermesHome: join(dir, 'hermes'), dataRoot: join(dir, 'data') }; mkdirSync(opts.hermesHome);
  const db = new DatabaseSync(join(opts.hermesHome, 'kanban.db')); db.exec("CREATE TABLE tasks (status); INSERT INTO tasks VALUES ('running');"); db.close();
  assert.throws(() => assertIdle(opts), /active/);
});

test('active promo rendering blocks updates until the job is finished', t => {
  const dir = temp(t), opts = { hermesHome: join(dir, 'hermes'), dataRoot: join(dir, 'data') };
  mkdirSync(join(opts.dataRoot, 'podcast-promos'), {recursive:true});
  const db = new DatabaseSync(join(opts.dataRoot, 'podcast-promos', 'jobs.db'));
  db.exec("CREATE TABLE jobs (status); INSERT INTO jobs VALUES ('queued');");
  assert.throws(() => assertIdle(opts), /active/);
  db.exec("UPDATE jobs SET status='running'");
  assert.throws(() => assertIdle(opts), /active/);
  db.exec("UPDATE jobs SET status='ready'");
  assert.doesNotThrow(() => assertIdle(opts));db.close();
});

test('installation enables a weekly timer without enabling or starting the check service directly', async t => {
  const dir = temp(t), root = join(dir, 'code'), home = join(dir, 'home'), bin = join(dir, 'bin');
  cpSync(join(scripts, 'install-systemd-user.sh'), join(root, 'scripts/install-systemd-user.sh'));
  cpSync(join(scripts, '..', 'install/systemd'), join(root, 'install/systemd'), { recursive: true });
  cpSync(join(scripts, 'check-updates.mjs'), join(root, 'scripts/check-updates.mjs'));
  write(join(root, 'sidecar/.venv/bin/python'), '#!/bin/sh\nexit 0');
  const { chmodSync } = await import('node:fs'); chmodSync(join(root, 'sidecar/.venv/bin/python'), 0o755);
  const log = join(dir, 'calls');
  write(join(bin, 'systemctl'), '#!/bin/sh\necho "$*" >> "$CALL_LOG"\n'); chmodSync(join(bin, 'systemctl'), 0o755);
  write(join(bin, 'loginctl'), '#!/bin/sh\necho yes\n'); chmodSync(join(bin, 'loginctl'), 0o755);
  await runCommand('bash', ['scripts/install-systemd-user.sh', '--start'], { cwd: root, env: { ...process.env, HOME: home, PATH: `${bin}:${process.env.PATH}`, CALL_LOG: log, EAIOS_DATA_ROOT: join(dir, 'customer-data'), EAIOS_REPO_ROOT: join(dir, 'repo'), HERMES_HOME: join(dir, 'hermes') } });
  const calls = readFileSync(log, 'utf8'); assert.match(calls, /enable --now eaios-update-check.timer/);
  assert.doesNotMatch(calls, /(?:enable|restart) eaios-update-check.service/);
  const units = join(home, '.config/systemd/user');
  assert.match(readFileSync(join(units, 'eaios-update-check.timer'), 'utf8'), /OnCalendar=weekly/);
  assert.match(readFileSync(join(units, 'eaios-update-check.timer'), 'utf8'), /Persistent=true/);
  const service = readFileSync(join(units, 'eaios-update-check.service'), 'utf8');
  assert.doesNotMatch(service, /install-release|@[A-Z_]+@/); assert.ok(service.includes(join(dir, 'customer-data')));
});

test('fresh installer configures the existing orchestrator without creating agents', () => {
  const installer = readFileSync(join(scripts, '..', 'install/install.sh'), 'utf8');
  assert.match(installer, /Orchestrator name \[Ally\]/);
  assert.match(installer, /VITE_AGENT_NAME=\$AGENT_NAME_ENV/);
  assert.match(installer, /VITE_EXECUTIVE_NAME=\$EXECUTIVE_NAME_ENV/);
  assert.match(installer, /VITE_TELEGRAM_HOME_DELIVERY=\$EAIOS_TELEGRAM_HOME_DELIVERY/);
  assert.doesNotMatch(installer, /profiles\.create|hermes\s+(?:profile|agent)\s+(?:create|add)/);
  assert.doesNotMatch(installer, /telegram:-1004268167166/);
});


test('release backup preserves optional ERM contacts and notes including WAL data', async t => {
  const dir=temp(t),dataRoot=join(dir,'data'),hermesHome=join(dir,'hermes'),backupDir=join(dir,'backup');
  mkdirSync(join(dataRoot,'erm-data'),{recursive:true});
  const db=new DatabaseSync(join(dataRoot,'erm-data','erm.db'));
  try {
    db.exec("PRAGMA journal_mode=WAL; CREATE TABLE erm_contacts(id TEXT, body TEXT); CREATE TABLE erm_notes(id TEXT, body TEXT); INSERT INTO erm_contacts VALUES('customer','full contact'); INSERT INTO erm_notes VALUES('note','lengthy private notes');");
    await backupPersistentData({dataRoot,hermesHome},backupDir);
    const saved=new DatabaseSync(join(backupDir,'erm.db'),{readOnly:true});
    try {assert.equal(saved.prepare('SELECT body FROM erm_contacts').get().body,'full contact');assert.equal(saved.prepare('SELECT body FROM erm_notes').get().body,'lengthy private notes');}finally{saved.close();}
  }finally{db.close();}
});

test('ERM provider work defers updates but expired leases and queued work do not block recovery', t => {
 const dir=temp(t),opts={dataRoot:join(dir,'data'),hermesHome:join(dir,'hermes')};
 mkdirSync(join(opts.dataRoot,'erm-data'),{recursive:true});
 const db=new DatabaseSync(join(opts.dataRoot,'erm-data','erm.db'));
 try {
  db.exec('CREATE TABLE erm_jobs(state TEXT,lease_until INTEGER)');
  db.prepare('INSERT INTO erm_jobs VALUES(?,?)').run('running',Date.now()+120000);
  assert.throws(()=>assertIdle(opts),/E-CRM review is active/);
  db.exec('UPDATE erm_jobs SET lease_until=0');assert.doesNotThrow(()=>assertIdle(opts));
  db.exec("UPDATE erm_jobs SET state='queued'");assert.doesNotThrow(()=>assertIdle(opts));
 } finally {db.close();}
});

for (const failure of ['', 'verification', 'customized']) {
  test(`local update bundle: ${failure||'success'} preserves archived DCR and existing box data`,async t=>{
    const f=await installFixture(t,failure);
    const {opts}=f;
    const bundle=join(dirname(f.root),'update.bundle');
    git(f.root,'tag','-f','-a','v0.2.0',f.b,'-m','Annotated release');
    git(f.root,'bundle','create',bundle,'refs/tags/v0.2.0');
    if(failure==='customized')write(join(f.root,'moxie-contact-sync.local.json'),'{}');
    write(join(opts.dataRoot,'dcr.local.json'),'{"synthetic":true}');
    const path=join(opts.hermesHome,'eaios','dcr','kanban.db');
    mkdirSync(dirname(path),{recursive:true});
    using db=new DatabaseSync(path);
    db.exec("PRAGMA journal_mode=WAL; CREATE TABLE dcr_records (body TEXT); INSERT INTO dcr_records VALUES ('archived relationship'); CREATE TABLE dcr_findings (body TEXT); INSERT INTO dcr_findings VALUES ('dismissed finding');");
    const result=await installRelease('local:v0.2.0',{...opts,localBundle:bundle,localTag:'v0.2.0',localSha:f.b});
    assert.equal(result.ok,!failure,result.error);
    assert.equal(db.prepare('SELECT body FROM dcr_records').get().body,'archived relationship');
    assert.equal(db.prepare('SELECT body FROM dcr_findings').get().body,'dismissed finding');
    assert.equal(readFileSync(join(opts.dataRoot,'dcr.local.json'),'utf8'),'{"synthetic":true}');
    assert.equal(git(f.root,'rev-parse','HEAD'),f.a);
    const status=JSON.parse(readFileSync(join(opts.stateDir,'install-status.json'),'utf8'));
    if(failure==='verification'){assert.equal(f.active(),f.root);assert.equal(status.recovered,true);}
    if(failure==='customized'){assert.match(result.error,/customized instance/i);assert.equal(f.calls.some(c=>c.args.includes('restart')),false);}
    if(!failure){
      assert.notEqual(f.active(),f.root);using backup=new DatabaseSync(join(status.backupDir,'dcr.db'),{readOnly:true});
      assert.equal(backup.prepare('SELECT body FROM dcr_findings').get().body,'dismissed finding');
    }
  });
}

test('release backup includes Planner journal and attachment bytes from WAL', async t => {
 const dir=temp(t),dataRoot=join(dir,'data'),hermesHome=join(dir,'hermes'),backupDir=join(dir,'backup');
 mkdirSync(join(dataRoot,'planner-data'),{recursive:true});
 const db=new DatabaseSync(join(dataRoot,'planner-data','planner.db'));
 try {
  db.exec("PRAGMA journal_mode=WAL; CREATE TABLE journals(body TEXT); CREATE TABLE files(bytes BLOB);");
  db.prepare('INSERT INTO journals VALUES(?)').run('Private saved journal');
  db.prepare('INSERT INTO files VALUES(?)').run(Buffer.from('Attachment bytes'));
  await backupPersistentData({dataRoot,hermesHome},backupDir);
  const saved=new DatabaseSync(join(backupDir,'planner.db'),{readOnly:true});
  try {assert.equal(saved.prepare('SELECT body FROM journals').get().body,'Private saved journal');assert.equal(Buffer.from(saved.prepare('SELECT bytes FROM files').get().bytes).toString(),'Attachment bytes');}finally{saved.close();}
 } finally {db.close();}
});

test('release backups include project documents and receipts and block active project requests', async t => {
 const dir=temp(t),dataRoot=join(dir,'data'),hermesHome=join(dir,'hermes'),backupDir=join(dir,'backup');
 const projects=join(dataRoot,'projects');mkdirSync(join(projects,'assistant-requests'),{recursive:true});
 const knowledge=new DatabaseSync(join(projects,'projects.sqlite'));
 const requests=new DatabaseSync(join(projects,'assistant-requests','requests.sqlite'));
 try {
  knowledge.exec("PRAGMA journal_mode=WAL; CREATE TABLE files(data TEXT); INSERT INTO files VALUES('document');");
  requests.exec("PRAGMA journal_mode=WAL; CREATE TABLE requests(data TEXT); INSERT INTO requests VALUES('{\"state\":\"running\"}');");
  assert.throws(()=>assertIdle({dataRoot,hermesHome}),/active/);
  requests.exec("UPDATE requests SET data='{\"state\":\"completed\"}'");assert.doesNotThrow(()=>assertIdle({dataRoot,hermesHome}));
  await backupPersistentData({dataRoot,hermesHome},backupDir);
  const saved=new DatabaseSync(join(backupDir,'projects','projects.sqlite'),{readOnly:true});
  const receipts=new DatabaseSync(join(backupDir,'projects','assistant-requests','requests.sqlite'),{readOnly:true});
  try {assert.equal(saved.prepare('SELECT data FROM files').get().data,'document');assert.match(receipts.prepare('SELECT data FROM requests').get().data,/completed/);}finally{saved.close();receipts.close();}
 } finally {knowledge.close();requests.close();}
});

test('recording audio, transcripts and replies are backed up online with WAL state and private access settings', async t => {
  const dir=temp(t),opts={hermesHome:join(dir,'hermes'),dataRoot:join(dir,'data')},destination=join(dir,'backup');
  mkdirSync(join(opts.dataRoot,'recordings'),{recursive:true});mkdirSync(opts.hermesHome);
  const file=join(opts.dataRoot,'recordings','recordings.sqlite'),db=new DatabaseSync(file);
  db.exec("PRAGMA journal_mode=WAL;CREATE TABLE recordings(body TEXT);INSERT INTO recordings VALUES ('reviewed transcript');CREATE TABLE chunks(bytes BLOB);INSERT INTO chunks VALUES (X'010203');CREATE TABLE replies(response TEXT);INSERT INTO replies VALUES ('meeting summary');");
  writeFileSync(join(opts.dataRoot,'recordings.local.json'),JSON.stringify({origin:'https://owner.example.ts.net',ownerLogin:'owner@example.com'}),{mode:0o600});
  await backupPersistentData(opts,destination);db.close();
  const saved=new DatabaseSync(join(destination,'recordings.sqlite'),{readOnly:true});
  assert.equal(saved.prepare('SELECT body FROM recordings').get().body,'reviewed transcript');assert.equal(saved.prepare('SELECT length(bytes) AS n FROM chunks').get().n,3);assert.equal(saved.prepare('SELECT response FROM replies').get().response,'meeting summary');saved.close();
  assert.ok(readFileSync(join(destination,'recordings.local.json'),'utf8').includes('owner@example.com'));
});
test('uploads, transcription and meeting analysis block updates until their durable work is finished', t => {
  const dir=temp(t),opts={hermesHome:join(dir,'hermes'),dataRoot:join(dir,'data')};mkdirSync(join(opts.dataRoot,'recordings'),{recursive:true});
  const db=new DatabaseSync(join(opts.dataRoot,'recordings','recordings.sqlite'));db.exec('CREATE TABLE recordings(body TEXT);CREATE TABLE replies(state TEXT)');
  for(const state of ['uploading','queued','transcribing']){db.prepare('INSERT INTO recordings VALUES(?)').run(JSON.stringify({state}));assert.throws(()=>assertIdle(opts),/active/);db.exec('DELETE FROM recordings');}
  for(const state of ['queued','sending']){db.prepare('INSERT INTO replies VALUES(?)').run(state);assert.throws(()=>assertIdle(opts),/active/);db.exec('DELETE FROM replies');}
  db.exec("INSERT INTO replies VALUES('completed')");db.prepare('INSERT INTO recordings VALUES(?)').run(JSON.stringify({state:'ready'}));assert.doesNotThrow(()=>assertIdle(opts));db.close();
});
test('recording enrollment validates private origins and preserves an existing owner and identity', async t => {
  const {configureRecordings}=await import('../configure-recordings.mjs');const root=temp(t);
  assert.throws(()=>configureRecordings(root,'http://public.example','owner@example.com'),/HTTPS/);
  assert.equal(configureRecordings(root,'https://box.example.ts.net','owner@example.com'),true);
  const before=readFileSync(join(root,'recordings.local.json'),'utf8');assert.equal(configureRecordings(root,'https://other.example.ts.net','other@example.com'),false);assert.equal(readFileSync(join(root,'recordings.local.json'),'utf8'),before);
});
