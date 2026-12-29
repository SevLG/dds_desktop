// One project, with a tab for each feature in src/main/features.js.
import { el } from '../dom.js';
import { filesView } from './files.js';
import { comingLater } from './main.js';
import { uploadView } from './upload.js';

const VIEWS = { files: filesView, upload: uploadView };

export function projectView({ project, features, settings, transfers, tab = 'files' }) {
  const panel = el('.panel');
  const tabs = el('.tabs', { role: 'tablist' });

  function open(id) {
    const feature = features.find((f) => f.id === id) || features[0];
    tabs.replaceChildren(
      ...features.map((f) =>
        el(
          'button.tab',
          { type: 'button', role: 'tab', 'aria-selected': String(f === feature), onclick: () => open(f.id) },
          f.label,
          !f.ready && el('span.tbd', {}, 'TBD'),
        ),
      ),
    );
    const view = feature.ready ? VIEWS[feature.id] : null;
    panel.replaceChildren(view ? view({ project, settings, transfers }) : comingLater(feature));
  }

  open(tab);
  return el(
    '.page',
    {},
    el('h2', {}, project.title),
    el('p.meta', {}, `${project.id} · ${project.status} · PI: ${project.pi} · Updated ${project.updated}`),
    tabs,
    panel,
  );
}
