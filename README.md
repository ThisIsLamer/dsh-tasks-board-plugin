# dsh-task-board

**English** | [Русский](README.ru.md)

**A personal issue tracker inside the DeepSeek Harness Web GUI** — a **Tasks**
panel in the sidebar with a kanban board: projects with short keys, people,
per-project task groups, and issues with types, priorities, labels, due dates
and assignees. Descriptions and comments are Markdown; screenshots and files
paste straight in with <kbd>Ctrl+V</kbd> and are stored under the workspace's
`.jira/` folder.

![Task board](docs/board.png?v=2)

## Features

- **Kanban board** — five columns (Backlog, To do, In progress, Review, Done);
  drag cards between columns to change status. Every card shows its key
  (`NMB-16`), type icon, priority, group chip, labels, due date (overdue in
  red) and the assignee's avatar.
- **Projects** — as many as you like, each with a short key for issue numbers
  and an optional workspace binding (shown in the header). Issues can be
  **moved between projects** — the issue is renumbered in the target, and its
  group is kept when the target has one with the same name.
- **Task groups** — per-project groups such as `backend` or `llm` with their
  own colors; filter the board by group, assign a group to any issue.
- **People** — a small local roster; assign issues, pick the person you act
  as, and comment under your name.
- **Markdown** — descriptions and comments render a safe Markdown subset:
  headings, bold/italic, inline and fenced code, lists, quotes, links and
  images. The description editor has an **Edit / Preview** toggle.
- **Attachments, GitHub-style** — paste a screenshot with <kbd>Ctrl+V</kbd> or
  drop files onto the description or comment box: the upload starts at once
  and the Markdown link (`![image](…)` for pictures, `[report.pdf](…)` for
  files) is inserted **at the caret position**. Files live in the project's
  `<workspace>/.jira/` folder (or `$DSH_HOME/task-board-files/.jira/` when the
  project has no workspace binding), up to 32 MB each — PNG, JPEG, WebP, GIF,
  PDF, ZIP, Office documents, logs, YAML and more.
- **Search and filters** — by text, assignee (including unassigned),
  priority, type, label and group.
- **Localized** — English, Russian and Chinese; the page follows the harness
  UI locale (a Russian browser gets a Russian board).

![Issue detail with Markdown preview](docs/detail.png?v=2)

![New issue dialog](docs/new-issue.png?v=2)

![Task groups](docs/groups.png?v=2)

## Installation

The plugin installs into any **Web profile** of
[DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness).

**From the Web GUI** — open **Plugins** in the sidebar, choose
**Install** / add a bundle, and give it the repository:

```
github:ThisIsLamer/dsh-tasks-board-plugin
```

**From the CLI** — install into the `web` profile (then reload the page):

```sh
dsh plugin --profile web add github:ThisIsLamer/dsh-tasks-board-plugin
```

**From a local checkout** — after cloning:

```sh
dsh plugin --profile web add link:/path/to/dsh-tasks-board-plugin
```

After installation the **Tasks** entry appears in the sidebar (under
Automation tasks); open it and create your first project. The plugin can be
toggled on and off on the **Plugins** page at any time.

## How it works

- **Storage** — one JSON file, `$DSH_HOME/task-board.json`, written atomically
  after every change. It survives restarts and is shared by every browser
  connected to the same harness home. No data leaves the machine: all routes
  are local and authenticated like the rest of the harness API.
- **Attachments** — stored as plain files next to your work, in
  `<workspace>/.jira/`, so they stay with the project (git-ignorable with one
  line: `.jira/`). Names are UUIDs; serving is confined to that folder.
- **No runtime lock-in** — issues, comments and attachments are plain JSON and
  plain files you can read, back up or script around.

## Configuration

One optional setting (on the bundle's row in **Plugins**):

| Field | Default | Meaning |
|---|---|---|
| `storagePath` | `$DSH_HOME/task-board.json` | Absolute path of the JSON file the board is stored in |

## Development

```sh
pnpm install
pnpm test
```

The test suite starts the host half inside a real Cordis context and renders
the browser half on a miniature React — no running harness needed. Point it
at a DSH installation with `DSH_ROOT=/path/to/dsh` (default `/opt/dsh`).

- `index.js` — host half: storage, validation, and the authenticated JSON
  routes under `/api/task-board/`
- `client.js` — browser half: the sidebar panel, board, dialogs, Markdown
  renderer and paste/drop upload
- `test/` — `load.mjs` (host in real Cordis) and `smoke.mjs` (full CRUD,
  groups, moves, attachments and UI interactions)

## License

[MIT](LICENSE)
