// The main page: projects to the left, the selected project to the right, transfers at the bottom.
import { api } from '../api.js';
import { el, loading, message } from '../dom.js';
import { createProjectView } from './create-project.js';
import { projectView } from './project.js';
import { transfersPanel } from './transfers.js';

export function mainView({ user, settings, onLoggedOut }) {
  const allowed = settings.features.filter((f) => !f.roles || f.roles.includes(user.role));
  const canCreate = ['Unit Admin', 'Unit Personnel'].includes(user.role);
  const environment = settings.environments.find((e) => e.id === settings.environment);

  let projects = [];
  let selected = null;
  const list = el('nav.projects', { 'aria-label': 'Projects' });
  const content = el('main.content');
  const search = el('input', {
    type: 'search',
    placeholder: 'Search projects',
    'aria-label': 'Search projects',
    oninput: renderList,
  });

  const show = (view) => content.replaceChildren(view);

  function renderList() {
    const query = search.value.trim().toLowerCase();
    const visible = projects.filter((p) => `${p.title} ${p.id} ${p.pi}`.toLowerCase().includes(query));
    list.replaceChildren(
      ...visible.map((project) =>
        el(
          `button.project${project.id === selected ? '.selected' : ''}`,
          { type: 'button', onclick: () => openProject(project) },
          el('span.title', {}, project.title),
          el('span.meta', {}, `${project.id} · ${project.status}`),
        ),
      ),
    );
    if (!visible.length) list.append(el('p.hint', {}, projects.length ? 'No matches.' : 'No active projects.'));
  }

  async function refresh() {
    if (!projects.length) list.replaceChildren(loading('Loading projects…'));
    try {
      projects = await api('listProjects');
      renderList();
    } catch (err) {
      list.replaceChildren(message('error', err.message));
    }
  }

  function openProject(project, tab) {
    selected = project.id;
    renderList();
    show(projectView({ project, features: allowed.filter((f) => f.area === 'project'), settings, transfers, tab }));
  }

  function openOther(view) {
    selected = null;
    renderList();
    show(view);
  }

  function openCreate() {
    openOther(
      createProjectView({
        onCreated: async (id, notes) => {
          await refresh();
          const project = projects.find((p) => p.id === id);
          if (!project) return show(message('success', `Project ${id} was created.`));
          openProject(project, 'upload');
          content.prepend(message('success', [`Project ${id} was created.`, ...notes].join('\n')));
        },
      }),
    );
  }

  const transfers = transfersPanel({
    // The size and "last updated" of the project have changed
    onUploaded: refresh,
  });

  const welcome = el('.empty', {}, el('h2', {}, 'Select a project'), el('p', {}, 'Choose a project in the list to see, download or upload files.'));
  show(welcome);
  refresh();

  return el(
    '.layout',
    {},
    el(
      'header.top',
      {},
      el('strong', {}, 'Data Delivery System'),
      el(`span.badge${environment.id === 'production' ? '' : '.test'}`, {}, environment.label),
      el('span.spacer'),
      el('span.user', {}, `${user.name || user.username} · ${user.role}`),
      el(
        'button',
        {
          type: 'button',
          onclick: async () => {
            try {
              await api('logout');
              onLoggedOut();
            } catch (err) {
              content.prepend(message('error', err.message));
            }
          },
        },
        'Log out',
      ),
    ),
    el(
      'aside.sidebar',
      {},
      canCreate && el('button.primary', { type: 'button', onclick: openCreate }, 'New project'),
      el('.row', {}, search, el('button', { type: 'button', title: 'Refresh', 'aria-label': 'Refresh', onclick: refresh }, '↻')),
      list,
      el(
        'nav.admin',
        { 'aria-label': 'Other' },
        allowed
          .filter((f) => f.area === 'admin')
          .map((f) =>
            el(
              'button.nav',
              { type: 'button', onclick: () => openOther(comingLater(f)) },
              f.label,
              !f.ready && el('span.tbd', {}, 'TBD'),
            ),
          ),
      ),
    ),
    content,
    transfers.node,
  );
}

export const comingLater = (feature) =>
  el(
    '.empty',
    {},
    el('h2', {}, feature.label),
    el('p', {}, 'This is not part of the proof of concept yet. For now, use the command line:'),
    el('code', {}, feature.command),
  );
