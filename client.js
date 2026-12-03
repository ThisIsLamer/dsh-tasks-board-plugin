/**
 * Browser half of dsh-task-board.
 *
 * Contributes one sidebar panel ("Tasks") and one main page: a per-project
 * kanban board with draggable issue cards, a detail pane for editing an
 * issue and its comments, and dialogs for creating issues, managing
 * projects (each optionally bound to a workspace path) and people.
 *
 * All data comes from the Host half's authenticated JSON routes under
 * `api/task-board/`; the page refetches the whole board after every
 * accepted mutation, which keeps it consistent with any other browser
 * sharing the same DSH home.
 */
window.__ModuleLoader__.load({
  id: 'dsh-task-board',
  factory(require) {
    const React = require('react');
    const ui = require('@deepseek-ai/dsh-client-ui-primitives');
    const h = React.createElement;

    const NS = 'task-board';
    const ROUTE = 'api/task-board/';
    const PANEL_ID = 'task-board';

    const STATUSES = ['backlog', 'todo', 'in_progress', 'review', 'done'];
    const PRIORITIES = ['lowest', 'low', 'medium', 'high', 'highest'];
    const TYPES = ['task', 'bug', 'story', 'epic'];
    const PRIORITY_WEIGHT = { highest: 4, high: 3, medium: 2, low: 1, lowest: 0 };
    const PRIORITY_MARKS = { highest: '▲▲▲', high: '▲▲', medium: '▲', low: '▼', lowest: '▼▼' };
    const STATUS_TONE = {
      backlog: 'var(--tbp-c-neutral)',
      todo: 'var(--tbp-c-blue)',
      in_progress: 'var(--tbp-c-orange)',
      review: 'var(--tbp-c-purple)',
      done: 'var(--tbp-c-green)',
    };
    const PRIORITY_TONE = {
      highest: 'var(--tbp-c-red)',
      high: 'var(--tbp-c-orange)',
      medium: 'var(--dsw-alias-label-tertiary)',
      low: 'var(--tbp-c-blue)',
      lowest: 'var(--dsw-alias-label-caption)',
    };
    const TYPE_ICONS = {
      task: ui.IconChecklistOutlineRegular,
      bug: ui.IconWarningTriangleOutlineRegular,
      story: ui.IconBranchOutlineRegular,
      epic: ui.IconSparkleRegular,
    };
    const ME_KEY = 'dsh.task-board.me.v1';
    const PROJECT_KEY = 'dsh.task-board.project.v1';

    // ---------------------------------------------------------------------
    // Dictionaries
    // ---------------------------------------------------------------------

    const en = {
      'panel': 'Tasks',
      'head.projects': 'Projects',
      'head.newIssue': 'New issue',
      'head.newProject': 'New project',
      'head.editProject': 'Edit project',
      'head.deleteProject': 'Delete project',
      'head.people': 'People',
      'head.refresh': 'Refresh',
      'head.workspace': 'Workspace: {path}',
      'me.label': 'Me',
      'filter.search': 'Search issues…',
      'filter.assignee': 'Assignee',
      'filter.priority': 'Priority',
      'filter.type': 'Type',
      'filter.label': 'Label',
      'filter.group': 'Group',
      'filter.noGroup': 'No group',
      'issue.group': 'Group',
      'issue.noGroup': 'No group',
      'groups.title': 'Groups',
      'groups.hint': 'Groups mark which area a task belongs to, for example backend or LLM.',
      'groups.name': 'Name',
      'groups.issues': '{count} issues',
      'groups.add': 'Add group',
      'groups.addPlaceholder': 'New group’s name',
      'groups.empty': 'No groups in this project yet.',
      'groups.rename': 'Save name',
      'groups.remove': 'Remove group',
      'error.no-group': 'that group no longer exists',
      'error.duplicate-group': 'a group with that name already exists',
      'filter.any': 'Any',
      'filter.unassigned': 'Unassigned',
      'filter.clear': 'Clear filters',
      'status.backlog': 'Backlog',
      'status.todo': 'To do',
      'status.in_progress': 'In progress',
      'status.review': 'Review',
      'status.done': 'Done',
      'priority.highest': 'Highest',
      'priority.high': 'High',
      'priority.medium': 'Medium',
      'priority.low': 'Low',
      'priority.lowest': 'Lowest',
      'type.task': 'Task',
      'type.bug': 'Bug',
      'type.story': 'Story',
      'type.epic': 'Epic',
      'issue.title': 'Title',
      'issue.description': 'Description',
      'issue.descriptionHint': 'Markdown-style plain text; press ⌘/Ctrl+Enter to save',
      'issue.type': 'Type',
      'issue.priority': 'Priority',
      'issue.status': 'Status',
      'issue.assignee': 'Assignee',
      'issue.unassigned': 'Unassigned',
      'issue.labels': 'Labels',
      'issue.labelsHint': 'Comma-separated',
      'issue.due': 'Due date',
      'issue.project': 'Project',
      'issue.moveTitle': 'Move {key}',
      'issue.moveDesc': 'The issue moves to “{project}” and is renumbered as {newKey}. Its group is kept when “{project}” has one with the same name; comments, labels and attachments stay.',
      'issue.move': 'Move',
      'error.same-project': 'the issue is already in that project',
      'issue.edit': 'Edit',
      'issue.preview': 'Preview',
      'issue.created': 'Created {when}',
      'issue.updated': 'Updated {when}',
      'issue.delete': 'Delete issue',
      'issue.deleteTitle': 'Delete {key}?',
      'issue.deleteDesc': 'The issue and its comments will be permanently deleted. This can’t be undone.',
      'issue.comments': 'Comments',
      'issue.noComments': 'No comments yet.',
      'issue.commentPlaceholder': 'Write a comment…',
      'issue.commentSend': 'Comment',
      'issue.commentAuthor': 'Deleted author',
      'issue.dueOverdue': 'overdue',
      'board.empty': 'No issues match the current filters.',
      'board.emptyProject': 'This project has no issues yet.',
      'board.createFirst': 'Create the first one',
      'board.dragHint': 'Drag cards between columns to change status.',
      'empty.noProjects': 'No projects yet. Create one to start tracking work.',
      'empty.noProjectsAction': 'New project',
      'project.name': 'Name',
      'project.key': 'Key',
      'project.keyHint': 'Short code for issue numbers, e.g. LAM → LAM-1',
      'project.description': 'Description',
      'project.workspace': 'Workspace path',
      'project.workspaceHint': 'Optional: a directory this project belongs to',
      'project.deleteTitle': 'Delete project?',
      'project.deleteDesc': '“{name}” and all its issues and comments will be permanently deleted. This can’t be undone.',
      'project.selectPlaceholder': 'Select a project…',
      'people.title': 'People',
      'people.hint': 'People can be assigned to issues and write comments.',
      'people.name': 'Name',
      'people.add': 'Add person',
      'people.addPlaceholder': 'New person’s name',
      'people.me': 'Acting as',
      'people.meHint': 'Used as the author of your comments and the default assignee.',
      'people.empty': 'No people yet.',
      'people.remove': 'Remove',
      'dialog.cancel': 'Cancel',
      'dialog.close': 'Close',
      'dialog.create': 'Create',
      'dialog.save': 'Save changes',
      'dialog.saving': 'Saving…',
      'dialog.newIssue': 'New issue',
      'dialog.newProject': 'New project',
      'dialog.editProject': 'Edit project',
      'detail.unsaved': 'Unsaved changes',
      'confirm.delete': 'Delete',
      'notice.loadFailed': 'Couldn’t load the board: {reason}',
      'notice.actionFailed': 'Couldn’t save: {reason}',
      'notice.uploadFailed': 'Couldn’t attach the file: {reason}',
      'error.invalid': 'a field has an invalid value',
      'error.invalid-key': 'the project key must be 2–10 letters/digits',
      'error.duplicate-key': 'that project key is already used',
      'error.no-project': 'the project no longer exists',
      'error.no-user': 'that person no longer exists',
      'error.no-issue': 'the issue no longer exists',
      'error.too-large': 'the attachment is larger than 32 MB',
      'error.bad-type': 'this file type is not allowed',
      'error.no-attachment': 'the attachment no longer exists',
      'error.invalid-name': 'the attachment name is invalid',
      'error.limit': 'a storage limit was reached',
      'error.bad-request': 'the request was malformed',
      'error.io': 'a storage error occurred',
      'error.unknown': 'an unknown error occurred',
    };

    const ru = {
      'panel': 'Задачи',
      'head.projects': 'Проекты',
      'head.newIssue': 'Новая задача',
      'head.newProject': 'Новый проект',
      'head.editProject': 'Изменить проект',
      'head.deleteProject': 'Удалить проект',
      'head.people': 'Люди',
      'head.refresh': 'Обновить',
      'head.workspace': 'Рабочая папка: {path}',
      'me.label': 'Я',
      'filter.search': 'Поиск задач…',
      'filter.assignee': 'Исполнитель',
      'filter.priority': 'Приоритет',
      'filter.type': 'Тип',
      'filter.label': 'Метка',
      'filter.group': 'Группа',
      'filter.noGroup': 'Без группы',
      'issue.group': 'Группа',
      'issue.noGroup': 'Без группы',
      'groups.title': 'Группы',
      'groups.hint': 'Группы показывают, к какой области относится задача — например backend или LLM.',
      'groups.name': 'Название',
      'groups.issues': '{count} задач',
      'groups.add': 'Добавить',
      'groups.addPlaceholder': 'Название новой группы',
      'groups.empty': 'В этом проекте пока нет групп.',
      'groups.rename': 'Сохранить название',
      'groups.remove': 'Удалить группу',
      'error.no-group': 'этой группы больше нет',
      'error.duplicate-group': 'группа с таким названием уже есть',
      'filter.any': 'Любой',
      'filter.unassigned': 'Без исполнителя',
      'filter.clear': 'Сбросить фильтры',
      'status.backlog': 'Бэклог',
      'status.todo': 'Сделать',
      'status.in_progress': 'В работе',
      'status.review': 'Ревью',
      'status.done': 'Готово',
      'priority.highest': 'Наивысший',
      'priority.high': 'Высокий',
      'priority.medium': 'Средний',
      'priority.low': 'Низкий',
      'priority.lowest': 'Минимальный',
      'type.task': 'Задача',
      'type.bug': 'Баг',
      'type.story': 'Сторя',
      'type.epic': 'Эпик',
      'issue.title': 'Название',
      'issue.description': 'Описание',
      'issue.descriptionHint': 'Обычный текст; ⌘/Ctrl+Enter — сохранить',
      'issue.type': 'Тип',
      'issue.priority': 'Приоритет',
      'issue.status': 'Статус',
      'issue.assignee': 'Исполнитель',
      'issue.unassigned': 'Без исполнителя',
      'issue.labels': 'Метки',
      'issue.labelsHint': 'Через запятую',
      'issue.due': 'Срок',
      'issue.project': 'Проект',
      'issue.moveTitle': 'Переместить {key}',
      'issue.moveDesc': 'Задача переедет в проект «{project}» и получит номер {newKey}. Группа сохранится, если в «{project}» есть группа с таким же названием; комментарии, метки и вложения останутся.',
      'issue.move': 'Переместить',
      'error.same-project': 'задача уже в этом проекте',
      'issue.edit': 'Редактировать',
      'issue.preview': 'Предпросмотр',
      'issue.created': 'Создано {when}',
      'issue.updated': 'Обновлено {when}',
      'issue.delete': 'Удалить задачу',
      'issue.deleteTitle': 'Удалить {key}?',
      'issue.deleteDesc': 'Задача и её комментарии будут удалены навсегда. Отменить нельзя.',
      'issue.comments': 'Комментарии',
      'issue.noComments': 'Комментариев пока нет.',
      'issue.commentPlaceholder': 'Написать комментарий…',
      'issue.commentSend': 'Отправить',
      'issue.commentAuthor': 'Автор удалён',
      'issue.dueOverdue': 'просрочено',
      'board.empty': 'Под текущие фильтры задач нет.',
      'board.emptyProject': 'В этом проекте пока нет задач.',
      'board.createFirst': 'Создать первую',
      'board.dragHint': 'Перетаскивайте карточки между колонками, чтобы менять статус.',
      'empty.noProjects': 'Проектов пока нет. Создайте первый, чтобы начать вести задачи.',
      'empty.noProjectsAction': 'Новый проект',
      'project.name': 'Название',
      'project.key': 'Ключ',
      'project.keyHint': 'Короткий код для номеров задач, напр. LAM → LAM-1',
      'project.description': 'Описание',
      'project.workspace': 'Путь к рабочей папке',
      'project.workspaceHint': 'Необязательно: папка воркспейса, к которой относится проект',
      'project.deleteTitle': 'Удалить проект?',
      'project.deleteDesc': 'Проект «{name}» и все его задачи и комментарии будут удалены навсегда. Отменить нельзя.',
      'project.selectPlaceholder': 'Выберите проект…',
      'people.title': 'Люди',
      'people.hint': 'Людей можно назначать на задачи, они могут писать комментарии.',
      'people.name': 'Имя',
      'people.add': 'Добавить',
      'people.addPlaceholder': 'Имя нового человека',
      'people.me': 'Действую как',
      'people.meHint': 'Автор ваших комментариев и исполнитель по умолчанию.',
      'people.empty': 'Пока никого нет.',
      'people.remove': 'Удалить',
      'dialog.cancel': 'Отмена',
      'dialog.close': 'Закрыть',
      'dialog.create': 'Создать',
      'dialog.save': 'Сохранить',
      'dialog.saving': 'Сохранение…',
      'dialog.newIssue': 'Новая задача',
      'dialog.newProject': 'Новый проект',
      'dialog.editProject': 'Изменить проект',
      'detail.unsaved': 'Есть несохранённые изменения',
      'confirm.delete': 'Удалить',
      'notice.loadFailed': 'Не удалось загрузить доску: {reason}',
      'notice.actionFailed': 'Не удалось сохранить: {reason}',
      'notice.uploadFailed': 'Не удалось приложить: {reason}',
      'error.invalid': 'одно из полей заполнено неверно',
      'error.invalid-key': 'ключ проекта: 2–10 букв/цифр',
      'error.duplicate-key': 'такой ключ проекта уже занят',
      'error.no-project': 'проект больше не существует',
      'error.no-user': 'этого человека больше нет',
      'error.no-issue': 'задача больше не существует',
      'error.too-large': 'вложение больше 32 МБ',
      'error.bad-type': 'такой тип файла не разрешён',
      'error.no-attachment': 'вложения больше нет',
      'error.invalid-name': 'имя вложения недопустимо',
      'error.limit': 'достигнут лимит хранилища',
      'error.bad-request': 'запрос повреждён',
      'error.io': 'ошибка хранилища',
      'error.unknown': 'неизвестная ошибка',
    };

    const zh = {
      'panel': '任务',
      'head.projects': '项目',
      'head.newIssue': '新建任务',
      'head.newProject': '新建项目',
      'head.editProject': '编辑项目',
      'head.deleteProject': '删除项目',
      'head.people': '成员',
      'head.refresh': '刷新',
      'head.workspace': '工作区：{path}',
      'me.label': '我',
      'filter.search': '搜索任务…',
      'filter.assignee': '经办人',
      'filter.priority': '优先级',
      'filter.type': '类型',
      'filter.label': '标签',
      'filter.group': '分组',
      'filter.noGroup': '无分组',
      'issue.group': '分组',
      'issue.noGroup': '无分组',
      'groups.title': '分组',
      'groups.hint': '分组标记任务所属的领域，例如 backend 或 LLM。',
      'groups.name': '名称',
      'groups.issues': '{count} 个任务',
      'groups.add': '添加',
      'groups.addPlaceholder': '新分组名称',
      'groups.empty': '该项目还没有分组。',
      'groups.rename': '保存名称',
      'groups.remove': '删除分组',
      'error.no-group': '该分组已不存在',
      'error.duplicate-group': '同名分组已存在',
      'filter.any': '全部',
      'filter.unassigned': '未分配',
      'filter.clear': '清除筛选',
      'status.backlog': '待办池',
      'status.todo': '待办',
      'status.in_progress': '进行中',
      'status.review': '评审',
      'status.done': '完成',
      'priority.highest': '最高',
      'priority.high': '高',
      'priority.medium': '中',
      'priority.low': '低',
      'priority.lowest': '最低',
      'type.task': '任务',
      'type.bug': '缺陷',
      'type.story': '故事',
      'type.epic': '史诗',
      'issue.title': '标题',
      'issue.description': '描述',
      'issue.type': '类型',
      'issue.priority': '优先级',
      'issue.status': '状态',
      'issue.assignee': '经办人',
      'issue.unassigned': '未分配',
      'issue.labels': '标签',
      'issue.labelsHint': '逗号分隔',
      'issue.due': '截止日期',
      'issue.project': '项目',
      'issue.moveTitle': '移动 {key}',
      'issue.moveDesc': '任务将移动到“{project}”并获得新编号 {newKey}。若目标项目存在同名分组则保留分组；评论、标签和附件保持不变。',
      'issue.move': '移动',
      'error.same-project': '任务已在该项目中',
      'issue.edit': '编辑',
      'issue.preview': '预览',
      'issue.created': '创建于 {when}',
      'issue.updated': '更新于 {when}',
      'issue.delete': '删除任务',
      'issue.deleteTitle': '删除 {key}？',
      'issue.deleteDesc': '任务及其评论将被永久删除，无法恢复。',
      'issue.comments': '评论',
      'issue.noComments': '暂无评论。',
      'issue.commentPlaceholder': '写评论…',
      'issue.commentSend': '发送',
      'issue.commentAuthor': '已删除的作者',
      'issue.dueOverdue': '已逾期',
      'board.empty': '没有符合筛选条件的任务。',
      'board.emptyProject': '该项目还没有任务。',
      'board.createFirst': '创建第一个',
      'board.dragHint': '拖动卡片即可变更状态。',
      'empty.noProjects': '还没有项目。创建一个开始追踪任务。',
      'empty.noProjectsAction': '新建项目',
      'project.name': '名称',
      'project.key': '键',
      'project.keyHint': '任务编号前缀，如 LAM → LAM-1',
      'project.description': '描述',
      'project.workspace': '工作区路径',
      'project.workspaceHint': '可选：项目所属的工作区目录',
      'project.deleteTitle': '删除项目？',
      'project.deleteDesc': '“{name}”及其所有任务和评论将被永久删除，无法恢复。',
      'project.selectPlaceholder': '选择项目…',
      'people.title': '成员',
      'people.hint': '成员可被分配任务并撰写评论。',
      'people.name': '姓名',
      'people.add': '添加',
      'people.addPlaceholder': '新成员姓名',
      'people.me': '当前身份',
      'people.meHint': '评论作者与默认经办人。',
      'people.empty': '暂无成员。',
      'people.remove': '移除',
      'dialog.cancel': '取消',
      'dialog.close': '关闭',
      'dialog.create': '创建',
      'dialog.save': '保存',
      'dialog.saving': '保存中…',
      'dialog.newIssue': '新建任务',
      'dialog.newProject': '新建项目',
      'dialog.editProject': '编辑项目',
      'detail.unsaved': '有未保存的修改',
      'confirm.delete': '删除',
      'notice.loadFailed': '无法加载看板：{reason}',
      'notice.actionFailed': '无法保存：{reason}',
      'notice.uploadFailed': '无法添加附件：{reason}',
      'error.invalid': '某个字段的值无效',
      'error.invalid-key': '项目键须为 2–10 个字母或数字',
      'error.duplicate-key': '项目键已被占用',
      'error.no-project': '项目已不存在',
      'error.no-user': '该成员已不存在',
      'error.no-issue': '任务已不存在',
      'error.too-large': '附件超过 32 MB',
      'error.bad-type': '不允许该文件类型',
      'error.no-attachment': '附件已不存在',
      'error.invalid-name': '附件名称无效',
      'error.limit': '已达到存储上限',
      'error.bad-request': '请求格式错误',
      'error.io': '存储出错',
      'error.unknown': '未知错误',
    };

    // ---------------------------------------------------------------------
    // Styles
    // ---------------------------------------------------------------------

    const CSS = `
.tbp-page{width:100%;min-width:0;height:100%;min-height:0;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-base);font-size:14px;line-height:1.6;display:flex;flex-direction:column;overflow:hidden;--tbp-c-red:#e0533d;--tbp-c-orange:#d98a2b;--tbp-c-green:#4c9e4b;--tbp-c-blue:#3f8fd2;--tbp-c-purple:#8a6fd2;--tbp-c-neutral:#8c9aa6}
.tbp-head{flex:none;display:flex;flex-wrap:wrap;align-items:center;gap:12px 16px;padding:20px clamp(16px,3vw,32px) 12px}
.tbp-headTitle{min-width:0;display:flex;align-items:baseline;gap:10px;margin:0}
.tbp-headTitle h1{min-width:0;margin:0;font-size:20px;font-weight:500;line-height:28px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tbp-keyChip{flex:none;color:var(--dsw-alias-label-tertiary);font-size:13px;font-weight:500;background:var(--dsw-alias-bg-layer-1);border-radius:8px;padding:1px 8px}
.tbp-wsChip{flex:none;min-width:0;max-width:340px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-tertiary);font-size:12px}
.tbp-headActions{margin-left:auto;display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.tbp-select{appearance:none;color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;background:var(--dsw-alias-bg-layer-1);border:.5px solid var(--dsw-alias-border-l3);border-radius:10px;height:32px;padding:0 26px 0 10px;cursor:pointer;background-image:url("data:image/svg+xml;charset=utf-8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%238c9aa6' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E");background-repeat:no-repeat;background-position:right 8px center}
.tbp-select:focus-visible{outline:2px solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:1px}
.tbp-btn{display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 12px;border-radius:16px;border:.5px solid transparent;font:inherit;font-size:13px;line-height:20px;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-interactive-bg-hover);cursor:pointer;white-space:nowrap}
.tbp-btn:hover{background:var(--dsw-alias-interactive-bg-active)}
.tbp-btn:focus-visible{outline:2px solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:1px}
.tbp-btnPrimary{background:var(--dsw-alias-state-business-primary);color:var(--dsw-alias-bg-base)}
.tbp-btnPrimary:hover{filter:brightness(1.08)}
.tbp-btnDanger{color:var(--dsw-alias-state-error-primary)}
.tbp-btn:disabled{opacity:.5;cursor:default}
.tbp-iconBtn{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;border:0;border-radius:8px;background:transparent;color:var(--dsw-alias-label-tertiary);cursor:pointer}
.tbp-iconBtn:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.tbp-iconBtn:focus-visible{outline:2px solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:1px}
.tbp-iconBtnDanger:hover{color:var(--dsw-alias-state-error-primary)}
.tbp-toolbar{flex:none;display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;padding:0 clamp(16px,3vw,32px) 12px}
.tbp-search{display:flex;align-items:center;gap:6px;min-width:220px;height:32px;padding:0 10px;border:.5px solid var(--dsw-alias-border-l3);border-radius:10px;color:var(--dsw-alias-label-tertiary)}
.tbp-search:focus-within{border-color:var(--dsw-alias-state-business-primary)}
.tbp-search input{flex:1;min-width:0;height:100%;border:0;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;outline:0}
.tbp-toolbarLabel{color:var(--dsw-alias-label-tertiary);font-size:12px}
.tbp-toolbar select{height:28px;font-size:12px;padding:0 24px 0 8px}
.tbp-filterClear{height:28px;padding:0 10px;font-size:12px;border:0;background:transparent;color:var(--dsw-alias-state-business-primary);cursor:pointer}
.tbp-filterClear:hover{text-decoration:underline}
.tbp-body{flex:1;min-height:0;display:flex;overflow:hidden}
.tbp-board{flex:1;min-width:0;display:flex;gap:12px;padding:0 clamp(16px,3vw,32px) 16px;overflow-x:auto;scrollbar-width:thin}
.tbp-col{flex:1 1 0;min-width:236px;display:flex;flex-direction:column;min-height:0;background:var(--dsw-alias-bg-layer-1);border-radius:14px;border:.5px solid var(--dsw-alias-border-l4)}
.tbp-colDrop{outline:1.5px dashed var(--dsw-alias-state-business-primary);outline-offset:-4px}
.tbp-colHead{flex:none;display:flex;align-items:center;gap:8px;padding:10px 12px 8px;color:var(--dsw-alias-label-secondary);font-size:13px;font-weight:500}
.tbp-statusDot{width:8px;height:8px;border-radius:50%;flex:none}
.tbp-colCount{margin-left:auto;color:var(--dsw-alias-label-caption);font-variant-numeric:tabular-nums}
.tbp-colBody{flex:1;min-height:0;overflow-y:auto;display:flex;flex-direction:column;gap:8px;padding:4px 8px 12px;--dsh-scrollbar-width:9px}
.tbp-card{flex:none;text-align:left;border:.5px solid var(--dsw-alias-border-l4);border-radius:12px;background:var(--dsw-alias-bg-base);padding:10px 12px;cursor:pointer;display:flex;flex-direction:column;gap:6px}
.tbp-card:hover{border-color:var(--dsw-alias-border-l2)}
.tbp-card:focus-visible{outline:2px solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:1px}
.tbp-cardDragging{opacity:.4}
.tbp-cardTop{display:flex;align-items:center;gap:8px;color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:18px}
.tbp-cardTop .ui-icon{color:var(--dsw-alias-label-tertiary)}
.tbp-cardKey{font-weight:500;font-variant-numeric:tabular-nums}
.tbp-cardTitle{overflow-wrap:anywhere;font-weight:500;line-height:21px}
.tbp-cardDone .tbp-cardTitle{color:var(--dsw-alias-label-tertiary);text-decoration:line-through;text-decoration-color:var(--dsw-alias-border-l2)}
.tbp-cardFoot{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.tbp-groupChip{display:inline-flex;align-items:center;gap:5px;color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-interactive-bg-hover);border-radius:6px;padding:0 6px;font-size:11px;line-height:18px;max-width:150px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tbp-groupDot{width:7px;height:7px;border-radius:50%;flex:none}
.tbp-groupsRow{display:flex;align-items:center;gap:8px;padding:6px 0;border-bottom:.5px solid var(--dsw-alias-border-l4)}
.tbp-groupsRow:last-child{border-bottom:0}
.tbp-groupsNameInput{flex:1;min-width:0}
.tbp-groupsCount{flex:none;min-width:26px;text-align:center;color:var(--dsw-alias-label-caption);font-size:11px;font-variant-numeric:tabular-nums;background:var(--dsw-alias-interactive-bg-hover);border-radius:6px;padding:0 5px;line-height:18px}
.tbp-colorInput{flex:none;width:32px;height:28px;padding:0 2px;border:.5px solid var(--dsw-alias-border-l3);border-radius:8px;background:var(--dsw-alias-bg-base);cursor:pointer}
.tbp-labelChip{color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-interactive-bg-hover);border-radius:6px;padding:0 6px;font-size:11px;line-height:18px;max-width:140px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tbp-cardDue{margin-left:auto;display:inline-flex;gap:4px;align-items:center;font-size:11px;color:var(--dsw-alias-label-tertiary)}
.tbp-cardDueOverdue{color:var(--dsw-alias-state-error-primary);font-weight:500}
.tbp-avatar{flex:none;display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;border-radius:50%;color:#fff;font-size:11px;font-weight:600;line-height:1;user-select:none}
.tbp-avatarLg{width:28px;height:28px;font-size:13px}
.tbp-avatarNone{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-caption)}
.tbp-colEmpty{color:var(--dsw-alias-label-caption);font-size:12px;text-align:center;padding:18px 8px}
.tbp-empty{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;color:var(--dsw-alias-label-tertiary);padding:32px}
.tbp-empty h2{margin:0;font-size:15px;font-weight:500;color:var(--dsw-alias-label-secondary)}
.tbp-empty p{margin:0;font-size:13px}
.tbp-boardHint{flex:none;padding:0 0 10px;color:var(--dsw-alias-label-caption);font-size:12px;text-align:center}
.tbp-detail{flex:none;width:min(430px,44%);min-width:340px;display:flex;flex-direction:column;min-height:0;border-left:.5px solid var(--dsw-alias-border-l4);background:var(--dsw-alias-bg-base)}
.tbp-detailHead{flex:none;display:flex;align-items:center;gap:8px;padding:16px 20px 0;color:var(--dsw-alias-label-tertiary)}
.tbp-detailHead .tbp-cardKey{font-size:14px}
.tbp-detailHeadActions{margin-left:auto;display:flex;align-items:center;gap:2px}
.tbp-detailScroll{flex:1;min-height:0;overflow-y:auto;padding:12px 20px 20px;display:flex;flex-direction:column;gap:18px;--dsh-scrollbar-width:9px}
.tbp-titleInput{width:100%;min-width:0;min-height:32px;border:0;border-radius:0;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:18px;font-weight:500;line-height:28px;padding:0;outline:0}
.tbp-titleInput:hover{box-shadow:0 1px var(--dsw-alias-border-l3)}
.tbp-titleInput:focus{box-shadow:0 1px var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary))}
.tbp-fieldGrid{display:grid;grid-template-columns:auto 1fr;gap:10px 14px;align-items:center}
.tbp-fieldLabel{color:var(--dsw-alias-label-tertiary);font-size:13px;text-align:right;white-space:nowrap}
.tbp-fieldGrid .tbp-select{justify-self:start;min-width:140px}
.tbp-input,.tbp-textarea{box-sizing:border-box;width:100%;color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;background:var(--dsw-alias-bg-base);border:.5px solid var(--dsw-alias-border-l3);border-radius:10px;padding:6px 10px;outline:0}
.tbp-input:focus,.tbp-textarea:focus{border-color:var(--dsw-alias-state-business-primary)}
.tbp-textarea{min-height:110px;resize:vertical;line-height:22px}
.tbp-metaLine{color:var(--dsw-alias-label-caption);font-size:12px}
.tbp-commentList{display:flex;flex-direction:column;gap:14px}
.tbp-comment{display:flex;gap:10px;align-items:flex-start}
.tbp-commentBody{flex:1;min-width:0}
.tbp-commentHead{display:flex;align-items:baseline;gap:8px}
.tbp-commentAuthor{font-weight:500;font-size:13px}
.tbp-commentTime{color:var(--dsw-alias-label-caption);font-size:12px}
.tbp-commentText{overflow-wrap:anywhere;margin:2px 0 0;font-size:13px;line-height:21px}
.tbp-commentRemove{flex:none;align-self:center}
.tbp-commentForm{display:flex;flex-direction:column;gap:8px}
.tbp-commentFormActions{display:flex;justify-content:flex-end;gap:8px}
.tbp-saveFooter{flex:none;display:flex;align-items:center;gap:10px;padding:12px 20px;border-top:.5px solid var(--dsw-alias-border-l4)}
.tbp-saveFooter .tbp-btn{margin-left:auto}
.tbp-saveFooter .tbp-btn+.tbp-btn{margin-left:0}
.tbp-saveNotice{color:var(--dsw-alias-label-tertiary);font-size:12px}
.tbp-overlay{position:fixed;inset:0;z-index:80;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.32);padding:24px}
.tbp-dialog{display:flex;flex-direction:column;max-height:calc(100dvh - 48px);width:min(560px,100%);background:var(--dsw-alias-bg-base);border:.5px solid var(--dsw-alias-border-l3);border-radius:16px;box-shadow:0 12px 40px rgba(0,0,0,.18)}
.tbp-dialogHead{flex:none;display:flex;align-items:center;gap:12px;padding:16px 20px 8px}
.tbp-dialogHead h2{flex:1;min-width:0;margin:0;font-size:16px;font-weight:500}
.tbp-dialogBody{flex:1;min-height:0;overflow-y:auto;padding:8px 20px 16px;display:flex;flex-direction:column;gap:12px}
.tbp-dialogFoot{flex:none;display:flex;justify-content:flex-end;gap:8px;padding:12px 20px 16px}
.tbp-formRow{display:flex;flex-direction:column;gap:4px}
.tbp-formLabel{color:var(--dsw-alias-label-tertiary);font-size:12px}
.tbp-formHint{color:var(--dsw-alias-label-caption);font-size:12px}
.tbp-formRowInline{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.tbp-peopleRow{display:flex;align-items:center;gap:10px;padding:6px 0;border-bottom:.5px solid var(--dsw-alias-border-l4)}
.tbp-peopleRow:last-child{border-bottom:0}
.tbp-peopleName{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tbp-peopleMe{flex:none;font-size:12px;color:var(--dsw-alias-state-business-primary)}
.tbp-notice{position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:90;max-width:min(480px,90vw);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-state-error-primary);border:.5px solid var(--dsw-alias-border-l3);border-radius:12px;padding:10px 16px;font-size:13px;box-shadow:0 8px 24px rgba(0,0,0,.14)}
.tbp-loading{flex:1;display:flex;align-items:center;justify-content:center;color:var(--dsw-alias-label-tertiary)}
.tbp-priorityMark{flex:none;font-size:10px;letter-spacing:-1px;user-select:none}
.tbp-page :focus-visible{outline:2px solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:2px}
.tbp-page .tbp-titleInput:focus-visible,.tbp-page .tbp-input:focus-visible,.tbp-page .tbp-textarea:focus-visible,.tbp-page .tbp-select:focus-visible{outline:none}
@media (width<=900px){.tbp-detail{position:absolute;inset:0;width:auto;min-width:0;z-index:10;box-shadow:-8px 0 24px rgba(0,0,0,.12)}}
.tbp-descHead{display:flex;align-items:center;justify-content:space-between;min-width:0}
.tbp-mdTabs{display:inline-flex;gap:2px;margin-left:8px;vertical-align:middle}
.tbp-mdTab{border:.5px solid var(--dsw-alias-border-l3);border-radius:8px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-secondary);font:inherit;font-size:11px;line-height:18px;padding:1px 8px;cursor:pointer}
.tbp-mdTab:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.tbp-mdTab:focus-visible{outline:2px solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:1px}
.tbp-mdTabActive{background:var(--dsw-alias-interactive-bg-active);color:var(--dsw-alias-label-primary);font-weight:500}
.tbp-mdPreview{box-sizing:border-box;width:100%;min-height:110px;overflow-wrap:anywhere;font-size:13px;line-height:21px;border:.5px solid var(--dsw-alias-border-l3);border-radius:10px;padding:6px 10px;background:var(--dsw-alias-bg-base)}
.tbp-md{min-width:0}
.tbp-md>*:first-child{margin-top:0}
.tbp-md>*:last-child{margin-bottom:0}
.tbp-md p{margin:0 0 10px}
.tbp-md h1,.tbp-md h2,.tbp-md h3,.tbp-md h4,.tbp-md h5,.tbp-md h6{margin:14px 0 8px;font-weight:500;line-height:1.3}
.tbp-md h1{font-size:18px}
.tbp-md h2{font-size:16px}
.tbp-md h3{font-size:15px}
.tbp-md h4,.tbp-md h5,.tbp-md h6{font-size:14px}
.tbp-md ul,.tbp-md ol{margin:0 0 10px;padding-left:22px}
.tbp-md li{margin:2px 0}
.tbp-md blockquote{margin:0 0 10px;padding:2px 12px;border-left:3px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-secondary)}
.tbp-md pre{margin:0 0 10px;padding:10px 12px;overflow-x:auto;background:var(--dsw-alias-bg-layer-1);border:.5px solid var(--dsw-alias-border-l4);border-radius:10px}
.tbp-md pre code{display:block;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;line-height:18px;white-space:pre}
.tbp-mdCodeInline{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;background:var(--dsw-alias-interactive-bg-hover);border-radius:4px;padding:1px 4px}
.tbp-mdA{color:var(--dsw-alias-state-business-primary);text-decoration:none}
.tbp-mdA:hover{text-decoration:underline}
.tbp-mdImg{max-width:100%;height:auto;border-radius:8px}
.tbp-mdHr{border:0;border-top:.5px solid var(--dsw-alias-border-l3);margin:12px 0}
`;

    // ---------------------------------------------------------------------
    // Helpers
    // ---------------------------------------------------------------------

    const today = () => {
      const now = new Date();
      const month = String(now.getMonth() + 1).padStart(2, '0');
      const day = String(now.getDate()).padStart(2, '0');
      return `${now.getFullYear()}-${month}-${day}`;
    };

    const dateFormatter = new Intl.DateTimeFormat(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
    const timeFormatter = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    const showDate = (iso) => { try { return dateFormatter.format(new Date(iso)); } catch { return String(iso); } };
    const showTime = (iso) => { try { return timeFormatter.format(new Date(iso)); } catch { return String(iso); } };

    const initials = (name) => {
      const words = name.trim().split(/\s+/).filter((word) => word !== '');
      return (words[0]?.[0] ?? '?').concat(words[1]?.[0] ?? '').toUpperCase();
    };

    /** Compare drafts field by field, so the Save button reflects real edits only. */
    const sameIssue = (a, b) => a.title === b.title && (a.description ?? '') === (b.description ?? '')
      && a.type === b.type && a.priority === b.priority && a.status === b.status
      && (a.assigneeId ?? '') === (b.assigneeId ?? '') && a.dueDate === b.dueDate
      && (a.groupId ?? '') === (b.groupId ?? '')
      && a.labelsString === (b.labels ?? []).join(', ');

    function Avatar({ user, large }) {
      return h('span', {
        className: `tbp-avatar${large ? ' tbp-avatarLg' : ''}${user === undefined ? ' tbp-avatarNone' : ''}`,
        style: user === undefined ? undefined : { background: user.color },
        title: user?.name,
      }, user === undefined ? '?' : initials(user.name));
    }

    function PriorityMark({ priority, t }) {
      return h('span', {
        className: 'tbp-priorityMark',
        style: { color: PRIORITY_TONE[priority] },
        title: t(`priority.${priority}`),
        'aria-label': t(`priority.${priority}`),
      }, PRIORITY_MARKS[priority]);
    }

    function TypeIcon({ type, size = 14 }) {
      const Icon = TYPE_ICONS[type] ?? TYPE_ICONS.task;
      return h(Icon, { size });
    }

    // ---------------------------------------------------------------------
    // Safe markdown rendering (spec 4.3) — pure React elements, no raw HTML
    // ---------------------------------------------------------------------

    /** Only same-origin paths and plain http(s) URLs may become links/images. */
    const SAFE_URL = /^(?:https?:\/\/|\/)/i;

    /** Inline markdown (code, bold, italic, links, images) as React elements. */
    function inlineMarkdown(text, keyPrefix) {
      const pattern = /`([^`]+)`|!\[([^\]]*)\]\(([^)\s]*)\)|\[([^\]]*)\]\(([^)\s]*)\)|\*\*([^*]+)\*\*|\*([^*]+)\*/g;
      const out = [];
      let last = 0;
      let index = 0;
      let match;
      while ((match = pattern.exec(text)) !== null) {
        if (match.index > last) out.push(text.slice(last, match.index));
        const key = `${keyPrefix}.i${index++}`;
        if (match[1] !== undefined) {
          out.push(h('code', { key, className: 'tbp-mdCodeInline' }, match[1]));
        } else if (match[2] !== undefined) {
          if (SAFE_URL.test(match[3])) out.push(h('img', { key, className: 'tbp-mdImg', alt: match[2], src: match[3], loading: 'lazy' }));
          else out.push(match[0]);
        } else if (match[4] !== undefined) {
          if (SAFE_URL.test(match[5])) out.push(h('a', { key, className: 'tbp-mdA', href: match[5], target: '_blank', rel: 'noreferrer noopener' }, match[4]));
          else out.push(match[0]);
        } else if (match[6] !== undefined) {
          out.push(h('strong', { key, className: 'tbp-mdStrong' }, ...inlineMarkdown(match[6], key)));
        } else if (match[7] !== undefined) {
          out.push(h('em', { key, className: 'tbp-mdEm' }, ...inlineMarkdown(match[7], key)));
        }
        last = match.index + match[0].length;
      }
      if (last < text.length) out.push(text.slice(last));
      return out;
    }

    /** Split raw text into block-level markdown elements (spec 4.3). */
    function markdownNodes(text) {
      const lines = String(text ?? '').split('\n');
      const nodes = [];
      let i = 0;
      const isBlockStart = (line) => /^```/.test(line) || /^(#{1,6})\s+/.test(line) || /^---\s*$/.test(line)
        || /^>/.test(line) || /^[-*]\s+/.test(line) || /^\d+\.\s+/.test(line);
      while (i < lines.length) {
        const line = lines[i];
        if (line.trim() === '') { i += 1; continue; }
        if (/^```/.test(line)) { // fenced code; the info string is ignored
          const body = [];
          i += 1;
          while (i < lines.length && !/^```/.test(lines[i])) { body.push(lines[i]); i += 1; }
          if (i < lines.length) i += 1;
          nodes.push(h('pre', { key: `pre${nodes.length}`, className: 'tbp-mdPre' },
            h('code', null, body.join('\n'))));
          continue;
        }
        const heading = /^(#{1,6})\s+(.*)$/.exec(line);
        if (heading !== null) {
          const level = heading[1].length;
          nodes.push(h(`h${level}`, { key: `h${nodes.length}`, className: `tbp-mdH${level}` },
            ...inlineMarkdown(heading[2].trim(), `h${nodes.length}`)));
          i += 1;
          continue;
        }
        if (/^---\s*$/.test(line)) {
          nodes.push(h('hr', { key: `hr${nodes.length}`, className: 'tbp-mdHr' }));
          i += 1;
          continue;
        }
        if (/^>/.test(line)) {
          const body = [];
          while (i < lines.length && /^>/.test(lines[i])) {
            body.push(lines[i].replace(/^>\s?/, ''));
            i += 1;
          }
          nodes.push(h('blockquote', { key: `quote${nodes.length}`, className: 'tbp-mdQuote' },
            ...markdownNodes(body.join('\n'))));
          continue;
        }
        if (/^[-*]\s+/.test(line)) {
          const items = [];
          while (i < lines.length && /^[-*]\s+/.test(lines[i])) {
            items.push(lines[i].replace(/^[-*]\s+/, ''));
            i += 1;
          }
          nodes.push(h('ul', { key: `ul${nodes.length}`, className: 'tbp-mdUl' },
            items.map((item, index) => h('li', { key: `li${index}`, className: 'tbp-mdLi' },
              ...inlineMarkdown(item, `ul${nodes.length}.${index}`)))));
          continue;
        }
        if (/^\d+\.\s+/.test(line)) {
          const items = [];
          while (i < lines.length && /^\d+\.\s+/.test(lines[i])) {
            items.push(lines[i].replace(/^\d+\.\s+/, ''));
            i += 1;
          }
          nodes.push(h('ol', { key: `ol${nodes.length}`, className: 'tbp-mdOl' },
            items.map((item, index) => h('li', { key: `li${index}`, className: 'tbp-mdLi' },
              ...inlineMarkdown(item, `ol${nodes.length}.${index}`)))));
          continue;
        }
        const buffer = []; // paragraph: single \n inside becomes <br>
        while (i < lines.length && lines[i].trim() !== '' && !isBlockStart(lines[i])) {
          buffer.push(lines[i]);
          i += 1;
        }
        const children = [];
        buffer.forEach((paraLine, index) => {
          if (index > 0) children.push(h('br', { key: `br${index}` }));
          children.push(...inlineMarkdown(paraLine, `p${nodes.length}.${index}`));
        });
        nodes.push(h('p', { key: `p${nodes.length}`, className: 'tbp-mdP' }, ...children));
      }
      return nodes;
    }

    /** Safe markdown subset rendered as plain React elements, never raw HTML. */
    function Markdown({ text }) {
      return h('div', { className: 'tbp-md' }, ...markdownNodes(text));
    }

    // ---------------------------------------------------------------------
    // Application
    // ---------------------------------------------------------------------

    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(NS, { en, ru, zh }), 'task-board: dictionaries');
      const t = ctx.locale.bind(NS);

      const style = document.createElement('style');
      style.textContent = CSS;
      document.head.append(style);
      ctx.effect(() => () => style.remove(), 'task-board: styles');

      const routeUrl = (endpoint) => new URL(ROUTE + endpoint, document.baseURI).href;

      /** Call one Host route; a non-2xx answer throws its localized reason. */
      async function request(endpoint, body) {
        const init = body === undefined
          ? { method: 'GET', credentials: 'same-origin' }
          : { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) };
        const response = await fetch(routeUrl(endpoint), init);
        if (!response.ok) {
          const payload = await response.json().catch(() => undefined);
          const key = `error.${payload?.error}`;
          const text = payload?.error === undefined ? key : t(key);
          throw Object.assign(new Error(text !== key ? text : payload?.message || t('error.unknown')), { code: payload?.error });
        }
        return response.json();
      }

      const api = {
        load: () => request('state'),
        createProject: (fields) => request('project', fields),
        updateProject: (fields) => request('project-update', fields),
        deleteProject: (id) => request('project-delete', { id }),
        createUser: (name) => request('user', { name }),
        deleteUser: (id) => request('user-delete', { id }),
        createGroup: (fields) => request('group', fields),
        updateGroup: (fields) => request('group-update', fields),
        deleteGroup: (id) => request('group-delete', { id }),
        createIssue: (fields) => request('issue', fields),
        updateIssue: (id, patch) => request('issue-update', { id, ...patch }),
        moveIssue: (id, projectId) => request('issue-move', { id, projectId }),
        deleteIssue: (id) => request('issue-delete', { id }),
        createComment: (fields) => request('comment', fields),
        deleteComment: (id) => request('comment-delete', { id }),
        /** Upload one attachment: raw-body POST, same error shape as request(). */
        uploadAttachment: async (projectId, file) => {
          const url = new URL(ROUTE + 'attachment', document.baseURI);
          url.searchParams.set('projectId', projectId);
          if (file.name !== undefined) url.searchParams.set('filename', file.name);
          const response = await fetch(url.href, {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'content-type': file.type || 'application/octet-stream' },
            body: file,
          });
          if (!response.ok) {
            const payload = await response.json().catch(() => undefined);
            const key = `error.${payload?.error}`;
            const text = payload?.error === undefined ? key : t(key);
            throw Object.assign(new Error(text !== key ? text : payload?.message || t('error.unknown')), { code: payload?.error });
          }
          return response.json();
        },
      };

      // ---------------------------------------------------------------------
      // Attachments: paste/drop helper (markdown rendering lives above apply)
      // ---------------------------------------------------------------------

      /**
       * GitHub-style paste/drop wiring for one textarea: uploads the file and
       * splices the resulting markdown at the caret position (spec 4.2).
       */
      function attachmentInput({ upload, insert, onFailure }) {
        const spliceAt = (el, markdown) => {
          const value = el.value ?? '';
          const at = el.selectionStart ?? value.length;
          const prefix = at === 0 || value[at - 1] === '\n' ? '' : '\n';
          insert(value.slice(0, at) + prefix + markdown + '\n' + value.slice(at));
        };
        return {
          onPaste: (event) => {
            const items = Array.from(event.clipboardData?.items ?? []);
            const entry = items.find((item) => typeof item.type === 'string' && item.type.startsWith('image/'));
            if (entry === undefined) return;
            event.preventDefault();
            const file = entry.getAsFile();
            if (file == null) return;
            upload(file)
              .then(({ url }) => spliceAt(event.target, `![image](${url})`))
              .catch(onFailure);
          },
          onDrop: (event) => {
            const files = Array.from(event.dataTransfer?.files ?? []);
            if (files.length === 0) return;
            event.preventDefault();
            (async () => {
              for (const file of files) {
                try {
                  const { url } = await upload(file);
                  spliceAt(event.target, file.type.startsWith('image/')
                    ? `![image](${url})`
                    : `[${file.name}](${url})`);
                } catch (error) {
                  onFailure(error);
                }
              }
            })();
          },
        };
      }

      /** Modal surface: overlay click and Escape close it. */
      function Dialog({ title, onClose, children, footer }) {
        React.useEffect(() => {
          const onKey = (event) => { if (event.key === 'Escape') onClose(); };
          window.addEventListener('keydown', onKey);
          return () => window.removeEventListener('keydown', onKey);
        }, [onClose]);
        return h('div', {
          className: 'tbp-overlay',
          onPointerDown: (event) => { if (event.target === event.currentTarget) onClose(); },
        }, h('div', { className: 'tbp-dialog', role: 'dialog', 'aria-modal': 'true' },
          h('div', { className: 'tbp-dialogHead' },
            h('h2', null, title),
            h('button', { className: 'tbp-iconBtn', onClick: onClose, 'aria-label': t('dialog.close') },
              h(ui.IconCloseOutlineRegular, { size: 16 }))),
          h('div', { className: 'tbp-dialogBody' }, children),
          footer === undefined ? null : h('div', { className: 'tbp-dialogFoot' }, footer)));
      }

      function Field({ label, hint, children }) {
        return h('div', { className: 'tbp-formRow' },
          h('label', { className: 'tbp-formLabel' }, label),
          children,
          hint === undefined ? null : h('span', { className: 'tbp-formHint' }, hint));
      }

      function Option({ value, label }) {
        return h('option', { value }, label);
      }

      /** Create/edit project dialog. */
      function ProjectDialog({ project, onClose, onSubmit, busy }) {
        const editing = project !== undefined;
        const [name, setName] = React.useState(project?.name ?? '');
        const [key, setKey] = React.useState(project?.key ?? '');
        const [keyTouched, setKeyTouched] = React.useState(editing);
        const [description, setDescription] = React.useState(project?.description ?? '');
        const [workspacePath, setWorkspacePath] = React.useState(project?.workspacePath ?? '');
        const onName = (value) => {
          setName(value);
          if (!keyTouched) setKey(value.trim().split(/[\s_-]+/).filter(Boolean).map((word) => word[0]).join('').slice(0, 3).toUpperCase());
        };
        const submit = () => onSubmit({
          name: name.trim(),
          key: key.trim().toUpperCase(),
          description: description.trim(),
          workspacePath: workspacePath.trim(),
        });
        const valid = name.trim() !== '' && /^[A-Z][A-Z0-9]{1,9}$/.test(key.trim().toUpperCase());
        return h(Dialog, {
          title: editing ? t('dialog.editProject') : t('dialog.newProject'),
          onClose,
          footer: [
            h('button', { key: 'cancel', className: 'tbp-btn', onClick: onClose }, t('dialog.cancel')),
            h('button', { key: 'save', className: 'tbp-btn tbp-btnPrimary', disabled: !valid || busy, onClick: submit },
              busy ? t('dialog.saving') : editing ? t('dialog.save') : t('dialog.create')),
          ],
        },
        h(Field, { label: t('project.name') },
          h('input', { className: 'tbp-input', value: name, onChange: (e) => onName(e.target.value), autoFocus: true })),
        h(Field, { label: t('project.key'), hint: t('project.keyHint') },
          h('input', {
            className: 'tbp-input', value: key,
            onChange: (e) => { setKeyTouched(true); setKey(e.target.value.toUpperCase()); },
            spellCheck: false,
          })),
        h(Field, { label: t('project.description') },
          h('textarea', { className: 'tbp-textarea', value: description, onChange: (e) => setDescription(e.target.value), rows: 3 })),
        h(Field, { label: t('project.workspace'), hint: t('project.workspaceHint') },
          h('input', {
            className: 'tbp-input', value: workspacePath,
            onChange: (e) => setWorkspacePath(e.target.value),
            placeholder: '/workspace/lamer', spellCheck: false,
          })));
      }

      /** People management dialog, including the "acting as" choice. */
      function PeopleDialog({ users, meId, onSetMe, onAdd, onRemove, onClose }) {
        const [draft, setDraft] = React.useState('');
        const add = () => {
          if (draft.trim() === '') return;
          onAdd(draft.trim());
          setDraft('');
        };
        return h(Dialog, { title: t('people.title'), onClose },
          h('span', { className: 'tbp-formHint' }, t('people.hint')),
          h('div', { className: 'tbp-formRow' },
            h('label', { className: 'tbp-formLabel' }, t('people.me')),
            h('select', {
              className: 'tbp-select', value: meId, onChange: (e) => onSetMe(e.target.value),
            }, users.length === 0 ? h(Option, { value: '', label: '—' }) : null,
              users.map((user) => h(Option, { key: user.id, value: user.id, label: user.name }))),
            h('span', { className: 'tbp-formHint' }, t('people.meHint'))),
          h('div', { className: 'tbp-peopleRow', style: { borderBottom: users.length === 0 ? undefined : undefined } },
            h('input', {
              className: 'tbp-input', value: draft, placeholder: t('people.addPlaceholder'),
              onChange: (e) => setDraft(e.target.value),
              onKeyDown: (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } },
            }),
            h('button', { className: 'tbp-btn', onClick: add, disabled: draft.trim() === '' }, t('people.add'))),
          users.length === 0
            ? h('span', { className: 'tbp-formHint' }, t('people.empty'))
            : h('div', null, users.map((user) => h('div', { key: user.id, className: 'tbp-peopleRow' },
              h(Avatar, { user, large: true }),
              h('span', { className: 'tbp-peopleName' }, user.name),
              meId === user.id ? h('span', { className: 'tbp-peopleMe' }, t('people.me')) : null,
              h('button', {
                className: 'tbp-iconBtn tbp-iconBtnDanger', title: t('people.remove'),
                onClick: () => onRemove(user.id), 'aria-label': t('people.remove'),
              }, h(ui.IconTrashOutlineRegular, { size: 14 }))))));
      }

      /** One group row: color picker, rename, issue count, remove. */
      function GroupRow({ group, count, onUpdate, onRemove }) {
        const [name, setName] = React.useState(group.name);
        React.useEffect(() => { setName(group.name); }, [group.name]);
        const dirty = name.trim() !== '' && name !== group.name;
        return h('div', { className: 'tbp-groupsRow' },
          h('input', {
            key: `${group.id}:${group.color}`, className: 'tbp-colorInput', type: 'color',
            defaultValue: group.color, title: group.name,
            onBlur: (event) => { if (event.target.value !== group.color) onUpdate(group.id, { color: event.target.value }); },
          }),
          h('input', {
            className: 'tbp-input tbp-groupsNameInput', value: name,
            onChange: (event) => setName(event.target.value),
            onKeyDown: (event) => { if (event.key === 'Enter' && dirty) { event.preventDefault(); onUpdate(group.id, { name: name.trim() }); } },
          }),
          h('span', { className: 'tbp-groupsCount', title: t('groups.issues', { count }) }, String(count)),
          dirty ? h('button', {
            className: 'tbp-btn', disabled: name.trim() === '',
            onClick: () => onUpdate(group.id, { name: name.trim() }),
          }, t('groups.rename')) : null,
          h('button', {
            className: 'tbp-iconBtn tbp-iconBtnDanger', title: t('groups.remove'),
            onClick: () => onRemove(group.id), 'aria-label': t('groups.remove'),
          }, h(ui.IconTrashOutlineRegular, { size: 14 })));
      }

      /** Group management for the current project. */
      function GroupsDialog({ groups, counts, onClose, onAdd, onUpdate, onRemove }) {
        const [draft, setDraft] = React.useState('');
        const add = () => {
          if (draft.trim() === '') return;
          onAdd(draft.trim());
          setDraft('');
        };
        return h(Dialog, { title: t('groups.title'), onClose },
          h('span', { className: 'tbp-formHint' }, t('groups.hint')),
          h('div', { className: 'tbp-formRow' },
            h('input', {
              className: 'tbp-input', value: draft, placeholder: t('groups.addPlaceholder'),
              onChange: (event) => setDraft(event.target.value),
              onKeyDown: (event) => { if (event.key === 'Enter') { event.preventDefault(); add(); } },
            }),
            h('button', { className: 'tbp-btn', onClick: add, disabled: draft.trim() === '' }, t('groups.add'))),
          groups.length === 0
            ? h('span', { className: 'tbp-formHint' }, t('groups.empty'))
            : h('div', null, groups.map((group) => h(GroupRow, {
              key: group.id, group, count: counts.get(group.id) ?? 0, onUpdate, onRemove,
            }))));
      }

      /** New issue dialog. */
      function NewIssueDialog({ users, groups, meId, api, projectId, onAttachmentFailure, onClose, onSubmit, busy }) {
        const [title, setTitle] = React.useState('');
        const [description, setDescription] = React.useState('');
        const [type, setType] = React.useState('task');
        const [priority, setPriority] = React.useState('medium');
        const [status, setStatus] = React.useState('todo');
        const [assigneeId, setAssigneeId] = React.useState(meId || '');
        const [groupId, setGroupId] = React.useState('');
        const [labels, setLabels] = React.useState('');
        const [dueDate, setDueDate] = React.useState('');
        const submit = () => onSubmit({
          title: title.trim(),
          description: description.trim(),
          type, priority, status,
          assigneeId: assigneeId === '' ? null : assigneeId,
          groupId: groupId === '' ? null : groupId,
          labels: labels.split(',').map((label) => label.trim()).filter(Boolean),
          dueDate: dueDate === '' ? null : dueDate,
        });
        return h(Dialog, {
          title: t('dialog.newIssue'),
          onClose,
          footer: [
            h('button', { key: 'cancel', className: 'tbp-btn', onClick: onClose }, t('dialog.cancel')),
            h('button', {
              key: 'create', className: 'tbp-btn tbp-btnPrimary',
              disabled: title.trim() === '' || busy, onClick: submit,
            }, busy ? t('dialog.saving') : t('dialog.create')),
          ],
        },
        h(Field, { label: t('issue.title') },
          h('input', { className: 'tbp-input', value: title, onChange: (e) => setTitle(e.target.value), autoFocus: true })),
        h(Field, { label: t('issue.description') },
          h('textarea', {
            className: 'tbp-textarea', value: description, rows: 4,
            onChange: (e) => setDescription(e.target.value),
            ...attachmentInput({
              upload: (file) => api.uploadAttachment(projectId, file),
              insert: setDescription,
              onFailure: onAttachmentFailure,
            }),
          })),
        h('div', { className: 'tbp-formRowInline' },
          h(Field, { label: t('issue.type') },
            h('select', { className: 'tbp-select', value: type, onChange: (e) => setType(e.target.value) },
              TYPES.map((value) => h(Option, { key: value, value, label: t(`type.${value}`) })))),
          h(Field, { label: t('issue.priority') },
            h('select', { className: 'tbp-select', value: priority, onChange: (e) => setPriority(e.target.value) },
              PRIORITIES.map((value) => h(Option, { key: value, value, label: t(`priority.${value}`) }))))),
        h('div', { className: 'tbp-formRowInline' },
          h(Field, { label: t('issue.status') },
            h('select', { className: 'tbp-select', value: status, onChange: (e) => setStatus(e.target.value) },
              STATUSES.map((value) => h(Option, { key: value, value, label: t(`status.${value}`) })))),
          h(Field, { label: t('issue.assignee') },
            h('select', { className: 'tbp-select', value: assigneeId, onChange: (e) => setAssigneeId(e.target.value) },
              h(Option, { value: '', label: t('issue.unassigned') }),
              users.map((user) => h(Option, { key: user.id, value: user.id, label: user.name }))))),
        h(Field, { label: t('issue.group') },
          h('select', {
            className: 'tbp-select', value: groupId, onChange: (event) => setGroupId(event.target.value),
          },
            h(Option, { value: '', label: t('issue.noGroup') }),
            groups.map((group) => h(Option, { key: group.id, value: group.id, label: group.name })))),
        h('div', { className: 'tbp-formRowInline' },
          h(Field, { label: t('issue.labels'), hint: t('issue.labelsHint') },
            h('input', { className: 'tbp-input', value: labels, onChange: (e) => setLabels(e.target.value), spellCheck: false })),
          h(Field, { label: t('issue.due') },
            h('input', { className: 'tbp-input', type: 'date', value: dueDate, onChange: (e) => setDueDate(e.target.value) }))));
      }

      /** Confirmation dialog for destructive actions. */
      function ConfirmDialog({ title, description, confirmLabel, onClose, onConfirm, busy }) {
        return h(Dialog, {
          title, onClose,
          footer: [
            h('button', { key: 'cancel', className: 'tbp-btn', onClick: onClose }, t('dialog.cancel')),
            h('button', {
              key: 'ok', className: 'tbp-btn tbp-btnDanger', disabled: busy, onClick: onConfirm,
            }, busy ? t('dialog.saving') : confirmLabel),
          ],
        }, h('p', { style: { margin: 0, overflowWrap: 'anywhere' } }, description));
      }

      /** One issue's editing surface: fields, comments, delete. */
      function DetailPane({ issue, project, projects, users, groups, comments, meId, api, onAttachmentFailure, onClose, actions, busy }) {
        const [draft, setDraft] = React.useState(() => draftOf(issue));
        const [comment, setComment] = React.useState('');
        const [descMode, setDescMode] = React.useState('edit');
        React.useEffect(() => { setDraft(draftOf(issue)); }, [issue.id, issue.updatedAt]);
        const dirty = !sameIssue(draft, issue);
        const assignee = users.find((user) => user.id === draft.assigneeId);
        const patch = () => ({
          title: draft.title.trim(),
          description: draft.description.trim(),
          type: draft.type,
          priority: draft.priority,
          status: draft.status,
          assigneeId: draft.assigneeId === '' ? null : draft.assigneeId,
          groupId: draft.groupId === '' ? null : draft.groupId,
          labels: draft.labelsString.split(',').map((label) => label.trim()).filter(Boolean),
          dueDate: draft.dueDate === '' ? null : draft.dueDate,
        });
        const save = () => actions.updateIssue(issue.id, patch());
        const upload = (file) => api.uploadAttachment(project.id, file);
        const descriptionInput = attachmentInput({
          upload,
          insert: (nextText) => setDraft((current) => ({ ...current, description: nextText })),
          onFailure: onAttachmentFailure,
        });
        const commentInput = attachmentInput({
          upload,
          insert: (nextText) => setComment(nextText),
          onFailure: onAttachmentFailure,
        });
        const onCommentKey = (event) => {
          if (event.key === 'Enter' && (event.metaKey || event.ctrlKey) && comment.trim() !== '') {
            event.preventDefault();
            actions.addComment(issue.id, comment.trim()).then(() => setComment(''));
          }
        };
        return h('div', { className: 'tbp-detail' },
          h('div', { className: 'tbp-detailHead' },
            h(TypeIcon, { type: draft.type, size: 16 }),
            h('span', { className: 'tbp-cardKey' }, `${project.key}-${issue.number}`),
            h(PriorityMark, { priority: draft.priority, t }),
            h('div', { className: 'tbp-detailHeadActions' },
              h('button', {
                className: 'tbp-iconBtn tbp-iconBtnDanger', title: t('issue.delete'),
                onClick: () => actions.askDeleteIssue(issue), 'aria-label': t('issue.delete'),
              }, h(ui.IconTrashOutlineRegular, { size: 15 })),
              h('button', {
                className: 'tbp-iconBtn', onClick: onClose, 'aria-label': t('dialog.close'),
              }, h(ui.IconCloseOutlineRegular, { size: 16 })))),
          h('div', { className: 'tbp-detailScroll' },
            h('input', {
              className: 'tbp-titleInput', value: draft.title,
              onChange: (e) => setDraft({ ...draft, title: e.target.value }),
            }),
            h('div', { className: 'tbp-fieldGrid' },
              h('span', { className: 'tbp-fieldLabel' }, t('issue.status')),
              h('select', { className: 'tbp-select', value: draft.status, onChange: (e) => setDraft({ ...draft, status: e.target.value }) },
                STATUSES.map((value) => h(Option, { key: value, value, label: t(`status.${value}`) }))),
              h('span', { className: 'tbp-fieldLabel' }, t('issue.priority')),
              h('select', { className: 'tbp-select', value: draft.priority, onChange: (e) => setDraft({ ...draft, priority: e.target.value }) },
                PRIORITIES.map((value) => h(Option, { key: value, value, label: t(`priority.${value}`) }))),
              h('span', { className: 'tbp-fieldLabel' }, t('issue.type')),
              h('select', { className: 'tbp-select', value: draft.type, onChange: (e) => setDraft({ ...draft, type: e.target.value }) },
                TYPES.map((value) => h(Option, { key: value, value, label: t(`type.${value}`) }))),
              h('span', { className: 'tbp-fieldLabel' }, t('issue.assignee')),
              h('span', { style: { display: 'inline-flex', alignItems: 'center', gap: '6px', justifySelf: 'start' } },
                h(Avatar, { user: assignee }),
                h('select', {
                  className: 'tbp-select', value: draft.assigneeId,
                  onChange: (e) => setDraft({ ...draft, assigneeId: e.target.value }),
                },
                  h(Option, { value: '', label: t('issue.unassigned') }),
                  users.map((user) => h(Option, { key: user.id, value: user.id, label: user.name })))),
              h('span', { className: 'tbp-fieldLabel' }, t('issue.project')),
              h('select', {
                className: 'tbp-select', value: issue.projectId,
                onChange: (event) => actions.askMoveIssue(issue, event.target.value),
              },
                projects.map((item) => h(Option, { key: item.id, value: item.id, label: `${item.key} — ${item.name}` }))),
              h('span', { className: 'tbp-fieldLabel' }, t('issue.group')),
              h('select', {
                className: 'tbp-select', value: draft.groupId,
                onChange: (event) => setDraft({ ...draft, groupId: event.target.value }),
              },
                h(Option, { value: '', label: t('issue.noGroup') }),
                groups.map((group) => h(Option, { key: group.id, value: group.id, label: group.name }))),
              h('span', { className: 'tbp-fieldLabel' }, t('issue.labels')),
              h('input', {
                className: 'tbp-input', value: draft.labelsString, spellCheck: false,
                onChange: (e) => setDraft({ ...draft, labelsString: e.target.value }),
              }),
              h('span', { className: 'tbp-fieldLabel' }, t('issue.due')),
              h('input', {
                className: 'tbp-input', type: 'date', value: draft.dueDate,
                onChange: (e) => setDraft({ ...draft, dueDate: e.target.value }),
              })),
            h('div', { className: 'tbp-formRow' },
              h('div', { className: 'tbp-descHead' },
                h('label', { className: 'tbp-formLabel' }, t('issue.description')),
                h('span', { className: 'tbp-mdTabs', role: 'tablist' },
                  h('button', {
                    type: 'button', role: 'tab', 'aria-selected': descMode === 'edit',
                    className: `tbp-mdTab${descMode === 'edit' ? ' tbp-mdTabActive' : ''}`,
                    onClick: () => setDescMode('edit'),
                  }, t('issue.edit')),
                  h('button', {
                    type: 'button', role: 'tab', 'aria-selected': descMode === 'preview',
                    className: `tbp-mdTab${descMode === 'preview' ? ' tbp-mdTabActive' : ''}`,
                    onClick: () => setDescMode('preview'),
                  }, t('issue.preview')))),
              descMode === 'edit'
                ? h('textarea', {
                  className: 'tbp-textarea', value: draft.description, rows: 5,
                  onChange: (e) => setDraft({ ...draft, description: e.target.value }),
                  onKeyDown: (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && dirty) { e.preventDefault(); save(); } },
                  onPaste: descriptionInput.onPaste,
                  onDrop: descriptionInput.onDrop,
                })
                : h('div', { className: 'tbp-mdPreview' }, h(Markdown, { text: draft.description }))),
            h('span', { className: 'tbp-metaLine' },
              `${t('issue.created', { when: showDate(issue.createdAt) })} · ${t('issue.updated', { when: showTime(issue.updatedAt) })}`),
            h('div', { className: 'tbp-commentList' },
              h('span', { className: 'tbp-fieldLabel' }, t('issue.comments')),
              comments.length === 0 ? h('span', { className: 'tbp-formHint' }, t('issue.noComments')) : null,
              comments.map((item) => {
                const author = users.find((user) => user.id === item.authorId);
                return h('div', { key: item.id, className: 'tbp-comment' },
                  h(Avatar, { user: author }),
                  h('div', { className: 'tbp-commentBody' },
                    h('div', { className: 'tbp-commentHead' },
                      h('span', { className: 'tbp-commentAuthor' }, author?.name ?? t('issue.commentAuthor')),
                      h('span', { className: 'tbp-commentTime' }, showTime(item.createdAt))),
                    h('div', { className: 'tbp-commentText' }, h(Markdown, { text: item.text }))),
                  h('button', {
                    className: 'tbp-iconBtn tbp-iconBtnDanger tbp-commentRemove',
                    onClick: () => actions.deleteComment(item.id), 'aria-label': t('people.remove'),
                  }, h(ui.IconCloseOutlineRegular, { size: 12 })));
              })),
            h('div', { className: 'tbp-commentForm' },
              h('textarea', {
                className: 'tbp-textarea', rows: 2, value: comment,
                placeholder: t('issue.commentPlaceholder'),
                onChange: (e) => setComment(e.target.value),
                onKeyDown: onCommentKey,
                onPaste: commentInput.onPaste,
                onDrop: commentInput.onDrop,
              }),
              h('div', { className: 'tbp-commentFormActions' },
                h('button', {
                  className: 'tbp-btn tbp-btnPrimary',
                  disabled: comment.trim() === '' || busy || meId === '',
                  onClick: async () => {
                    await actions.addComment(issue.id, comment.trim());
                    setComment('');
                  },
                }, t('issue.commentSend'))))),
          dirty ? h('div', { className: 'tbp-saveFooter' },
            h('span', { className: 'tbp-saveNotice' }, t('detail.unsaved')),
            h('button', { className: 'tbp-btn', onClick: () => setDraft(draftOf(issue)) }, t('dialog.cancel')),
            h('button', { className: 'tbp-btn tbp-btnPrimary', disabled: busy, onClick: save },
              busy ? t('dialog.saving') : t('dialog.save'))) : null);
      }

      const draftOf = (issue) => ({
        title: issue.title,
        description: issue.description ?? '',
        type: issue.type,
        priority: issue.priority,
        status: issue.status,
        assigneeId: issue.assigneeId ?? '',
        groupId: issue.groupId ?? '',
        labelsString: (issue.labels ?? []).join(', '),
        dueDate: issue.dueDate ?? '',
      });

      // -------------------------------------------------------------------
      // The board page
      // -------------------------------------------------------------------

      function BoardPage({ api: pageApi }) {
        const [data, setData] = React.useState(null);
        const [failure, setFailure] = React.useState(null);
        const [projectId, setProjectId] = React.useState(() => localStorage.getItem(PROJECT_KEY) || '');
        const [filters, setFilters] = React.useState({ search: '', assignee: '', priority: '', type: '', label: '', group: '' });
        const [meId, setMeId] = React.useState(() => localStorage.getItem(ME_KEY) || '');
        const [detailId, setDetailId] = React.useState(null);
        const [dialog, setDialog] = React.useState(null);
        const [busy, setBusy] = React.useState(false);
        const [notice, setNotice] = React.useState(null);
        const [drag, setDrag] = React.useState(null);
        const [dropStatus, setDropStatus] = React.useState(null);

        const notify = (text) => setNotice({ text, seq: Date.now() });
        const onAttachmentFailure = (error) => notify(t('notice.uploadFailed', {
          reason: error instanceof Error ? error.message : String(error),
        }));
        React.useEffect(() => {
          if (notice === null) return;
          const timer = setTimeout(() => setNotice(null), 6000);
          return () => clearTimeout(timer);
        }, [notice]);

        const reload = React.useCallback(async () => {
          try {
            const fresh = await pageApi.load();
            setData(fresh);
            setFailure(null);
          } catch (error) {
            setFailure(error);
          }
        }, [pageApi]);

        React.useEffect(() => { reload(); }, [reload]);

        const run = React.useCallback(async (work) => {
          setBusy(true);
          try {
            await work();
            await reload();
            return true;
          } catch (error) {
            notify(t('notice.actionFailed', { reason: error instanceof Error ? error.message : String(error) }));
            return false;
          } finally {
            setBusy(false);
          }
        }, [reload]);

        const chooseProject = (id) => {
          setProjectId(id);
          setDetailId(null);
          if (id === '') localStorage.removeItem(PROJECT_KEY);
          else localStorage.setItem(PROJECT_KEY, id);
        };
        const chooseMe = (id) => {
          setMeId(id);
          if (id === '') localStorage.removeItem(ME_KEY);
          else localStorage.setItem(ME_KEY, id);
        };

        // ----- derived data -----
        const projects = data?.projects ?? [];
        const users = data?.users ?? [];
        const project = projects.find((item) => item.id === projectId) ?? projects[0];
        const projectIssues = data === null ? [] : data.issues.filter((item) => item.projectId === project?.id);
        const labels = [...new Set(projectIssues.flatMap((item) => item.labels ?? []))].sort();
        const groups = data === null ? [] : data.groups.filter((item) => item.projectId === project?.id);
        const groupById = new Map(groups.map((item) => [item.id, item]));
        const groupCounts = new Map(groups.map((item) => [item.id, projectIssues.filter((issue) => issue.groupId === item.id).length]));
        const userOf = (id) => users.find((user) => user.id === id);

        const filtered = projectIssues.filter((issue) => {
          if (filters.assignee !== '') {
            if (filters.assignee === 'none' ? issue.assigneeId != null : issue.assigneeId !== filters.assignee) return false;
          }
          if (filters.priority !== '' && issue.priority !== filters.priority) return false;
          if (filters.type !== '' && issue.type !== filters.type) return false;
          if (filters.label !== '' && !(issue.labels ?? []).includes(filters.label)) return false;
          if (filters.group !== '') {
            if (filters.group === 'none' ? issue.groupId != null : issue.groupId !== filters.group) return false;
          }
          if (filters.search !== '') {
            const needle = filters.search.toLowerCase();
            const haystack = [
              issue.title, issue.description ?? '', `${project?.key}-${issue.number}`,
              ...(issue.labels ?? []), userOf(issue.assigneeId)?.name ?? '',
            ].join('\n').toLowerCase();
            if (!haystack.includes(needle)) return false;
          }
          return true;
        });
        const columns = STATUSES.map((status) => ({
          status,
          issues: filtered.filter((issue) => issue.status === status)
            .sort((a, b) => (PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority]) || (b.number - a.number)),
        }));
        const detailIssue = detailId === null ? null : data?.issues.find((item) => item.id === detailId && item.projectId === project?.id) ?? null;
        const detailComments = detailIssue === null ? [] : (data?.comments ?? [])
          .filter((item) => item.issueId === detailIssue.id)
          .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
        const filtersActive = filters.search !== '' || filters.assignee !== '' || filters.priority !== ''
          || filters.type !== '' || filters.label !== '' || filters.group !== '';

        // ----- actions -----
        const actions = {
          updateIssue: (id, patch) => run(() => pageApi.updateIssue(id, patch)).then(() => undefined),
          askDeleteIssue: (issue) => setDialog({ kind: 'confirm', issue }),
          askMoveIssue: (issue, projectId) => setDialog({ kind: 'move', issue, projectId }),
          deleteIssue: (id) => run(() => pageApi.deleteIssue(id)).then((ok) => { if (ok && detailId === id) setDetailId(null); }),
          addComment: async (issueId, text) => {
            await run(() => pageApi.createComment({ issueId, authorId: meId || null, text }));
          },
          deleteComment: (id) => run(() => pageApi.deleteComment(id)).then(() => undefined),
        };

        // ----- render -----
        if (data === null && failure === null) return h('div', { className: 'tbp-page' }, h('div', { className: 'tbp-loading' }, '…'));
        if (failure !== null && data === null) {
          return h('div', { className: 'tbp-page' },
            h('div', { className: 'tbp-empty' },
              h('h2', null, t('panel')),
              h('p', null, t('notice.loadFailed', { reason: failure.message })),
              h('button', { className: 'tbp-btn tbp-btnPrimary', onClick: reload }, t('head.refresh'))));
        }

        const openNewIssue = () => setDialog({ kind: 'issue' });
        const openNewProject = () => setDialog({ kind: 'project' });
        const openEditProject = () => setDialog({ kind: 'project', project });
        const openPeople = () => setDialog({ kind: 'people' });
        const openGroups = () => setDialog({ kind: 'groups' });
        const askDeleteProject = () => setDialog({ kind: 'confirmProject' });

        return h('div', { className: 'tbp-page' },
          h('div', { className: 'tbp-head' },
            h('div', { className: 'tbp-headTitle' },
              h('h1', null, project ? project.name : t('panel')),
              project ? h('span', { className: 'tbp-keyChip' }, project.key) : null),
            project?.workspacePath ? h('span', { className: 'tbp-wsChip' }, t('head.workspace', { path: project.workspacePath })) : null,
            h('div', { className: 'tbp-headActions' },
              h('select', {
                className: 'tbp-select', value: project?.id ?? '',
                onChange: (e) => chooseProject(e.target.value),
                'aria-label': t('head.projects'),
              },
                h(Option, { value: '', label: t('project.selectPlaceholder') }),
                projects.map((item) => h(Option, { key: item.id, value: item.id, label: `${item.key} — ${item.name}` }))),
              project ? h('button', { className: 'tbp-iconBtn', title: t('head.editProject'), onClick: openEditProject, 'aria-label': t('head.editProject') },
                h(ui.IconEditOutlineRegular, { size: 15 })) : null,
              project ? h('button', { className: 'tbp-iconBtn tbp-iconBtnDanger', title: t('head.deleteProject'), onClick: askDeleteProject, 'aria-label': t('head.deleteProject') },
                h(ui.IconTrashOutlineRegular, { size: 15 })) : null,
              h('button', { className: 'tbp-iconBtn', title: t('head.people'), onClick: openPeople, 'aria-label': t('head.people') },
                h(ui.IconUsersOutlineRegular, { size: 15 })),
              project ? h('button', { className: 'tbp-iconBtn', title: t('groups.title'), onClick: openGroups, 'aria-label': t('groups.title') },
                h(ui.IconFlatListOutlineRegular, { size: 15 })) : null,
              h('button', { className: 'tbp-iconBtn', title: t('head.refresh'), onClick: reload, 'aria-label': t('head.refresh') },
                h(ui.IconRefreshOutlineRegular, { size: 15 })),
              h('button', { className: 'tbp-btn tbp-btnPrimary', onClick: openNewIssue, disabled: project === undefined },
                h(ui.IconPlusOutlineRegular, { size: 14 }), t('head.newIssue')),
              h('button', { className: 'tbp-btn', onClick: openNewProject }, t('head.newProject')))),
          project === undefined ? h('div', { className: 'tbp-body' },
            h('div', { className: 'tbp-empty' },
              h('h2', null, t('empty.noProjects')),
              h('button', { className: 'tbp-btn tbp-btnPrimary', onClick: openNewProject }, t('empty.noProjectsAction')))) : [
            h('div', { key: 'toolbar', className: 'tbp-toolbar' },
              h('div', { className: 'tbp-search' },
                h(ui.IconSearchOutlineRegular, { size: 14 }),
                h('input', {
                  value: filters.search, placeholder: t('filter.search'),
                  onChange: (e) => setFilters({ ...filters, search: e.target.value }),
                })),
              h('span', { className: 'tbp-toolbarLabel' }, `${t('me.label')}:`),
              h('select', {
                className: 'tbp-select', value: meId, onChange: (e) => chooseMe(e.target.value),
                'aria-label': t('me.label'),
              }, users.length === 0 ? h(Option, { value: '', label: '—' }) : null,
                users.map((user) => h(Option, { key: user.id, value: user.id, label: user.name }))),
              h('span', { className: 'tbp-toolbarLabel' }, `${t('filter.assignee')}:`),
              h('select', {
                className: 'tbp-select', value: filters.assignee,
                onChange: (e) => setFilters({ ...filters, assignee: e.target.value }),
              },
                h(Option, { value: '', label: t('filter.any') }),
                h(Option, { value: 'none', label: t('filter.unassigned') }),
                users.map((user) => h(Option, { key: user.id, value: user.id, label: user.name }))),
              h('span', { className: 'tbp-toolbarLabel' }, `${t('filter.priority')}:`),
              h('select', {
                className: 'tbp-select', value: filters.priority,
                onChange: (e) => setFilters({ ...filters, priority: e.target.value }),
              },
                h(Option, { value: '', label: t('filter.any') }),
                PRIORITIES.map((value) => h(Option, { key: value, value, label: t(`priority.${value}`) }))),
              h('span', { className: 'tbp-toolbarLabel' }, `${t('filter.type')}:`),
              h('select', {
                className: 'tbp-select', value: filters.type,
                onChange: (e) => setFilters({ ...filters, type: e.target.value }),
              },
                h(Option, { value: '', label: t('filter.any') }),
                TYPES.map((value) => h(Option, { key: value, value, label: t(`type.${value}`) }))),
              labels.length > 0 ? h('span', { className: 'tbp-toolbarLabel' }, `${t('filter.label')}:`) : null,
              labels.length > 0 ? h('select', {
                className: 'tbp-select', value: filters.label,
                onChange: (e) => setFilters({ ...filters, label: e.target.value }),
              },
                h(Option, { value: '', label: t('filter.any') }),
                labels.map((value) => h(Option, { key: value, value, label: value }))) : null,
              groups.length > 0 ? h('span', { className: 'tbp-toolbarLabel' }, `${t('filter.group')}:`) : null,
              groups.length > 0 ? h('select', {
                className: 'tbp-select', value: filters.group,
                onChange: (e) => setFilters({ ...filters, group: e.target.value }),
              },
                h(Option, { value: '', label: t('filter.any') }),
                h(Option, { value: 'none', label: t('filter.noGroup') }),
                groups.map((group) => h(Option, { key: group.id, value: group.id, label: group.name }))) : null,
              filtersActive ? h('button', {
                className: 'tbp-filterClear', onClick: () => setFilters({ search: '', assignee: '', priority: '', type: '', label: '', group: '' }),
              }, t('filter.clear')) : null),
            h('div', { key: 'body', className: 'tbp-body' },
              h('div', { className: 'tbp-board' },
                columns.map(({ status, issues }) => h('div', {
                  key: status,
                  className: `tbp-col${dropStatus === status && drag !== null ? ' tbp-colDrop' : ''}`,
                },
                  h('div', { className: 'tbp-colHead' },
                    h('span', { className: 'tbp-statusDot', style: { background: STATUS_TONE[status] } }),
                    t(`status.${status}`),
                    h('span', { className: 'tbp-colCount' }, String(issues.length))),
                  h('div', {
                    className: 'tbp-colBody',
                    onDragOver: (event) => { event.preventDefault(); setDropStatus(status); },
                    onDragLeave: () => { setDropStatus((current) => (current === status ? null : current)); },
                    onDrop: (event) => {
                      event.preventDefault();
                      setDropStatus(null);
                      const id = drag;
                      setDrag(null);
                      if (id === null) return;
                      const issue = projectIssues.find((item) => item.id === id);
                      if (issue !== undefined && issue.status !== status) actions.updateIssue(id, { status });
                    },
                  },
                    issues.length === 0 ? h('div', { className: 'tbp-colEmpty' },
                      projectIssues.length === 0 ? t('board.emptyProject') : '—') : null,
                    issues.map((issue) => h(IssueCard, {
                      key: issue.id, issue, project, user: userOf(issue.assigneeId), group: groupById.get(issue.groupId), t,
                      dragging: drag === issue.id,
                      onDragStart: () => setDrag(issue.id),
                      onDragEnd: () => { setDrag(null); setDropStatus(null); },
                      onOpen: () => setDetailId(issue.id),
                    })))),
              ),
              detailIssue !== null && project !== undefined ? h(DetailPane, {
                key: 'detail', issue: detailIssue, project, projects, users, groups, comments: detailComments, meId, busy,
                api: pageApi, onAttachmentFailure,
                onClose: () => setDetailId(null), actions,
              }) : null)),
          ],
          dialog !== undefined && dialog !== null ? renderDialog() : null,
          notice !== null ? h('div', { key: notice.seq, className: 'tbp-notice' }, notice.text) : null);

        function renderDialog() {
          if (dialog.kind === 'project') {
            return h(ProjectDialog, {
              key: 'project', project: dialog.project, busy,
              onClose: () => setDialog(null),
              onSubmit: async (fields) => {
                const ok = dialog.project === undefined
                  ? await run(async () => {
                    const { project: created } = await pageApi.createProject(fields);
                    chooseProject(created.id);
                  })
                  : await run(() => pageApi.updateProject({ id: dialog.project.id, ...fields }));
                if (ok) setDialog(null);
              },
            });
          }
          if (dialog.kind === 'issue') {
            return h(NewIssueDialog, {
              key: 'issue', users, groups, meId, busy,
              api: pageApi, projectId: project.id, onAttachmentFailure,
              onClose: () => setDialog(null),
              onSubmit: async (fields) => {
                const ok = await run(async () => {
                  const { issue } = await pageApi.createIssue({ ...fields, projectId: project.id });
                  setDetailId(issue.id);
                });
                if (ok) setDialog(null);
              },
            });
          }
          if (dialog.kind === 'groups') {
            return h(GroupsDialog, {
              key: 'groups', groups, counts: groupCounts,
              onAdd: (name) => run(() => pageApi.createGroup({ projectId: project.id, name })),
              onUpdate: (id, patch) => run(() => pageApi.updateGroup({ id, ...patch })),
              onRemove: (id) => run(() => pageApi.deleteGroup(id)),
              onClose: () => setDialog(null),
            });
          }
          if (dialog.kind === 'people') {
            return h(PeopleDialog, {
              key: 'people', users, meId,
              onSetMe: chooseMe,
              onAdd: (name) => run(() => pageApi.createUser(name)),
              onRemove: (id) => run(() => pageApi.deleteUser(id)),
              onClose: () => setDialog(null),
            });
          }
          if (dialog.kind === 'move') {
            const target = projects.find((item) => item.id === dialog.projectId);
            if (target === undefined || target.id === project.id) return null;
            return h(ConfirmDialog, {
              key: 'move', busy,
              title: t('issue.moveTitle', { key: `${project.key}-${dialog.issue.number}` }),
              description: t('issue.moveDesc', {
                project: target.name,
                newKey: `${target.key}-${target.counter + 1}`,
              }),
              confirmLabel: t('issue.move'),
              onClose: () => setDialog(null),
              onConfirm: async () => {
                const ok = await run(() => pageApi.moveIssue(dialog.issue.id, target.id));
                if (ok) setDialog(null);
              },
            });
          }
          if (dialog.kind === 'confirm') {
            const issue = dialog.issue;
            return h(ConfirmDialog, {
              key: 'confirm', busy,
              title: t('issue.deleteTitle', { key: `${project.key}-${issue.number}` }),
              description: t('issue.deleteDesc'),
              confirmLabel: t('confirm.delete'),
              onClose: () => setDialog(null),
              onConfirm: async () => {
                const ok = await actions.deleteIssue(issue.id).then(() => true).catch(() => false);
                if (ok) setDialog(null);
              },
            });
          }
          if (dialog.kind === 'confirmProject') {
            return h(ConfirmDialog, {
              key: 'confirmProject', busy,
              title: t('project.deleteTitle'),
              description: t('project.deleteDesc', { name: project.name }),
              confirmLabel: t('confirm.delete'),
              onClose: () => setDialog(null),
              onConfirm: async () => {
                const ok = await run(async () => {
                  await pageApi.deleteProject(project.id);
                  chooseProject('');
                });
                if (ok) setDialog(null);
              },
            });
          }
          return null;
        }
      }

      /** One kanban card. */
      function IssueCard({ issue, project, user, group, t, dragging, onDragStart, onDragEnd, onOpen }) {
        const overdue = issue.dueDate !== null && issue.dueDate < today();
        return h('div', {
          className: `tbp-card${dragging ? ' tbp-cardDragging' : ''}${issue.status === 'done' ? ' tbp-cardDone' : ''}`,
          draggable: true,
          tabIndex: 0,
          role: 'button',
          onDragStart: (event) => { event.dataTransfer.effectAllowed = 'move'; onDragStart(); },
          onDragEnd,
          onClick: onOpen,
          onKeyDown: (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onOpen(); } },
        },
          h('div', { className: 'tbp-cardTop' },
            h(TypeIcon, { type: issue.type }),
            h('span', { className: 'tbp-cardKey' }, `${project.key}-${issue.number}`),
            h(PriorityMark, { priority: issue.priority, t }),
            issue.dueDate !== null ? h('span', {
              className: `tbp-cardDue${overdue ? ' tbp-cardDueOverdue' : ''}`,
              title: overdue ? t('issue.dueOverdue') : undefined,
            }, `${showDate(issue.dueDate)}${overdue ? ` · ${t('issue.dueOverdue')}` : ''}`) : null),
          h('div', { className: 'tbp-cardTitle' }, issue.title),
          (issue.labels ?? []).length > 0 || user !== undefined || group !== undefined ? h('div', { className: 'tbp-cardFoot' },
            group !== undefined ? h('span', { key: 'group', className: 'tbp-groupChip' },
              h('span', { className: 'tbp-groupDot', style: { background: group.color } }),
              group.name) : null,
            (issue.labels ?? []).map((label) => h('span', { key: label, className: 'tbp-labelChip' }, label)),
            user !== undefined ? h('span', { style: { marginLeft: (issue.labels ?? []).length > 0 || group !== undefined ? 'auto' : undefined } },
              h(Avatar, { user })) : null) : null);
      }

      /** The sidebar entry's decorative icon; the sidebar owns its label. */
      function PanelIcon({ size }) {
        return h(ui.IconChecklistOutlineRegular, { size });
      }

      ctx.slots.inject('main', () => ctx.slots.register({
        name: 'main',
        key: PANEL_ID,
        locale: NS,
        inject: () => ({ api, t }),
      }, BoardPage), 'task-board: main panel');

      ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
        name: 'sidebar.panellist',
        id: PANEL_ID,
        order: 11,
        locale: NS,
        label: () => t('panel'),
      }, PanelIcon), 'task-board: sidebar entry');
    }

    return { inject: ['slots', 'locale'], apply, Markdown };
  }
});
