/**
 * Host half of dsh-task-board: a durable personal issue tracker.
 *
 * Board state lives in one JSON file (default `$DSH_HOME/task-board.json`),
 * loaded once at boot and rewritten atomically (temp file + rename) after
 * every accepted mutation; uploaded attachments are plain files stored per
 * project. The browser half talks to it over authenticated Connection Fetch
 * routes, all answering JSON:
 *
 * - `GET  …/state` answers the complete board: `{ projects, users, issues, comments }`.
 * - `POST …/project` `{ name, key, description, workspacePath }` creates a project.
 * - `POST …/project-update` `{ id, name, key, description, workspacePath }` edits one.
 * - `POST …/project-delete` `{ id }` removes a project with all its issues and comments.
 * - `POST …/user` `{ name, color? }` adds a person (avatar color from a palette when omitted).
 * - `POST …/user-update` `{ id, name, color }` edits one.
 * - `POST …/user-delete` `{ id }` removes a person; their issues become unassigned and
 *    their comments keep rendering with a "deleted" author.
 * - `POST …/group` `{ projectId, name, color? }` creates a task group in a project
 *    (e.g. "backend", "llm"); names are unique per project, colors default to a palette.
 * - `POST …/group-update` `{ id, name?, color? }` edits one.
 * - `POST …/group-delete` `{ id }` removes a group; its issues become groupless.
 * - `POST …/issue` `{ projectId, title, description, type, priority, assigneeId,
 *    labels, dueDate, status, groupId }` creates an issue numbered per project (`KEY-1`, `KEY-2`, …).
 * - `POST …/issue-update` `{ id, ...changed fields }` edits one (a partial patch).
 * - `POST …/issue-move` `{ id, projectId }` moves an issue to another project: it is
 *    renumbered there (`KEY-N` of the target), keeps people, labels, dates and comments,
 *    and keeps its group when the target has one with the same name (else groupless).
 * - `POST …/issue-delete` `{ id }` removes an issue with its comments.
 * - `POST …/comment` `{ issueId, authorId, text }` comments on an issue.
 * - `POST …/comment-delete` `{ id }` removes one comment.
 * - `POST …/attachment?projectId=…&filename=…` stores the raw request body as an
 *    attachment (images and common document/archive types, up to 32 MB) under
 *    the project workspace's `.jira/` folder, or `$DSH_HOME/task-board-files/`
 *    for projects without a workspace; answers `{ name, url }`.
 * - `GET  …/attachment?projectId=…&name=…` serves one stored attachment —
 *    inline for images and pdf, as a download for the rest — behind a strict
 *    name check that also keeps the path inside the folder.
 *
 * Validation is strict but forgiving in shape: unknown fields are dropped,
 * strings are trimmed and length-capped, enums are checked, and every
 * reference (project, user, issue) must exist. A failed validation answers
 * `{ error, message }` with status 400 and a stable `error` code.
 */

import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import z from '@deepseek-ai/schemastery';

export const inject = ['connection'];

export const Config = z.object({
  storagePath: z.string().default('')
    .description('Absolute path of the JSON file storing the board. Empty means $DSH_HOME/task-board.json.'),
});

const ROUTE_PREFIX = '/api/task-board';

export const STATUSES = Object.freeze(['backlog', 'todo', 'in_progress', 'review', 'done']);
export const PRIORITIES = Object.freeze(['lowest', 'low', 'medium', 'high', 'highest']);
export const TYPES = Object.freeze(['task', 'bug', 'story', 'epic']);

const LIMITS = Object.freeze({
  name: 120,
  key: 10,
  title: 300,
  description: 50_000,
  label: 40,
  text: 8_000,
  labels: 12,
  projects: 200,
  users: 200,
  groups: 500,
  issues: 20_000,
  comments: 100_000,
});

/** Avatar colors assigned round-robin when a person is created without one. */
const PALETTE = Object.freeze([
  '#e0533d', '#e08c3a', '#c9a227', '#5a9e4b', '#3aa08c', '#3f8fd2',
  '#7a6bd2', '#c25fa8', '#d2607a', '#6b7f8c', '#8c6b4f', '#4f8c83',
]);

/** One attachment may take at most this many bytes (32 MB). */
const ATTACHMENT_MAX_BYTES = 32 * 1024 * 1024;

/** Extensions rendered inline as images by the browser half. */
const ATTACHMENT_IMAGES = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif']);

/** Every extension an upload may store; anything else answers `bad-type`. */
const ATTACHMENT_EXTS = new Set([
  'png', 'jpg', 'jpeg', 'webp', 'gif', 'pdf', 'txt', 'md', 'json', 'csv', 'log',
  'yml', 'yaml', 'zip', 'gz', 'tar', 'bz2', 'xz', '7z', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx',
]);

/** MIME types trusted to name the extension themselves. */
const ATTACHMENT_MIME_TO_EXT = new Map(Object.entries({
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'application/pdf': 'pdf',
  'text/plain': 'txt',
  'text/markdown': 'md',
  'application/json': 'json',
  'text/csv': 'csv',
  'application/zip': 'zip',
  'application/gzip': 'gz',
  'application/x-tar': 'tar',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx',
  'application/msword': 'doc',
  'application/vnd.ms-excel': 'xls',
  'application/vnd.ms-powerpoint': 'ppt',
}));

/** Extensions of a `text/plain` upload that the original filename may claim. */
const ATTACHMENT_PLAIN_ALIASES = new Set(['log', 'yml', 'yaml', 'md', 'csv', 'json']);

/** `content-type` answers per extension; the rest is `application/octet-stream`. */
const ATTACHMENT_EXT_TO_MIME = new Map(Object.entries({
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  pdf: 'application/pdf',
  txt: 'text/plain',
  log: 'text/plain',
  csv: 'text/plain',
  md: 'text/plain',
  yml: 'text/plain',
  yaml: 'text/plain',
  json: 'text/plain',
}));

/** A stored attachment name: `<uuid-ish>` + `.` + a short lowercase extension. */
const ATTACHMENT_NAME = /^[A-Za-z0-9][A-Za-z0-9-]*\.[a-z0-9]{1,8}$/;


/** A request failure the browser maps to localized text through `code`. */
class HttpError extends Error {
  constructor(status, code, message) {
    super(message ?? code);
    this.status = status;
    this.code = code;
  }
}

export function apply(ctx, config) {
  const configured = (config?.storagePath ?? '').trim();
  const file = configured !== '' ? configured : join(process.env.DSH_HOME ?? '.', 'task-board.json');
  const board = new Board(file);
  ctx.effect(() => () => board.dispose(), 'task-board: storage');

  const routes = [
    ['state', 'GET', (request) => board.state()],
    ['project', 'POST', (request) => readJson(request, (body) => board.createProject(body))],
    ['project-update', 'POST', (request) => readJson(request, (body) => board.updateProject(body))],
    ['project-delete', 'POST', (request) => readJson(request, (body) => board.deleteProject(body))],
    ['user', 'POST', (request) => readJson(request, (body) => board.createUser(body))],
    ['user-update', 'POST', (request) => readJson(request, (body) => board.updateUser(body))],
    ['user-delete', 'POST', (request) => readJson(request, (body) => board.deleteUser(body))],
    ['group', 'POST', (request) => readJson(request, (body) => board.createGroup(body))],
    ['group-update', 'POST', (request) => readJson(request, (body) => board.updateGroup(body))],
    ['group-delete', 'POST', (request) => readJson(request, (body) => board.deleteGroup(body))],
    ['issue', 'POST', (request) => readJson(request, (body) => board.createIssue(body))],
    ['issue-update', 'POST', (request) => readJson(request, (body) => board.updateIssue(body))],
    ['issue-move', 'POST', (request) => readJson(request, (body) => board.moveIssue(body))],
    ['issue-delete', 'POST', (request) => readJson(request, (body) => board.deleteIssue(body))],
    ['comment', 'POST', (request) => readJson(request, (body) => board.createComment(body))],
    ['comment-delete', 'POST', (request) => readJson(request, (body) => board.deleteComment(body))],
    ['attachment', ['GET', 'POST'], (request) => board.attachment(request)],
  ];
  for (const [endpoint, method, handle] of routes) {
    const path = `${ROUTE_PREFIX}/${endpoint}`;
    ctx.effect(() => ctx.connection.fetch.register({
      path,
      methods: Array.isArray(method) ? method : [method],
      requestBody: 'buffered',
      fetch: (request) => respond(handle, request),
    }), `task-board: ${path}`);
  }
}

/** Run one route handler, turning failures into a JSON `{ error, message }` body. */
async function respond(handle, request) {
  try {
    return await handle(request);
  } catch (error) {
    if (error instanceof HttpError) {
      return Response.json({ error: error.code, message: error.message }, { status: error.status });
    }
    console.error('task-board: request failed', error);
    return Response.json({ error: 'io', message: error instanceof Error ? error.message : String(error) }, { status: 500 });
  }
}

/** Parse a JSON request body (any shape), then hand it to `handle`. */
async function readJson(request, handle) {
  let body;
  try {
    body = await request.json();
  } catch {
    throw new HttpError(400, 'bad-request', 'the request body is not JSON');
  }
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, 'bad-request', 'the request body must be a JSON object');
  }
  return handle(body);
}

// ---------------------------------------------------------------------------
// Validation helpers
// ---------------------------------------------------------------------------

/** A trimmed, length-capped string; an absent/blank value is `undefined`. */
function text(value, max, field) {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string') throw new HttpError(400, 'invalid', `${field} must be a string`);
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed.slice(0, max);
}

/** A required non-empty string. */
function required(value, max, field) {
  const trimmed = text(value, max, field);
  if (trimmed === undefined) throw new HttpError(400, 'invalid', `${field} is required`);
  return trimmed;
}

/** A value from a fixed set, else a 400. */
function oneOf(value, allowed, field) {
  if (value === undefined || value === null || value === '') return undefined;
  if (!allowed.includes(value)) throw new HttpError(400, 'invalid', `${field} must be one of: ${allowed.join(', ')}`);
  return value;
}

/** A `YYYY-MM-DD` date string, `null`, or absent. */
function dueDate(value) {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(value))) {
    throw new HttpError(400, 'invalid', 'dueDate must be a YYYY-MM-DD date');
  }
  return value;
}

/** A label list: deduplicated, trimmed, capped. */
function labels(value) {
  if (value === undefined || value === null) return undefined;
  if (!Array.isArray(value)) throw new HttpError(400, 'invalid', 'labels must be an array');
  const out = [];
  for (const item of value) {
    if (typeof item !== 'string') throw new HttpError(400, 'invalid', 'labels must be strings');
    const label = item.trim().slice(0, LIMITS.label);
    if (label !== '' && !out.includes(label)) out.push(label);
    if (out.length >= LIMITS.labels) break;
  }
  return out;
}

/**
 * The extension one upload is stored under: from the request's MIME type when
 * it is known, else from the optional original filename's extension. A
 * `text/plain` upload with a more specific filename extension (log, yml, …)
 * keeps that extension. Anything unresolved or off the allow-list is a
 * `bad-type` 400.
 */
function attachmentExt(contentType, filename) {
  const mime = typeof contentType === 'string' ? contentType.split(';')[0].trim().toLowerCase() : '';
  const original = typeof filename === 'string' && filename.trim() !== '' ? filename.trim() : null;
  const base = original === null ? null : original.split(/[\\/]/).pop();
  const ext = base === null || !base.includes('.') ? null : base.split('.').pop().toLowerCase();
  if (mime === 'text/plain' && ext !== null && ATTACHMENT_PLAIN_ALIASES.has(ext)) return ext;
  const mapped = ATTACHMENT_MIME_TO_EXT.get(mime);
  if (mapped !== undefined) return mapped;
  if (ext !== null && ATTACHMENT_EXTS.has(ext)) return ext;
  throw new HttpError(400, 'bad-type', 'the attachment type is not allowed');
}

/** Serve headers for one stored attachment: its MIME, disposition, hardening. */
function attachmentHeaders(name) {
  const ext = name.split('.').pop();
  const inline = ATTACHMENT_IMAGES.has(ext) || ext === 'pdf';
  return {
    'content-type': ATTACHMENT_EXT_TO_MIME.get(ext) ?? 'application/octet-stream',
    'content-disposition': inline ? 'inline' : `attachment; filename="${name}"`,
    'cache-control': 'private, max-age=86400',
    'x-content-type-options': 'nosniff',
  };
}


// ---------------------------------------------------------------------------
// Storage
// ---------------------------------------------------------------------------

const emptyState = () => ({ version: 1, projects: [], users: [], groups: [], issues: [], comments: [] });

class Board {
  constructor(file) {
    this.file = file;
    this.data = emptyState();
    /** Boot read; every handler awaits it, so a slow disk cannot serve stale emptiness. */
    this.ready = this.load();
    /** Serialized saves: mutations return once their write is queued, never overlapping. */
    this.saving = Promise.resolve();
    this.saveQueued = false;
  }

  dispose() {
    // Nothing to release: writes are fire-and-forget chains that end with the process.
  }

  async load() {
    try {
      const raw = await readFile(this.file, 'utf8');
      const parsed = JSON.parse(raw);
      this.data = normalize(parsed);
      // A file written before groups existed migrates in place on first load.
      if (parsed?.groups === undefined) await this.save();
    } catch (error) {
      if (error?.code !== 'ENOENT') console.warn('task-board: could not read storage, starting empty:', error?.message ?? error);
      this.data = emptyState();
      // First run: materialize the empty board so the storage file exists from
      // the moment the plugin loads, and a failed later read is a real error.
      await this.save();
    }
  }

  /** Queue an atomic write of the current state; mutations `await` their own save. */
  save() {
    const write = this.saving.then(async () => {
      await mkdir(dirname(this.file), { recursive: true });
      const temp = `${this.file}.tmp`;
      await writeFile(temp, `${JSON.stringify(this.data, null, 2)}\n`);
      await rename(temp, this.file);
    });
    this.saving = write.catch((error) => {
      console.error('task-board: save failed', error);
    });
    return write;
  }

  // -- lookups --------------------------------------------------------------

  project(id) {
    const project = this.data.projects.find((item) => item.id === id);
    if (project === undefined) throw new HttpError(404, 'no-project', 'no such project');
    return project;
  }

  user(id) {
    const user = this.data.users.find((item) => item.id === id);
    if (user === undefined) throw new HttpError(404, 'no-user', 'no such person');
    return user;
  }

  /** One group of one project, or a 404. */
  group(id) {
    const group = this.data.groups.find((item) => item.id === id);
    if (group === undefined) throw new HttpError(404, 'no-group', 'no such group');
    return group;
  }

  /**
   * A group reference for an issue of `project`: `null`, a missing value, or a
   * group id that must belong to the same project. Returns the normalized id
   * (`null` when absent) and throws on a group of another project.
   */
  groupOf(projectId, value) {
    if (value === undefined || value === null || value === '') return null;
    if (typeof value !== 'string') throw new HttpError(400, 'invalid', 'groupId must be a string');
    const group = this.group(value);
    if (group.projectId !== projectId) throw new HttpError(400, 'invalid', 'the group belongs to another project');
    return group.id;
  }

  issue(id) {
    const issue = this.data.issues.find((item) => item.id === id);
    if (issue === undefined) throw new HttpError(404, 'no-issue', 'no such issue');
    return issue;
  }

  // -- reads ----------------------------------------------------------------

  async state() {
    await this.ready;
    return Response.json(this.data, { headers: { 'cache-control': 'no-store' } });
  }

  // -- attachments ----------------------------------------------------------

  /** One route, two verbs: serve and store share the `/attachment` path. */
  async attachment(request) {
    if (request.method === 'GET') return this.getAttachment(request);
    if (request.method === 'POST') return this.postAttachment(request);
    throw new HttpError(405, 'method-not-allowed', 'attachment answers GET or POST');
  }

  /** The folder one project's attachments live in: the workspace's `.jira/`. */
  attachmentsDir(project) {
    const bound = typeof project.workspacePath === 'string' ? project.workspacePath.trim() : '';
    const base = bound !== '' ? bound : join(process.env.DSH_HOME ?? '.', 'task-board-files');
    return join(base, '.jira');
  }

  /** Store the raw request body as `<uuid>.<ext>` and answer `{ name, url }`. */
  async postAttachment(request) {
    await this.ready;
    const query = new URL(request.url).searchParams;
    const project = this.project(required(query.get('projectId'), 100, 'projectId'));
    const bytes = await request.arrayBuffer();
    if (bytes.byteLength === 0) throw new HttpError(400, 'bad-request', 'the attachment body is empty');
    if (bytes.byteLength > ATTACHMENT_MAX_BYTES) throw new HttpError(413, 'too-large', 'the attachment is larger than 32 MB');
    const name = `${randomUUID()}.${attachmentExt(request.headers.get('content-type'), query.get('filename'))}`;
    const dir = this.attachmentsDir(project);
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, name), new Uint8Array(bytes));
    const search = new URLSearchParams({ projectId: project.id, name });
    return Response.json({ name, url: `${ROUTE_PREFIX}/attachment?${search}` });
  }

  /** Serve one stored attachment's bytes with typed, hardened headers. */
  async getAttachment(request) {
    await this.ready;
    const query = new URL(request.url).searchParams;
    const name = query.get('name');
    if (typeof name !== 'string' || !ATTACHMENT_NAME.test(name)) {
      throw new HttpError(400, 'invalid-name', 'the attachment name is invalid');
    }
    const project = this.project(required(query.get('projectId'), 100, 'projectId'));
    let bytes;
    try {
      bytes = await readFile(join(this.attachmentsDir(project), name));
    } catch (error) {
      if (error?.code === 'ENOENT') throw new HttpError(404, 'no-attachment', 'no such attachment');
      throw error;
    }
    return new Response(new Uint8Array(bytes), { headers: attachmentHeaders(name) });
  }

  // -- projects -------------------------------------------------------------

  async createProject(body) {
    await this.ready;
    if (this.data.projects.length >= LIMITS.projects) throw new HttpError(409, 'limit', 'too many projects');
    const name = required(body.name, LIMITS.name, 'name');
    const key = projectKey(body.key === undefined ? keyFromName(name) : body.key);
    if (this.data.projects.some((item) => item.key.toLowerCase() === key.toLowerCase())) {
      throw new HttpError(409, 'duplicate-key', `the key ${key} is already used`);
    }
    const project = {
      id: randomUUID(),
      key,
      name,
      description: text(body.description, LIMITS.description, 'description') ?? null,
      workspacePath: text(body.workspacePath, 2_000, 'workspacePath') ?? null,
      counter: 0,
      createdAt: new Date().toISOString(),
    };
    this.data.projects.push(project);
    await this.save();
    return Response.json({ project });
  }

  async updateProject(body) {
    await this.ready;
    const project = this.project(required(body.id, 100, 'id'));
    if (body.name !== undefined) project.name = required(body.name, LIMITS.name, 'name');
    if (body.key !== undefined) {
      const key = projectKey(body.key);
      if (this.data.projects.some((item) => item !== project && item.key.toLowerCase() === key.toLowerCase())) {
        throw new HttpError(409, 'duplicate-key', `the key ${key} is already used`);
      }
      project.key = key;
    }
    if (body.description !== undefined) project.description = text(body.description, LIMITS.description, 'description') ?? null;
    if (body.workspacePath !== undefined) project.workspacePath = text(body.workspacePath, 2_000, 'workspacePath') ?? null;
    await this.save();
    return Response.json({ project });
  }

  async deleteProject(body) {
    await this.ready;
    const project = this.project(required(body.id, 100, 'id'));
    this.data.projects = this.data.projects.filter((item) => item !== project);
    this.data.groups = this.data.groups.filter((item) => item.projectId !== project.id);
    const issueIds = new Set(this.data.issues.filter((item) => item.projectId === project.id).map((item) => item.id));
    this.data.issues = this.data.issues.filter((item) => !issueIds.has(item.id));
    this.data.comments = this.data.comments.filter((item) => !issueIds.has(item.issueId));
    await this.save();
    return Response.json({ deleted: true });
  }

  // -- people ---------------------------------------------------------------

  async createUser(body) {
    await this.ready;
    if (this.data.users.length >= LIMITS.users) throw new HttpError(409, 'limit', 'too many people');
    const name = required(body.name, LIMITS.name, 'name');
    const color = body.color === undefined || body.color === null || body.color === ''
      ? PALETTE[this.data.users.length % PALETTE.length]
      : required(body.color, 32, 'color');
    const user = { id: randomUUID(), name, color, createdAt: new Date().toISOString() };
    this.data.users.push(user);
    await this.save();
    return Response.json({ user });
  }

  async updateUser(body) {
    await this.ready;
    const user = this.user(required(body.id, 100, 'id'));
    if (body.name !== undefined) user.name = required(body.name, LIMITS.name, 'name');
    if (body.color !== undefined && body.color !== null && body.color !== '') user.color = required(body.color, 32, 'color');
    await this.save();
    return Response.json({ user });
  }

  async deleteUser(body) {
    await this.ready;
    const user = this.user(required(body.id, 100, 'id'));
    this.data.users = this.data.users.filter((item) => item !== user);
    for (const issue of this.data.issues) {
      if (issue.assigneeId === user.id) issue.assigneeId = null;
    }
    // Comments survive their author; the client renders a removed-author mark.
    await this.save();
    return Response.json({ deleted: true });
  }

  // -- groups ----------------------------------------------------------------

  async createGroup(body) {
    await this.ready;
    const project = this.project(required(body.projectId, 100, 'projectId'));
    if (this.data.groups.length >= LIMITS.groups) throw new HttpError(409, 'limit', 'too many groups');
    const name = required(body.name, LIMITS.name, 'name');
    if (this.data.groups.some((item) => item.projectId === project.id && item.name.toLowerCase() === name.toLowerCase())) {
      throw new HttpError(409, 'duplicate-group', `the project already has a group named ${name}`);
    }
    const inProject = this.data.groups.filter((item) => item.projectId === project.id).length;
    const color = body.color === undefined || body.color === null || body.color === ''
      ? PALETTE[inProject % PALETTE.length]
      : required(body.color, 32, 'color');
    const group = { id: randomUUID(), projectId: project.id, name, color, createdAt: new Date().toISOString() };
    this.data.groups.push(group);
    await this.save();
    return Response.json({ group });
  }

  async updateGroup(body) {
    await this.ready;
    const group = this.group(required(body.id, 100, 'id'));
    if (body.name !== undefined) {
      const name = required(body.name, LIMITS.name, 'name');
      if (this.data.groups.some((item) => item !== group && item.projectId === group.projectId
        && item.name.toLowerCase() === name.toLowerCase())) {
        throw new HttpError(409, 'duplicate-group', `the project already has a group named ${name}`);
      }
      group.name = name;
    }
    if (body.color !== undefined && body.color !== null && body.color !== '') group.color = required(body.color, 32, 'color');
    await this.save();
    return Response.json({ group });
  }

  async deleteGroup(body) {
    await this.ready;
    const group = this.group(required(body.id, 100, 'id'));
    this.data.groups = this.data.groups.filter((item) => item !== group);
    for (const issue of this.data.issues) {
      if (issue.groupId === group.id) issue.groupId = null;
    }
    await this.save();
    return Response.json({ deleted: true });
  }

  // -- issues ---------------------------------------------------------------

  async createIssue(body) {
    await this.ready;
    const project = this.project(required(body.projectId, 100, 'projectId'));
    if (this.data.issues.length >= LIMITS.issues) throw new HttpError(409, 'limit', 'too many issues');
    const assigneeId = body.assigneeId === null ? null : text(body.assigneeId, 100, 'assigneeId') ?? null;
    if (assigneeId !== null) this.user(assigneeId);
    const groupId = this.groupOf(project.id, body.groupId);
    project.counter += 1;
    const issue = {
      id: randomUUID(),
      projectId: project.id,
      number: project.counter,
      title: required(body.title, LIMITS.title, 'title'),
      description: text(body.description, LIMITS.description, 'description') ?? null,
      type: oneOf(body.type, TYPES, 'type') ?? 'task',
      priority: oneOf(body.priority, PRIORITIES, 'priority') ?? 'medium',
      status: oneOf(body.status, STATUSES, 'status') ?? 'todo',
      assigneeId,
      groupId,
      labels: labels(body.labels) ?? [],
      dueDate: dueDate(body.dueDate) ?? null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    this.data.issues.push(issue);
    await this.save();
    return Response.json({ issue });
  }

  async updateIssue(body) {
    await this.ready;
    const issue = this.issue(required(body.id, 100, 'id'));
    if (body.title !== undefined) issue.title = required(body.title, LIMITS.title, 'title');
    if (body.description !== undefined) issue.description = text(body.description, LIMITS.description, 'description') ?? null;
    if (body.type !== undefined) issue.type = oneOf(body.type, TYPES, 'type') ?? issue.type;
    if (body.priority !== undefined) issue.priority = oneOf(body.priority, PRIORITIES, 'priority') ?? issue.priority;
    if (body.status !== undefined) issue.status = oneOf(body.status, STATUSES, 'status') ?? issue.status;
    if (body.labels !== undefined) issue.labels = labels(body.labels) ?? [];
    if (body.dueDate !== undefined) issue.dueDate = dueDate(body.dueDate) ?? null;
    if ('assigneeId' in body) {
      const assigneeId = body.assigneeId === null ? null : text(body.assigneeId, 100, 'assigneeId') ?? null;
      if (assigneeId !== null) this.user(assigneeId);
      issue.assigneeId = assigneeId;
    }
    if ('groupId' in body) issue.groupId = this.groupOf(issue.projectId, body.groupId);
    issue.updatedAt = new Date().toISOString();
    await this.save();
    return Response.json({ issue });
  }

  /**
   * Move an issue to another project. The issue is renumbered in the target
   * (`KEY-N`, its counter), keeps its assignee, labels, dates and comments,
   * and keeps its group when the target project has one with the same name.
   * Attachments keep working: their URLs name the project they were stored
   * under, so a move never breaks the markdown image and file links.
   */
  async moveIssue(body) {
    await this.ready;
    const issue = this.issue(required(body.id, 100, 'id'));
    const target = this.project(required(body.projectId, 100, 'projectId'));
    if (target.id === issue.projectId) throw new HttpError(400, 'same-project', 'the issue is already in that project');
    const currentGroup = issue.groupId === null ? null : this.data.groups.find((item) => item.id === issue.groupId) ?? null;
    const mappedGroup = currentGroup === null ? null : this.data.groups.find((item) =>
      item.projectId === target.id && item.name.toLowerCase() === currentGroup.name.toLowerCase()) ?? null;
    issue.projectId = target.id;
    target.counter += 1;
    issue.number = target.counter;
    issue.groupId = mappedGroup?.id ?? null;
    issue.updatedAt = new Date().toISOString();
    await this.save();
    return Response.json({ issue });
  }

  async deleteIssue(body) {
    await this.ready;
    const issue = this.issue(required(body.id, 100, 'id'));
    this.data.issues = this.data.issues.filter((item) => item !== issue);
    this.data.comments = this.data.comments.filter((item) => item.issueId !== issue.id);
    await this.save();
    return Response.json({ deleted: true });
  }

  // -- comments -------------------------------------------------------------

  async createComment(body) {
    await this.ready;
    const issue = this.issue(required(body.issueId, 100, 'issueId'));
    if (this.data.comments.length >= LIMITS.comments) throw new HttpError(409, 'limit', 'too many comments');
    const authorId = text(body.authorId, 100, 'authorId');
    if (authorId !== undefined) this.user(authorId);
    const comment = {
      id: randomUUID(),
      issueId: issue.id,
      authorId: authorId ?? null,
      text: required(body.text, LIMITS.text, 'text'),
      createdAt: new Date().toISOString(),
    };
    this.data.comments.push(comment);
    issue.updatedAt = comment.createdAt;
    await this.save();
    return Response.json({ comment });
  }

  async deleteComment(body) {
    await this.ready;
    const id = required(body.id, 100, 'id');
    const comment = this.data.comments.find((item) => item.id === id);
    if (comment === undefined) throw new HttpError(404, 'no-comment', 'no such comment');
    this.data.comments = this.data.comments.filter((item) => item !== comment);
    await this.save();
    return Response.json({ deleted: true });
  }
}

// ---------------------------------------------------------------------------
// Normalization of the stored file: tolerant of older or hand-edited shapes.
// ---------------------------------------------------------------------------

function normalize(parsed) {
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return emptyState();
  const state = emptyState();
  const users = new Map();
  if (Array.isArray(parsed.users)) {
    for (const item of parsed.users.slice(0, LIMITS.users)) {
      if (item === null || typeof item !== 'object') continue;
      if (typeof item.id !== 'string' || typeof item.name !== 'string' || item.name.trim() === '') continue;
      const user = {
        id: item.id,
        name: item.name.trim().slice(0, LIMITS.name),
        color: typeof item.color === 'string' && item.color.trim() !== '' ? item.color.trim().slice(0, 32) : '#6b7f8c',
        createdAt: typeof item.createdAt === 'string' ? item.createdAt : new Date().toISOString(),
      };
      users.set(user.id, user);
      state.users.push(user);
    }
  }
  const projects = new Map();
  if (Array.isArray(parsed.projects)) {
    for (const item of parsed.projects.slice(0, LIMITS.projects)) {
      if (item === null || typeof item !== 'object') continue;
      if (typeof item.id !== 'string' || typeof item.name !== 'string' || item.name.trim() === '') continue;
      const key = typeof item.key === 'string' && item.key.trim() !== '' ? item.key.trim().toUpperCase().slice(0, LIMITS.key) : 'PRJ';
      const project = {
        id: item.id,
        key: uniqueKey(key, projects),
        name: item.name.trim().slice(0, LIMITS.name),
        description: typeof item.description === 'string' ? item.description.slice(0, LIMITS.description) : null,
        workspacePath: typeof item.workspacePath === 'string' ? item.workspacePath.slice(0, 2_000) : null,
        counter: Number.isSafeInteger(item.counter) && item.counter >= 0 ? item.counter : 0,
        createdAt: typeof item.createdAt === 'string' ? item.createdAt : new Date().toISOString(),
      };
      projects.set(project.id, project);
      state.projects.push(project);
    }
  }
  const groups = new Map();
  if (Array.isArray(parsed.groups)) {
    for (const item of parsed.groups.slice(0, LIMITS.groups)) {
      if (item === null || typeof item !== 'object') continue;
      if (typeof item.id !== 'string' || typeof item.name !== 'string' || item.name.trim() === '') continue;
      const project = projects.get(item.projectId);
      if (project === undefined) continue;
      const name = item.name.trim().slice(0, LIMITS.name);
      // A later group reusing an earlier name of the same project is dropped;
      // its issues fall back to the surviving group with that name.
      const clash = [...groups.values()].find((existing) => existing.projectId === project.id
        && existing.name.toLowerCase() === name.toLowerCase());
      if (clash !== undefined) {
        if (typeof item.id === 'string') groups.set(item.id, clash);
        continue;
      }
      const group = {
        id: item.id,
        projectId: project.id,
        name,
        color: typeof item.color === 'string' && item.color.trim() !== '' ? item.color.trim().slice(0, 32) : '#6b7f8c',
        createdAt: typeof item.createdAt === 'string' ? item.createdAt : new Date().toISOString(),
      };
      groups.set(group.id, group);
      state.groups.push(group);
    }
  }
  const issues = new Map();
  if (Array.isArray(parsed.issues)) {
    for (const item of parsed.issues.slice(0, LIMITS.issues)) {
      if (item === null || typeof item !== 'object') continue;
      if (typeof item.id !== 'string' || typeof item.title !== 'string' || item.title.trim() === '') continue;
      const project = projects.get(item.projectId);
      if (project === undefined) continue;
      const number = Number.isSafeInteger(item.number) && item.number >= 1 ? item.number : ++project.counter;
      const issue = {
        id: item.id,
        projectId: project.id,
        number: Math.max(number, project.counter === undefined ? 0 : project.counter),
        title: item.title.trim().slice(0, LIMITS.title),
        description: typeof item.description === 'string' ? item.description.slice(0, LIMITS.description) : null,
        type: TYPES.includes(item.type) ? item.type : 'task',
        priority: PRIORITIES.includes(item.priority) ? item.priority : 'medium',
        status: STATUSES.includes(item.status) ? item.status : 'todo',
        assigneeId: typeof item.assigneeId === 'string' && users.has(item.assigneeId) ? item.assigneeId : null,
        groupId: typeof item.groupId === 'string' && groups.has(item.groupId) ? groups.get(item.groupId).id : null,
        labels: Array.isArray(item.labels)
          ? item.labels.filter((label) => typeof label === 'string' && label.trim() !== '').map((label) => label.trim().slice(0, LIMITS.label)).slice(0, LIMITS.labels)
          : [],
        dueDate: typeof item.dueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item.dueDate) ? item.dueDate : null,
        createdAt: typeof item.createdAt === 'string' ? item.createdAt : new Date().toISOString(),
        updatedAt: typeof item.updatedAt === 'string' ? item.updatedAt : new Date().toISOString(),
      };
      project.counter = Math.max(project.counter, issue.number);
      issues.set(issue.id, issue);
      state.issues.push(issue);
    }
  }
  if (Array.isArray(parsed.comments)) {
    for (const item of parsed.comments.slice(0, LIMITS.comments)) {
      if (item === null || typeof item !== 'object') continue;
      if (typeof item.id !== 'string' || typeof item.text !== 'string' || item.text.trim() === '') continue;
      if (!issues.has(item.issueId)) continue;
      state.comments.push({
        id: item.id,
        issueId: item.issueId,
        authorId: typeof item.authorId === 'string' && users.has(item.authorId) ? item.authorId : null,
        text: item.text.slice(0, LIMITS.text),
        createdAt: typeof item.createdAt === 'string' ? item.createdAt : new Date().toISOString(),
      });
    }
  }
  return state;
}

/** `PRJ`, else `PRJ2`, `PRJ3`, … against names already taken. */
function uniqueKey(base, taken) {
  if (![...taken.values()].some((project) => project.key === base)) return base;
  for (let n = 2; ; n++) {
    const candidate = `${base.slice(0, LIMITS.key - String(n).length)}${n}`;
    if (![...taken.values()].some((project) => project.key === candidate)) return candidate;
  }
}

/** Validate and canonicalize a project key: 2–10 letters/digits, upper-case. */
function projectKey(value) {
  const raw = typeof value === 'string' ? value.trim().toUpperCase() : '';
  if (!/^[A-Z][A-Z0-9]{1,9}$/.test(raw)) {
    throw new HttpError(400, 'invalid-key', 'a project key is 2–10 characters: a letter then letters or digits');
  }
  return raw;
}

/** Derive a key from a project name: first letters of its words, at least 2 characters. */
function keyFromName(name) {
  const words = name.split(/[\s_-]+/).filter((word) => word !== '');
  const letters = words.map((word) => word[0]).join('');
  const base = (letters + 'X').slice(0, 3).toUpperCase().replace(/[^A-Z0-9]/g, '') || 'PRJ';
  return base.length >= 2 ? base : `${base}X`;
}
