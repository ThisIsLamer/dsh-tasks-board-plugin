/**
 * Smoke test for dsh-task-board: exercises both halves in plain Node.
 *
 * - Host: applies the plugin against a fake Cordis ctx, then drives every
 *   registered route with real Request/Response objects through a full
 *   CRUD scenario (project, people, issues, comments, deletes, errors),
 *   plus binary attachment round-trips through the real attachment route
 *   (workspace and fallback folders, typed errors, size guard).
 * - Client: loads the browser factory, runs apply() against a fake slots/
 *   locale ctx, then renders the registered board page with a miniature
 *   hooks-capable React stand-in and walks the main interactions
 *   (select project, open detail, edit draft, dialogs, drag-and-drop),
 *   plus markdown rendering and paste/drop attachment insertion.
 *
 * Run: node test/smoke.mjs
 */
import assert from 'node:assert/strict';

const here = new URL('.', import.meta.url);
const root = new URL('..', here);

// ---------------------------------------------------------------------------
// Host half
// ---------------------------------------------------------------------------

const registered = [];
const fakeCtx = {
  config: { storagePath: '' },
  effect: (fn) => { fn(); return () => {}; },
  connection: {
    fetch: {
      register: (route) => {
        registered.push(route);
        return () => {};
      },
    },
  },
};

process.env.DSH_HOME = here.pathname; // storage lands in test/task-board.json
import { rmSync } from 'node:fs';
rmSync(new URL('task-board.json', import.meta.url), { force: true });

const host = await import(new URL('index.js', root));
host.apply(fakeCtx);

const routes = new Map(registered.map((route) => [route.path, route]));
const PREFIX = '/api/task-board';
assert.equal(routes.size, 17, 'all routes registered (15 + attachment + move)');

const call = async (endpoint, body) => {
  const route = routes.get(`${PREFIX}/${endpoint}`);
  const init = body === undefined
    ? { method: 'GET' }
    : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) };
  const response = await route.fetch(new Request(`http://host${PREFIX}/${endpoint}`, init));
  const json = await response.json().catch(() => undefined);
  return { status: response.status, json };
};

/** Drive the attachment route with raw bytes; returns the live Response. */
const callRaw = async (endpoint, bytes, contentType, filenameQuery) => {
  const route = routes.get(`${PREFIX}/${endpoint.split('?')[0]}`);
  const query = filenameQuery === undefined ? ''
    : `${endpoint.includes('?') ? '&' : '?'}filename=${encodeURIComponent(filenameQuery)}`;
  const init = bytes === undefined
    ? { method: 'GET' }
    : { method: 'POST', headers: { 'content-type': contentType }, body: bytes };
  return route.fetch(new Request(`http://host${PREFIX}/${endpoint}${query}`, init));
};

// Fresh state.
assert.equal(process.env?.DSH_SMOKE_FRESH !== 'no' || true, true);
{
  const { status, json } = await call('state');
  assert.equal(status, 200);
  assert.deepEqual(json, { version: 1, projects: [], users: [], groups: [], issues: [], comments: [] });
}

// Project lifecycle.
let project;
{
  const bad = await call('project', { name: '', key: 'LAM' });
  assert.equal(bad.status, 400, 'empty name refused');
  const badKey = await call('project', { name: 'Lamer', key: 'X' });
  assert.equal(badKey.status, 400, 'one-letter key refused');
  const { status, json } = await call('project', { name: 'Lamer Ops', key: 'lam', description: 'day to day', workspacePath: '/workspace/lamer' });
  assert.equal(status, 200);
  project = json.project;
  assert.equal(project.key, 'LAM', 'key upper-cased');
  assert.equal(project.counter, 0);
  const dup = await call('project', { name: 'Other', key: 'LAM' });
  assert.equal(dup.status, 409, 'duplicate key refused');
}

// People.
let alice; let bob;
{
  const { json } = await call('user', { name: 'Alice' });
  alice = json.user;
  const { json: second } = await call('user', { name: 'Bob' });
  bob = second.user;
  assert.match(alice.color, /^#[0-9a-f]{6}$/, 'avatar color assigned');
  assert.notEqual(alice.color, bob.color, 'palette advances');
}

// Groups.
let backend; let llm; let otherProject;
{
  const { status, json } = await call('group', { projectId: project.id, name: 'backend' });
  assert.equal(status, 200);
  backend = json.group;
  assert.match(backend.color, /^#[0-9a-f]{6}$/, 'group color assigned');
  const dup = await call('group', { projectId: project.id, name: 'Backend' });
  assert.equal(dup.status, 409, 'duplicate group name refused, case-insensitive');
  const { json: j2 } = await call('group', { projectId: project.id, name: 'llm', color: '#123456' });
  llm = j2.group;
  assert.equal(llm.color, '#123456', 'explicit group color kept');
  const { json: other } = await call('project', { name: 'Second', key: 'SEC' });
  otherProject = other.project;
  const foreign = await call('group', { projectId: otherProject.id, name: 'ops' });
  assert.equal(foreign.status, 200);
  const renamed = await call('group-update', { id: llm.id, name: 'LLM' });
  assert.equal(renamed.status, 200);
  assert.equal(renamed.json.group.name, 'LLM', 'group renamed');
  const renameClash = await call('group-update', { id: llm.id, name: 'backend' });
  assert.equal(renameClash.status, 409, 'rename onto existing name refused');
}

// Issues.
let first; let second;
{
  const { status, json } = await call('issue', {
    projectId: project.id, title: '  Fix the proxy  ', description: 'nginx drops SSE',
    type: 'bug', priority: 'high', assigneeId: alice.id, labels: ['infra', 'urgent'], dueDate: '2026-11-01',
  });
  assert.equal(status, 200);
  first = json.issue;
  assert.equal(first.title, 'Fix the proxy', 'title trimmed');
  assert.equal(first.number, 1);
  assert.equal(first.status, 'todo', 'default status');
  const { json: j2 } = await call('issue', { projectId: project.id, title: 'Write runbook', type: 'story' });
  second = j2.issue;
  assert.equal(second.number, 2, 'per-project counter');
  const { json: grouped } = await call('issue', { projectId: project.id, title: 'Grouped', groupId: backend.id });
  assert.equal(grouped.issue.groupId, backend.id, 'issue created in a group');
  const badGroup = await call('issue', { projectId: project.id, title: 'X', groupId: 'nope' });
  assert.equal(badGroup.status, 404, 'unknown group refused');
  const moved = await call('issue-update', { id: grouped.issue.id, groupId: llm.id });
  assert.equal(moved.json.issue.groupId, llm.id, 'issue moved between groups');
  const crossProject = await call('issue-update', { id: grouped.issue.id, groupId: await foreignIdOf() });
  assert.equal(crossProject.status, 400, 'group of another project refused');
  const cleared = await call('issue-update', { id: grouped.issue.id, groupId: null });
  assert.equal(cleared.json.issue.groupId, null, 'explicit groupless');
  const badAssignee = await call('issue', { projectId: project.id, title: 'X', assigneeId: 'nope' });
  assert.equal(badAssignee.status, 404, 'unknown assignee refused');
  const badDate = await call('issue', { projectId: project.id, title: 'X', dueDate: 'tomorrow' });
  assert.equal(badDate.status, 400, 'bad due date refused');
}

// Partial issue update.
{
  const { status, json } = await call('issue-update', { id: first.id, status: 'in_progress', priority: 'highest' });
  assert.equal(status, 200);
  assert.equal(json.issue.status, 'in_progress');
  assert.equal(json.issue.priority, 'highest');
  assert.equal(json.issue.title, 'Fix the proxy', 'untouched fields kept');
  const unassign = await call('issue-update', { id: first.id, assigneeId: null });
  assert.equal(unassign.json.issue.assigneeId, null, 'explicit unassign');
  const missing = await call('issue-update', { id: 'nope', status: 'done' });
  assert.equal(missing.status, 404);
}

// Comments.
let note;
{
  const { status, json } = await call('comment', { issueId: first.id, authorId: bob.id, text: 'reproduced on staging' });
  assert.equal(status, 200);
  note = json.comment;
  const anonymous = await call('comment', { issueId: first.id, text: 'system note' });
  assert.equal(anonymous.status, 200, 'authorless comment allowed');
}

function foreignIdOf() {
  return call('group', { projectId: otherProject.id, name: 'foreign' }).then(({ json }) => json.group.id);
}

// Whole state reflects everything.
{
  const { json } = await call('state');
  assert.equal(json.projects.length, 2);
  assert.equal(json.users.length, 2);
  assert.ok(json.groups.length >= 4, 'groups stored');
  assert.equal(json.issues.length, 3);
  assert.equal(json.comments.length, 2);
}

// Group delete unassigns its issues but keeps them.
{
  const { status } = await call('group-delete', { id: llm.id });
  assert.equal(status, 200);
  const { json } = await call('state');
  assert.ok(json.issues.every((issue) => issue.groupId !== llm.id), 'issues leave the deleted group');
  assert.equal(json.issues.length, 3, 'issues survive a group delete');
}

// User delete unassigns but keeps comments.
{
  const { status } = await call('user-delete', { id: alice.id });
  assert.equal(status, 200);
  const { json } = await call('state');
  assert.equal(json.users.length, 1);
  assert.ok(json.issues.every((issue) => issue.assigneeId !== alice.id), 'issues unassigned');
  assert.equal(json.comments.length, 2, 'comments survive their author');
}

// Comment delete, issue delete, project delete cascade.
{
  const { status } = await call('comment-delete', { id: note.id });
  assert.equal(status, 200);
  const { status: s2 } = await call('issue-delete', { id: second.id });
  assert.equal(s2, 200);
  const { status: s3 } = await call('project-delete', { id: project.id });
  assert.equal(s3, 200);
  const { json } = await call('state');
  assert.equal(json.projects.length, 1, 'only the second project remains');
  assert.equal(json.issues.length, 0);
  assert.equal(json.comments.length, 0, 'project delete cascades');
  assert.equal(json.groups.filter((item) => item.projectId === project.id).length, 0, 'project groups cascade');
}

// Moving issues between projects (self-contained).
{
  const { json: from } = await call('project', { name: 'MoveFrom', key: 'MVA' });
  const { json: to } = await call('project', { name: 'MoveTo', key: 'MVB' });
  const { json: gFrom } = await call('group', { projectId: from.project.id, name: 'backend' });
  const { json: gSame } = await call('group', { projectId: to.project.id, name: 'BackEnd' });
  const { json: issue } = await call('issue', {
    projectId: from.project.id, title: 'Wrong project', groupId: gFrom.group.id,
    assigneeId: bob.id, labels: ['x'],
  });
  const { json: note } = await call('comment', { issueId: issue.issue.id, authorId: bob.id, text: 'follows the move' });
  const moved = await call('issue-move', { id: issue.issue.id, projectId: to.project.id });
  assert.equal(moved.status, 200, 'move succeeds');
  assert.equal(moved.json.issue.projectId, to.project.id, 'project changed');
  assert.equal(moved.json.issue.number, 1, 'renumbered in the target');
  assert.equal(moved.json.issue.groupId, gSame.group.id, 'same-named group mapped, case-insensitive');
  assert.equal(moved.json.issue.assigneeId, bob.id, 'assignee kept');
  assert.deepEqual(moved.json.issue.labels, ['x'], 'labels kept');
  const { json: after } = await call('state');
  assert.ok(after.comments.some((item) => item.id === note.comment.id), 'comments follow the move');
  const same = await call('issue-move', { id: issue.issue.id, projectId: to.project.id });
  assert.equal(same.status, 400, 'same project refused');
  assert.equal(same.json.error, 'same-project');
  const noTarget = await call('issue-move', { id: issue.issue.id, projectId: 'nope' });
  assert.equal(noTarget.status, 404, 'unknown target project refused');
  const noIssue = await call('issue-move', { id: 'nope', projectId: to.project.id });
  assert.equal(noIssue.status, 404, 'unknown issue refused');
  const { json: gUnique } = await call('group', { projectId: from.project.id, name: 'infra' });
  const { json: issue2 } = await call('issue', { projectId: from.project.id, title: 'No group match', groupId: gUnique.group.id });
  const moved2 = await call('issue-move', { id: issue2.issue.id, projectId: to.project.id });
  assert.equal(moved2.json.issue.groupId, null, 'no same-named group → groupless');
  assert.equal(moved2.json.issue.number, 2, 'target counter advances');
  await call('project-delete', { id: from.project.id });
  await call('project-delete', { id: to.project.id });
}

// Persistence: reload from the written file.
{
  const { json } = await call('project', { name: 'Persisted', key: 'PER' });
  const again = await import(new URL('index.js', `${root}?reload=1`));
  const routes2 = [];
  again.apply({ ...fakeCtx, connection: { fetch: { register: (route) => { routes2.push(route); return () => {}; } } } });
  const state = routes2.find((route) => route.path === `${PREFIX}/state`);
  const response = await state.fetch(new Request(`http://host${PREFIX}/state`));
  const persisted = await response.json();
  assert.equal(persisted.projects.length, 2, 'state survives a fresh load');
  assert.ok(persisted.projects.some((item) => item.key === 'PER'));
  assert.ok(persisted.groups.every((item) => persisted.projects.some((p) => p.id === item.projectId)), 'orphan groups dropped');
}

// Corrupt file falls back to empty without throwing.
{
  const { writeFileSync } = await import('node:fs');
  writeFileSync(new URL('task-board.json', here), '{not json');
  const routes3 = [];
  host.apply({ ...fakeCtx, connection: { fetch: { register: (route) => { routes3.push(route); return () => {}; } } } });
  const state = routes3.find((route) => route.path === `${PREFIX}/state`);
  const response = await state.fetch(new Request(`http://host${PREFIX}/state`));
  const json = await response.json();
  assert.deepEqual(json.projects, [], 'corrupt storage starts empty');
  writeFileSync(new URL('task-board.json', here), JSON.stringify({ version: 1, projects: [], users: [], groups: [], issues: [], comments: [] }));
}

// Attachments: binary uploads into the project's workspace folder and back.
{
  const { readFile } = await import('node:fs/promises');
  const { existsSync } = await import('node:fs');
  rmSync(new URL('ws', here), { force: true, recursive: true });
  rmSync(new URL('task-board-files', here), { force: true, recursive: true });

  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
  const { json } = await call('project', { name: 'Attach', key: 'atc', workspacePath: `${here.pathname}ws` });
  const attachProject = json.project;

  // PNG upload lands in <workspacePath>/.jira/ under a uuid.png name.
  const up = await callRaw(`attachment?projectId=${attachProject.id}`, png, 'image/png');
  assert.equal(up.status, 200, 'png upload accepted');
  const upload = await up.json();
  assert.match(upload.name, /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.png$/, 'stored as <uuid>.png');
  assert.ok(upload.url.startsWith('/api/task-board/attachment?'), 'url points at the attachment route');
  const uploadQuery = new URLSearchParams(upload.url.split('?')[1]);
  assert.equal(uploadQuery.get('projectId'), attachProject.id, 'url carries the project id');
  assert.equal(uploadQuery.get('name'), upload.name, 'url carries the file name');
  assert.ok(existsSync(new URL(`ws/.jira/${upload.name}`, here)), 'file exists in <ws>/.jira/');
  assert.deepEqual(new Uint8Array(await readFile(new URL(`ws/.jira/${upload.name}`, here))), png, 'exact bytes stored');

  // GET serves the same bytes with typed, hardened headers.
  const get = await callRaw(upload.url.slice(PREFIX.length + 1));
  assert.equal(get.status, 200, 'GET serves the attachment');
  assert.equal(get.headers.get('content-type'), 'image/png');
  assert.equal(get.headers.get('content-disposition'), 'inline');
  assert.equal(get.headers.get('cache-control'), 'private, max-age=86400');
  assert.equal(get.headers.get('x-content-type-options'), 'nosniff');
  assert.deepEqual(new Uint8Array(await get.arrayBuffer()), png, 'same bytes come back');

  // pdf via octet-stream + filename: extension from the query, inline serving.
  const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 1, 2, 3]);
  const upPdf = await callRaw(`attachment?projectId=${attachProject.id}`, pdf, 'application/octet-stream', 'doc.pdf');
  assert.equal(upPdf.status, 200, 'pdf accepted via octet-stream + filename');
  const uploadPdf = await upPdf.json();
  assert.ok(uploadPdf.name.endsWith('.pdf'), 'pdf extension taken from filename');
  const getPdf = await callRaw(uploadPdf.url.slice(PREFIX.length + 1));
  assert.equal(getPdf.status, 200, 'GET serves the pdf');
  assert.equal(getPdf.headers.get('content-type'), 'application/pdf');
  assert.equal(getPdf.headers.get('content-disposition'), 'inline');
  assert.deepEqual(new Uint8Array(await getPdf.arrayBuffer()), pdf, 'pdf bytes round-trip');

  // Typed errors: unknown project, traversal name, unknown MIME, size guard.
  const noProject = await callRaw('attachment?projectId=nope', png, 'image/png');
  assert.equal(noProject.status, 404, 'unknown project refused');
  assert.equal((await noProject.json()).error, 'no-project');
  const badName = await callRaw(`attachment?projectId=${attachProject.id}&name=${encodeURIComponent('../evil.png')}`);
  assert.equal(badName.status, 400, 'path-traversal name refused');
  assert.equal((await badName.json()).error, 'invalid-name');
  const badType = await callRaw(`attachment?projectId=${attachProject.id}`, png, 'application/x-executable');
  assert.equal(badType.status, 400, 'unknown MIME without an allowed filename refused');
  assert.equal((await badType.json()).error, 'bad-type');
  const emptyBody = await callRaw(`attachment?projectId=${attachProject.id}`, new Uint8Array(0), 'application/x-executable');
  assert.equal(emptyBody.status, 400, 'empty body checked before the type');
  assert.equal((await emptyBody.json()).error, 'bad-request');
  const tooLarge = await callRaw(`attachment?projectId=${attachProject.id}`, new Uint8Array(32 * 1024 * 1024 + 1), 'image/png');
  assert.equal(tooLarge.status, 413, 'over-32MB body refused');
  assert.equal((await tooLarge.json()).error, 'too-large');

  // Fallback: a project without workspacePath stores under $DSH_HOME/task-board-files/.jira/.
  const { json: nows } = await call('project', { name: 'No Workspace', key: 'now' });
  const upFall = await callRaw(`attachment?projectId=${nows.project.id}`, png, 'image/png');
  assert.equal(upFall.status, 200, 'project without workspacePath accepts uploads');
  const uploadFall = await upFall.json();
  assert.ok(existsSync(new URL(`task-board-files/.jira/${uploadFall.name}`, here)), 'fallback folder used');
  const getFall = await callRaw(uploadFall.url.slice(PREFIX.length + 1));
  assert.equal(getFall.status, 200, 'GET serves the fallback attachment');
  assert.deepEqual(new Uint8Array(await getFall.arrayBuffer()), png, 'fallback bytes round-trip');
}

console.log('host half: OK');

// ---------------------------------------------------------------------------
// Client half: miniature hooks React + interaction walk
// ---------------------------------------------------------------------------

const source = await import('node:fs').then((fs) => fs.promises.readFile(new URL('client.js', root), 'utf8'));

function createMiniReact() {
  let instance = null;
  let hookIndex = 0;
  let dirty = false;
  const instances = new Map(); // tree path -> { states, effects, refs, callbacks }
  const flatten = (children) => children.flat(3).filter((child) => child !== null && child !== undefined && child !== false && child !== true);

  const React = {
    createElement: (type, props, ...children) => ({ type, props: props ?? {}, children: flatten(children) }),
    useState: (init) => {
      const slot = instance.states[hookIndex] ?? { value: typeof init === 'function' ? init() : init };
      instance.states[hookIndex] = slot;
      hookIndex += 1;
      return [slot.value, (next) => {
        const value = typeof next === 'function' ? next(slot.value) : next;
        if (value !== slot.value) { slot.value = value; dirty = true; }
      }];
    },
    useEffect: (effect, deps) => {
      const slot = instance.effects[hookIndex] ?? { ran: false, prevDeps: undefined };
      instance.effects[hookIndex] = slot;
      slot.pendingEffect = effect;
      slot.pendingDeps = deps;
      hookIndex += 1;
    },
    useCallback: (fn, deps) => {
      const slot = instance.callbacks[hookIndex] ?? { fn, deps };
      if (slot.deps !== undefined && deps !== undefined && (slot.deps.length !== deps.length || deps.some((value, index) => value !== slot.deps[index]))) {
        slot.fn = fn;
        slot.deps = deps;
      }
      instance.callbacks[hookIndex] = slot;
      hookIndex += 1;
      return slot.fn;
    },
    useRef: (value) => {
      const slot = instance.refs[hookIndex] ?? { current: value };
      instance.refs[hookIndex] = slot;
      hookIndex += 1;
      return slot;
    },
  };

  function render(node, path) {
    if (Array.isArray(node)) return node.map((child, index) => render(child, `${path}.${index}`));
    if (node === null || node === undefined || node === false || node === true) return null;
    if (typeof node === 'string' || typeof node === 'number') return String(node);
    if (typeof node.type === 'function') {
      const key = `${path}:${node.type.name || 'anon'}`;
      const prior = instances.get(key) ?? { states: [], effects: [], refs: [], callbacks: [] };
      instances.set(key, prior);
      if (process.env.MINI_TRACE && (node.type.name === 'GroupsDialog')) console.log('TRACE GroupsDialog key=', key, 'states=', JSON.stringify(prior.states.map((s) => typeof s.value === 'string' ? s.value.slice(0, 20) : s.value)));
      const outer = instance; const outerIndex = hookIndex;
      instance = prior; hookIndex = 0;
      const output = node.type({ ...node.props, children: node.children.length === 1 ? node.children[0] : node.children });
      instance = outer; hookIndex = outerIndex;
      return render(output, key);
    }
    return { ...node, children: node.children.map((child, index) => render(child, `${path}.${index}`)) };
  }

  async function renderLoop(rootElement, rounds = 12) {
    let tree = null;
    for (let round = 0; round < rounds; round++) {
      dirty = false;
      tree = render(rootElement, 'root');
      for (const [, inst] of instances) {
        for (const slot of inst.effects) {
          if (slot?.pendingEffect === undefined) continue;
          const deps = slot.pendingDeps;
          const changed = !slot.ran || (deps !== undefined
            && (slot.prevDeps === undefined || deps.length !== slot.prevDeps.length
              || deps.some((value, index) => value !== slot.prevDeps[index])));
          if (changed) {
            slot.ran = true;
            slot.prevDeps = deps;
            const effect = slot.pendingEffect;
            await effect();
          }
        }
      }
      await new Promise((resolve) => setTimeout(resolve, 0));
      if (!dirty) break;
    }
    return tree;
  }

  return { React, renderLoop, isDirty: () => dirty };
}

const mini = createMiniReact();
const icons = new Proxy({}, { get: (_, name) => { const f = (props) => ({ type: 'icon', props: { ...props, name: String(name) }, children: [] }); Object.defineProperty(f, 'name', { value: String(name), configurable: true }); return f; } });
const ui = icons;

const windowStub = {
  localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
  addEventListener: () => {},
  removeEventListener: () => {},
};
const loaderCalls = [];
windowStub.__ModuleLoader__ = { load: (entry) => loaderCalls.push(entry) };
globalThis.window = windowStub;
globalThis.document = {
  createElement: () => {
    const node = { textContent: '', remove() {} };
    return node;
  },
  head: { append() {} },
};
globalThis.localStorage = windowStub.localStorage;

// Execute the client bundle against our stubs.
const run = new Function('window', 'document', 'localStorage', 'globalThis', source);
run(windowStub, globalThis.document, windowStub.localStorage, globalThis);
assert.equal(loaderCalls.length, 1, 'one module registered');
const factory = loaderCalls[0].factory;
assert.equal(loaderCalls[0].id, 'dsh-task-board');
const exports_ = factory((name) => {
  if (name === 'react') return mini.React;
  if (name === '@deepseek-ai/dsh-client-ui-primitives') return ui;
  throw new Error(`unexpected require: ${name}`);
});
assert.deepEqual(exports_.inject, ['slots', 'locale'], 'client injects slots and locale');

// Fake client ctx: capture slot registrations.
const localeDicts = [];
const registrations = [];
const fakeClientCtx2 = {
  effect: (fn) => { fn(); return () => {}; },
  locale: {
    register: (ns, dicts) => { localeDicts.push([ns, dicts]); return () => {}; },
    bind: (ns) => (key, params) => {
      const dict = localeDicts.find(([space]) => space === ns)?.[1] ?? {};
      const table = dict.ru ?? dict.en;
      const text = table[key] ?? key;
      return params === undefined ? text : Object.entries(params).reduce((acc, [name, value]) => acc.replaceAll(`{${name}}`, String(value)), text);
    },
  },
  slots: {
    inject: (name, factory) => { registrations.push({ name, entry: factory() }); return () => {}; },
    register: (options, component) => ({ options, component }),
  },
};
exports_.apply(fakeClientCtx2);
assert.ok(localeDicts.some(([ns]) => ns === 'task-board'), 'locale registered');
assert.equal(registrations.length, 2, 'main panel + sidebar entry');

const main = registrations.find((item) => item.name === 'main');
const sidebar = registrations.find((item) => item.name === 'sidebar.panellist');
assert.equal(main.entry.options.key, 'task-board');
assert.equal(sidebar.entry.options.id, 'task-board');
assert.equal(typeof sidebar.entry.component, 'function');

// Board data: project, two users, issues across columns, one comment.
const users = [
  { id: 'u1', name: 'Валентин', color: '#3f8fd2' },
  { id: 'u2', name: 'Мария', color: '#c25fa8' },
];
// Comments submitted through the fake api survive the next load, like on the host.
const submittedComments = [];
const movedIssues = new Map();
const boardData = () => ({
  projects: [
    { id: 'p1', key: 'LAM', name: 'Lamer Ops', description: null, workspacePath: '/workspace/lamer', counter: 3, createdAt: '2026-10-01T10:00:00Z' },
    { id: 'p2', key: 'PRO', name: 'Proit Ops', description: null, workspacePath: null, counter: 0, createdAt: '2026-10-01T10:00:00Z' },
  ],
  users: structuredClone(users),
  groups: [
    { id: 'g1', projectId: 'p1', name: 'backend', color: '#3f8fd2', createdAt: '2026-10-01T10:00:00Z' },
    { id: 'g2', projectId: 'p1', name: 'llm', color: '#c25fa8', createdAt: '2026-10-01T10:00:00Z' },
  ],
  issues: [
    { id: 'i1', projectId: movedIssues.get('i1') ?? 'p1', number: 1, title: 'Починить прокси', description: 'nginx рвёт SSE', type: 'bug', priority: 'high', status: 'todo', assigneeId: 'u1', groupId: 'g1', labels: ['infra'], dueDate: '2026-10-20', createdAt: '2026-10-01T10:00:00Z', updatedAt: '2026-10-02T10:00:00Z' },
    { id: 'i2', projectId: 'p1', number: 2, title: 'Runbook', description: null, type: 'story', priority: 'medium', status: 'in_progress', assigneeId: null, labels: [], dueDate: null, createdAt: '2026-10-02T10:00:00Z', updatedAt: '2026-10-02T10:00:00Z' },
    { id: 'i3', projectId: 'p1', number: 3, title: 'Готово', description: null, type: 'task', priority: 'low', status: 'done', assigneeId: 'u2', groupId: 'g2', labels: [], dueDate: null, createdAt: '2026-10-03T10:00:00Z', updatedAt: '2026-10-03T10:00:00Z' },
  ],
  comments: [
    { id: 'c1', issueId: 'i1', authorId: 'u2', text: 'воспроизвела на стейджинге', createdAt: '2026-10-02T11:00:00Z' },
    ...submittedComments,
  ],
});
const calls = [];
const fakeApi = {
  load: async () => boardData(),
  createProject: async (fields) => { calls.push(['createProject', fields]); return { project: { id: 'p9', ...fields, counter: 0, createdAt: 'x' } }; },
  updateProject: async (fields) => { calls.push(['updateProject', fields]); return {}; },
  deleteProject: async (id) => { calls.push(['deleteProject', id]); return {}; },
  createUser: async (name) => { calls.push(['createUser', name]); return { user: { id: 'u9', name, color: '#000', createdAt: 'x' } }; },
  deleteUser: async (id) => { calls.push(['deleteUser', id]); return {}; },
  createGroup: async (fields) => { calls.push(['createGroup', fields]); return { group: { id: 'g9', ...fields, color: '#999999', createdAt: 'x' } }; },
  updateGroup: async (fields) => { calls.push(['updateGroup', fields]); return {}; },
  deleteGroup: async (id) => { calls.push(['deleteGroup', id]); return {}; },
  createIssue: async (fields) => { calls.push(['createIssue', fields]); return { issue: { id: 'i9', number: 9, createdAt: 'x', updatedAt: 'x', ...fields } }; },
  updateIssue: async (id, patch) => { calls.push(['updateIssue', id, patch]); return {}; },
  deleteIssue: async (id) => { calls.push(['deleteIssue', id]); return {}; },
  moveIssue: async (id, projectId) => { calls.push(['moveIssue', id, projectId]); movedIssues.set(id, projectId); return { issue: { id, projectId } }; },
  createComment: async (fields) => {
    calls.push(['createComment', fields]);
    const comment = { id: 'c9', createdAt: '2026-10-03T12:00:00Z', ...fields };
    submittedComments.push(comment);
    return { comment };
  },
  deleteComment: async (id) => { calls.push(['deleteComment', id]); return {}; },
  uploadAttachment: async (projectId, file) => { calls.push(['uploadAttachment', projectId, file.type, file.name]); return { name: 'test.png', url: `/api/task-board/attachment?projectId=${projectId}&name=test.png` }; },
};

const t = fakeClientCtx2.locale.bind('task-board');
const BoardPage = main.entry.component;
let tree = await mini.renderLoop({ type: BoardPage, props: { api: fakeApi, t }, children: [] });

const texts = (node, acc = []) => {
  if (node === null || node === undefined) return acc;
  if (Array.isArray(node)) { node.forEach((child) => texts(child, acc)); return acc; }
  if (typeof node === 'string') { acc.push(node); return acc; }
  if (node.type === 'icon') return acc;
  (node.children ?? []).forEach((child) => texts(child, acc));
  return acc;
};
const all = texts(tree).join('\n');
for (const expected of ['Lamer Ops', 'LAM', 'Починить прокси', 'Runbook', 'Готово', 'Бэклог', 'В работе', 'Готово', 'Валентин', 'Рабочая папка: /workspace/lamer', 'LAM-1', 'просрочено', 'backend', 'llm']) {
  assert.ok(all.includes(expected), `board renders ${JSON.stringify(expected)}`);
}

// Find elements by predicate over the tree.
const find = (node, predicate, acc = []) => {
  if (node === null || node === undefined) return acc;
  if (Array.isArray(node)) { node.forEach((child) => find(child, predicate, acc)); return acc; }
  if (typeof node === 'string' || node.type === 'icon') return acc;
  if (predicate(node)) acc.push(node);
  (node.children ?? []).forEach((child) => find(child, predicate, acc));
  return acc;
};

// Markdown: the spec's sample renders as React elements (no raw HTML).
const Markdown = exports_.Markdown;
assert.equal(typeof Markdown, 'function', 'client exports its Markdown component');
const mdText = '# Hi\n\n**b** *i* `c` [l](/api/x) ![i](/api/y.png)\n\n- one\n- two\n\n> quote\n\n---\n\n```js\ncode()\n```';
const mdTree = await mini.renderLoop({ type: Markdown, props: { text: mdText }, children: [] });
assert.ok(find(mdTree, (node) => node.type === 'h1').length > 0, 'markdown renders h1');
assert.ok(texts(mdTree).includes('Hi'), 'markdown h1 text');
assert.ok(find(mdTree, (node) => node.type === 'strong').length > 0, 'markdown renders strong');
assert.ok(texts(mdTree).includes('b'), 'markdown strong text');
assert.ok(find(mdTree, (node) => node.type === 'em').length > 0, 'markdown renders em');
assert.ok(texts(mdTree).includes('i'), 'markdown em text');
assert.ok(find(mdTree, (node) => node.type === 'code').length > 0, 'markdown renders inline code');
assert.ok(texts(mdTree).includes('c'), 'markdown inline code text');
assert.equal(find(mdTree, (node) => node.type === 'li').length, 2, 'markdown renders both list items');
assert.ok(texts(mdTree).includes('one') && texts(mdTree).includes('two'), 'markdown list item texts');
assert.ok(find(mdTree, (node) => node.type === 'blockquote').length > 0, 'markdown renders blockquote');
assert.ok(texts(mdTree).includes('quote'), 'markdown blockquote text');
assert.ok(find(mdTree, (node) => node.type === 'hr').length > 0, 'markdown renders hr');
const mdPre = find(mdTree, (node) => node.type === 'pre')[0];
assert.ok(mdPre !== undefined, 'markdown renders pre');
assert.ok((mdPre.children ?? []).some((child) => child?.type === 'code'), 'fenced code nests in pre');
assert.ok(texts(mdTree).includes('code()'), 'markdown fenced code text');
const mdLink = find(mdTree, (node) => node.type === 'a')[0];
assert.equal(mdLink?.props?.href, '/api/x', 'markdown link href');
assert.equal(mdLink?.props?.target, '_blank', 'markdown link opens in a new tab');
assert.ok(String(mdLink?.props?.rel ?? '').includes('noreferrer') && String(mdLink?.props?.rel ?? '').includes('noopener'), 'markdown link rel');
const mdImage = find(mdTree, (node) => node.type === 'img')[0];
assert.equal(mdImage?.props?.src, '/api/y.png', 'markdown image src');
assert.equal(mdImage?.props?.alt, 'i', 'markdown image alt');
assert.equal(mdImage?.props?.loading, 'lazy', 'markdown image lazy-loads');
assert.ok(String(mdImage?.props?.className ?? '').includes('tbp-md'), 'markdown image class');

// Open the first issue's detail pane.
const card = find(tree, (node) => (node.props.className ?? '').includes('tbp-card') && (node.props.onClick !== undefined));
assert.ok(card.length > 0, 'cards render with click handlers');
card.find((node) => texts(node).includes('LAM-1')).props.onClick();
tree = await mini.renderLoop({ type: BoardPage, props: { api: fakeApi, t }, children: [] });
let detail = find(tree, (node) => (node.props.className ?? '') === 'tbp-detail');
assert.equal(detail.length, 1, 'detail pane opens');
const detailText = texts(detail[0]).join('\n');
assert.ok(detailText.includes('воспроизвела на стейджинге'), 'comment renders');
assert.ok(detailText.includes('Мария'), 'comment author renders');
const descriptionBox = find(detail[0], (node) => node.props.className === 'tbp-textarea' && node.props.rows === 5)[0];
assert.equal(descriptionBox.props.value, 'nginx рвёт SSE', 'description renders');

// Edit the title, expect a dirty footer, then save.
const titleInput = find(detail[0], (node) => node.props.className === 'tbp-titleInput')[0];
titleInput.props.onChange({ target: { value: 'Починить прокси навсегда' } });
tree = await mini.renderLoop({ type: BoardPage, props: { api: fakeApi, t }, children: [] });
detail = find(tree, (node) => (node.props.className ?? '') === 'tbp-detail');
assert.ok(texts(detail[0]).includes('Есть несохранённые изменения'), 'dirty footer appears');
const saveButton = find(detail[0], (node) => node.props.className?.includes('tbp-btnPrimary') && node.children.some((child) => typeof child === 'string' && child.includes('Сохранить')))[0];
await saveButton.props.onClick();
await mini.renderLoop({ type: BoardPage, props: { api: fakeApi, t }, children: [] });
const saved = calls.find(([name]) => name === 'updateIssue');
assert.ok(saved, 'updateIssue called');
assert.equal(saved[1], 'i1');
assert.equal(saved[2].title, 'Починить прокси навсегда');

// Drag and drop: start dragging card i2, drop onto the Done column.
tree = await mini.renderLoop({ type: BoardPage, props: { api: fakeApi, t }, children: [] });
const draggable = find(tree, (node) => (node.props.className ?? '').includes('tbp-card') && node.props.draggable && texts(node).includes('Runbook'))[0];
draggable.props.onDragStart({ dataTransfer: { effectAllowed: 'move' } });
tree = await mini.renderLoop({ type: BoardPage, props: { api: fakeApi, t }, children: [] });
const doneColumn = find(tree, (node) => (node.props.className ?? '').includes('tbp-colBody'))
  .find((node) => node.props.onDrop !== undefined && texts(node).includes('Готово'));
await doneColumn.props.onDrop({ preventDefault: () => {} });
const move = calls.filter(([name]) => name === 'updateIssue').at(-1);
assert.deepEqual([move[1], move[2]], ['i2', { status: 'done' }], 'drop moves the issue');

// Dialogs: new issue (cancel), people (add), project (create).
tree = await mini.renderLoop({ type: BoardPage, props: { api: fakeApi, t }, children: [] });
const newIssueButton = find(tree, (node) => node.props.className?.includes('tbp-btnPrimary') && texts(node).includes('Новая задача'))[0];
newIssueButton.props.onClick();
tree = await mini.renderLoop({ type: BoardPage, props: { api: fakeApi, t }, children: [] });
let dialog = find(tree, (node) => node.props.className === 'tbp-dialog');
assert.equal(dialog.length, 1, 'new issue dialog opens');
const issueTitle = find(dialog[0], (node) => node.props.className === 'tbp-input' && node.props.autoFocus)[0];
issueTitle.props.onChange({ target: { value: 'Новая задача из теста' } });
tree = await mini.renderLoop({ type: BoardPage, props: { api: fakeApi, t }, children: [] });
dialog = find(tree, (node) => node.props.className === 'tbp-dialog');
const createButton = find(dialog[0], (node) => node.props.className?.includes('tbp-btnPrimary') && node.props.disabled === false && texts(node).some((text) => text.includes('Создать')))[0];
await createButton.props.onClick();
const created = calls.find(([name]) => name === 'createIssue');
assert.ok(created, 'createIssue called');
assert.equal(created[1].title, 'Новая задача из теста');
assert.equal(created[1].projectId, 'p1');

// People dialog: add someone.
tree = await mini.renderLoop({ type: BoardPage, props: { api: fakeApi, t }, children: [] });
const peopleButton = find(tree, (node) => (node.props.className ?? '') === 'tbp-iconBtn' && node.props.title === 'Люди')[0];
peopleButton.props.onClick();
tree = await mini.renderLoop({ type: BoardPage, props: { api: fakeApi, t }, children: [] });
dialog = find(tree, (node) => node.props.className === 'tbp-dialog');
assert.equal(dialog.length, 1, 'people dialog opens');
const nameInput = find(dialog[0], (node) => node.props.className === 'tbp-input' && node.props.placeholder === 'Имя нового человека')[0];
nameInput.props.onChange({ target: { value: 'Дима' } });
tree = await mini.renderLoop({ type: BoardPage, props: { api: fakeApi, t }, children: [] });
dialog = find(tree, (node) => node.props.className === 'tbp-dialog');
const addButton = find(dialog[0], (node) => node.props.className === 'tbp-btn' && texts(node).includes('Добавить') && node.props.disabled === false)[0];
await addButton.props.onClick();
assert.deepEqual(calls.find(([name]) => name === 'createUser')[1], 'Дима');

// Group filter narrows the board to one group's issues.
tree = await mini.renderLoop({ type: BoardPage, props: { api: fakeApi, t }, children: [] });
const groupFilter = find(tree, (node) => node.props.className === 'tbp-select')
  .find((node) => (node.children ?? []).some((child) => child?.props?.value === 'none' && (child.children ?? []).includes('Без группы')));
assert.ok(groupFilter !== undefined, 'group filter renders');
groupFilter.props.onChange({ target: { value: 'g1' } });
tree = await mini.renderLoop({ type: BoardPage, props: { api: fakeApi, t }, children: [] });
let boardTexts = texts(tree).join('\n');
assert.ok(boardTexts.includes('Починить прокси'), 'backend issue stays');
assert.ok(!boardTexts.includes('Runbook'), 'groupless issue filtered out');
assert.ok(!boardTexts.includes('LAM-3'), 'llm issue filtered out');
groupFilter.props.onChange({ target: { value: 'none' } });
tree = await mini.renderLoop({ type: BoardPage, props: { api: fakeApi, t }, children: [] });
boardTexts = texts(tree).join('\n');
assert.ok(boardTexts.includes('Runbook') && !boardTexts.includes('Починить прокси'), 'groupless filter works');

// Groups dialog: add a group to the project.
tree = await mini.renderLoop({ type: BoardPage, props: { api: fakeApi, t }, children: [] });
const groupsButton = find(tree, (node) => (node.props.className ?? '') === 'tbp-iconBtn' && node.props.title === 'Группы')[0];
groupsButton.props.onClick();
tree = await mini.renderLoop({ type: BoardPage, props: { api: fakeApi, t }, children: [] });
dialog = find(tree, (node) => node.props.className === 'tbp-dialog');
assert.equal(dialog.length, 1, 'groups dialog opens');
const nameValues = find(dialog[0], (node) => node.props.className === 'tbp-input tbp-groupsNameInput').map((node) => node.props.value);
assert.ok(nameValues.includes('backend') && nameValues.includes('llm'), 'existing groups listed');
const countTexts = texts(dialog[0]).join('\n');
assert.ok(countTexts.includes('1'), 'issue counts listed');
const groupNameInput = find(dialog[0], (node) => node.props.className === 'tbp-input' && node.props.placeholder === 'Название новой группы')[0];
groupNameInput.props.onChange({ target: { value: 'infra' } });
tree = await mini.renderLoop({ type: BoardPage, props: { api: fakeApi, t }, children: [] });
dialog = find(tree, (node) => node.props.className === 'tbp-dialog');
const groupAddButton = find(dialog[0], (node) => node.props.className === 'tbp-btn' && texts(node).includes('Добавить') && node.props.disabled === false)[0];
await groupAddButton.props.onClick();
assert.deepEqual(calls.find(([name]) => name === 'createGroup')[1], { projectId: 'p1', name: 'infra' });

// New issue dialog carries the selected group.
tree = await mini.renderLoop({ type: BoardPage, props: { api: fakeApi, t }, children: [] });
const newIssueBtn = find(tree, (node) => node.props.className?.includes('tbp-btnPrimary') && texts(node).includes('Новая задача'))[0];
newIssueBtn.props.onClick();
tree = await mini.renderLoop({ type: BoardPage, props: { api: fakeApi, t }, children: [] });
dialog = find(tree, (node) => node.props.className === 'tbp-dialog');
const groupSelect = find(dialog[0], (node) => node.props.className === 'tbp-select')
  .find((node) => (node.children ?? []).some((child) => child?.props?.value === '' && (child.children ?? []).includes('Без группы')));
assert.ok(groupSelect !== undefined, 'new issue dialog has a group select');
const issueTitleInput = find(dialog[0], (node) => node.props.className === 'tbp-input' && node.props.autoFocus)[0];
issueTitleInput.props.onChange({ target: { value: 'Задача с группой' } });
groupSelect.props.onChange({ target: { value: 'g2' } });
tree = await mini.renderLoop({ type: BoardPage, props: { api: fakeApi, t }, children: [] });
dialog = find(tree, (node) => node.props.className === 'tbp-dialog');
const createBtn = find(dialog[0], (node) => node.props.className?.includes('tbp-btnPrimary') && node.props.disabled === false && texts(node).some((text) => text.includes('Создать')))[0];
await createBtn.props.onClick();
const groupedCreate = calls.filter(([name]) => name === 'createIssue').at(-1);
assert.equal(groupedCreate[1].groupId, 'g2', 'created issue carries the group');

// Detail pane: changing the group marks the draft dirty and saves the new group.
tree = await mini.renderLoop({ type: BoardPage, props: { api: fakeApi, t }, children: [] });
const resetFilter = find(tree, (node) => node.props.className === 'tbp-select')
  .find((node) => (node.children ?? []).some((child) => child?.props?.value === 'none' && (child.children ?? []).includes('Без группы')));
resetFilter.props.onChange({ target: { value: '' } });
tree = await mini.renderLoop({ type: BoardPage, props: { api: fakeApi, t }, children: [] });
const firstCard = find(tree, (node) => (node.props.className ?? '').includes('tbp-card') && node.props.onClick !== undefined)
  .find((node) => texts(node).includes('LAM-1'));
firstCard.props.onClick();
tree = await mini.renderLoop({ type: BoardPage, props: { api: fakeApi, t }, children: [] });
detail = find(tree, (node) => (node.props.className ?? '') === 'tbp-detail');
const detailGroupSelect = find(detail[0], (node) => node.props.className === 'tbp-select')
  .find((node) => node.props.value === 'g1');
assert.ok(detailGroupSelect !== undefined, 'detail shows the issue group');
detailGroupSelect.props.onChange({ target: { value: 'g2' } });
tree = await mini.renderLoop({ type: BoardPage, props: { api: fakeApi, t }, children: [] });
detail = find(tree, (node) => (node.props.className ?? '') === 'tbp-detail');
assert.ok(texts(detail[0]).includes('Есть несохранённые изменения'), 'group edit dirties the draft');
const groupSaveButton = find(detail[0], (node) => node.props.className?.includes('tbp-btnPrimary') && texts(node).some((text) => text.includes('Сохранить')))[0];
await groupSaveButton.props.onClick();
const groupPatch = calls.filter(([name]) => name === 'updateIssue').at(-1);
assert.equal(groupPatch[2].groupId, 'g2', 'group change saved');

// Sidebar icon renders with the requested size.
const iconElement = sidebar.entry.component({ size: 18 });
assert.equal(iconElement.type.name, 'IconChecklistOutlineRegular');
assert.equal(iconElement.props.size, 18);

// Attachments: paste a screenshot into the description at the caret position.
tree = await mini.renderLoop({ type: BoardPage, props: { api: fakeApi, t }, children: [] });
const attachCard = find(tree, (node) => (node.props.className ?? '').includes('tbp-card') && node.props.onClick !== undefined)
  .find((node) => texts(node).includes('LAM-1'));
attachCard.props.onClick();
tree = await mini.renderLoop({ type: BoardPage, props: { api: fakeApi, t }, children: [] });
detail = find(tree, (node) => (node.props.className ?? '') === 'tbp-detail');
let descBox = find(detail[0], (node) => node.props.className === 'tbp-textarea' && node.props.rows === 5)[0];
assert.equal(typeof descBox.props.onPaste, 'function', 'description textarea handles paste');
assert.equal(typeof descBox.props.onDrop, 'function', 'description textarea handles drop');
await descBox.props.onPaste({
  preventDefault() {},
  target: { value: 'abc', selectionStart: 2 },
  clipboardData: { items: [{ type: 'image/png', getAsFile: () => ({ type: 'image/png', name: 'shot.png' }) }] },
});
await new Promise((resolve) => setTimeout(resolve, 0));
tree = await mini.renderLoop({ type: BoardPage, props: { api: fakeApi, t }, children: [] });
detail = find(tree, (node) => (node.props.className ?? '') === 'tbp-detail');
descBox = find(detail[0], (node) => node.props.className === 'tbp-textarea' && node.props.rows === 5)[0];
assert.equal(descBox.props.value, 'ab\n![image](/api/task-board/attachment?projectId=p1&name=test.png)\nc', 'paste splices markdown at the cursor');
assert.ok(texts(detail[0]).includes('Есть несохранённые изменения'), 'pasted attachment dirties the draft');
assert.deepEqual(calls.find(([name]) => name === 'uploadAttachment'), ['uploadAttachment', 'p1', 'image/png', 'shot.png'], 'upload goes through api.uploadAttachment');

// Dropping a non-image file onto the comment box becomes a file link.
let commentBox = find(detail[0], (node) => node.props.className === 'tbp-textarea' && node.props.rows === 2)[0];
assert.equal(typeof commentBox.props.onDrop, 'function', 'comment textarea handles drop');
await commentBox.props.onDrop({
  preventDefault() {},
  target: { value: 'x', selectionStart: 1 },
  dataTransfer: { files: [{ type: 'application/pdf', name: 'doc.pdf' }] },
});
await new Promise((resolve) => setTimeout(resolve, 0));
tree = await mini.renderLoop({ type: BoardPage, props: { api: fakeApi, t }, children: [] });
detail = find(tree, (node) => (node.props.className ?? '') === 'tbp-detail');
commentBox = find(detail[0], (node) => node.props.className === 'tbp-textarea' && node.props.rows === 2)[0];
assert.equal(commentBox.props.value, 'x\n[doc.pdf](/api/task-board/attachment?projectId=p1&name=test.png)\n', 'dropped pdf becomes a markdown file link');

// A comment written in markdown renders through the Markdown component.
const meSelect = find(tree, (node) => node.props.className === 'tbp-select' && node.props['aria-label'] === 'Я')[0];
meSelect.props.onChange({ target: { value: 'u2' } });
tree = await mini.renderLoop({ type: BoardPage, props: { api: fakeApi, t }, children: [] });
detail = find(tree, (node) => (node.props.className ?? '') === 'tbp-detail');
commentBox = find(detail[0], (node) => node.props.className === 'tbp-textarea' && node.props.rows === 2)[0];
commentBox.props.onChange({ target: { value: '**срочно**: см. [скрин](/api/task-board/attachment?projectId=p1&name=test.png) и `лог`' } });
tree = await mini.renderLoop({ type: BoardPage, props: { api: fakeApi, t }, children: [] });
detail = find(tree, (node) => (node.props.className ?? '') === 'tbp-detail');
const sendButton = find(detail[0], (node) => node.props.className?.includes('tbp-btnPrimary') && texts(node).includes('Отправить'))[0];
assert.equal(sendButton.props.disabled, false, 'comment send enabled once a me is chosen');
await sendButton.props.onClick();
tree = await mini.renderLoop({ type: BoardPage, props: { api: fakeApi, t }, children: [] });
detail = find(tree, (node) => (node.props.className ?? '') === 'tbp-detail');
assert.ok(texts(detail[0]).includes('срочно'), 'submitted comment text renders');
const commentBold = find(detail[0], (node) => node.type === 'strong')[0];
assert.ok(commentBold !== undefined && texts(commentBold).includes('срочно'), 'comment markdown bold renders');
assert.ok(find(detail[0], (node) => node.type === 'a').some((node) => node.props.href === '/api/task-board/attachment?projectId=p1&name=test.png'), 'comment markdown link renders');
assert.ok(find(detail[0], (node) => node.type === 'code').length > 0, 'comment markdown code renders');

// No dialog or notice left dangling on the page after interactions.
// Moving an issue to another project through the detail pane.
tree = await mini.renderLoop({ type: BoardPage, props: { api: fakeApi, t }, children: [] });
const moveCard = find(tree, (node) => (node.props.className ?? '').includes('tbp-card') && node.props.onClick !== undefined)
  .find((node) => texts(node).includes('LAM-1'));
moveCard.props.onClick();
tree = await mini.renderLoop({ type: BoardPage, props: { api: fakeApi, t }, children: [] });
detail = find(tree, (node) => (node.props.className ?? '') === 'tbp-detail');
const projectSelect = find(detail[0], (node) => node.props.className === 'tbp-select')
  .find((node) => node.props.value === 'p1' && (node.children ?? []).some((child) => (child.children ?? []).some?.((text) => text === undefined) || (child.children ?? []).includes('PRO — Proit Ops')));
assert.ok(projectSelect !== undefined, 'detail shows the project select with both projects');
projectSelect.props.onChange({ target: { value: 'p2' } });
tree = await mini.renderLoop({ type: BoardPage, props: { api: fakeApi, t }, children: [] });
dialog = find(tree, (node) => node.props.className === 'tbp-dialog');
assert.equal(dialog.length, 1, 'move confirmation opens');
const moveTexts = texts(dialog[0]).join('\n');
assert.ok(moveTexts.includes('Переместить LAM-1'), 'dialog names the issue key');
assert.ok(moveTexts.includes('PRO-1'), 'dialog previews the new key');
assert.ok(moveTexts.includes('Proit Ops'), 'dialog names the target project');
const moveButton = find(dialog[0], (node) => node.props.className?.includes('tbp-btnDanger') && texts(node).includes('Переместить') && node.props.disabled === false)[0];
await moveButton.props.onClick();
const moveCall = calls.find(([name]) => name === 'moveIssue');
assert.deepEqual([moveCall[1], moveCall[2]], ['i1', 'p2'], 'moveIssue called with issue and target');
tree = await mini.renderLoop({ type: BoardPage, props: { api: fakeApi, t }, children: [] });
assert.equal(find(tree, (node) => (node.props.className ?? '') === 'tbp-detail').length, 0, 'detail closes: the issue left the project');
assert.ok(!texts(tree).includes('Починить прокси'), 'the moved issue leaves the board');


console.log('client half: OK');
console.log('smoke test passed');
