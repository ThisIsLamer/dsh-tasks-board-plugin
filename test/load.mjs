/**
 * Load test: start the host half of dsh-task-board inside a real Cordis
 * Context, the way the DSH loader starts bundle plugin rows, and exercise
 * the registered routes end to end.
 *
 * Run: node test/load.mjs
 */
import assert from 'node:assert/strict';

/** A DSH installation to test against; override with DSH_ROOT. */
const DSH_ROOT = process.env.DSH_ROOT ?? '/opt/dsh';
const { Context } = await import(`${DSH_ROOT}/node_modules/@deepseek-ai/cordis/lib/index.js`);

const here = new URL('.', import.meta.url);
process.env.DSH_HOME = here.pathname;
import { rmSync } from 'node:fs';
rmSync(new URL('task-board.json', import.meta.url), { force: true });


const root = new Context();
const registeredRoutes = [];

// A minimal 'connection' service with the fetch registry the plugin injects.
root.provide('connection', {
  fetch: {
    register: (route) => {
      registeredRoutes.push(route);
      return () => {};
    },
  },
});

const host = await import(new URL('..', here) + 'index.js');

// This is exactly what the loader does: ctx.plugin(plugin, config).
let loadError = null;
const fiber = root.plugin(host, {});
try {
  await fiber.await();
} catch (error) {
  loadError = error;
}
assert.equal(loadError, null, `host plugin must load in real Cordis: ${loadError?.stack ?? ''}`);
assert.equal(registeredRoutes.length, 17, 'all routes registered through the real effect chain');

// The route the browser got 404 from must answer.
const state = registeredRoutes.find((route) => route.path === '/api/task-board/state');
assert.notEqual(state, undefined, '/api/task-board/state registered');

// Attachments: one route serving both verbs.
const attachment = registeredRoutes.find((route) => route.path === '/api/task-board/attachment');
assert.notEqual(attachment, undefined, '/api/task-board/attachment registered');
assert.ok(attachment.methods.includes('GET') && attachment.methods.includes('POST'),
  '/api/task-board/attachment answers GET and POST');

// Config passed through the schema: storagePath default resolves.
const response = await state.fetch(new Request('http://x/api/task-board/state'));
assert.equal(response.status, 200);
assert.deepEqual(await response.json(), { version: 1, projects: [], users: [], groups: [], issues: [], comments: [] });

// A mutation round-trip through the same registration path.
const project = registeredRoutes.find((route) => route.path === '/api/task-board/project');
const created = await project.fetch(new Request('http://x/api/task-board/project', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ name: 'Load Test', key: 'LOAD' }),
}));
assert.equal(created.status, 200);
assert.equal((await created.json()).project.key, 'LOAD');

console.log('load test passed');
