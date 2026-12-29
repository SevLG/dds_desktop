import { api } from '../api.js';
import { checkbox, el, field, message, plural } from '../dom.js';

export function uploadView({ project, transfers }) {
  let paths = [];
  const list = el('ul.paths');
  const status = el('div');
  const folder = el('input', { type: 'text', placeholder: 'For example: results/2026' });
  const overwrite = checkbox('Replace files that have already been uploaded');
  const button = el('button.primary', { type: 'button', onclick: upload }, 'Upload');

  function add(added) {
    paths = [...new Set([...paths, ...added.filter(Boolean)])];
    render();
  }

  function render() {
    list.replaceChildren(
      ...paths.map((path) =>
        el(
          'li',
          {},
          el('span.path', {}, path),
          el(
            'button.link',
            {
              type: 'button',
              'aria-label': `Remove ${path}`,
              onclick: () => {
                paths = paths.filter((p) => p !== path);
                render();
              },
            },
            'Remove',
          ),
        ),
      ),
    );
    button.disabled = !paths.length;
    button.textContent = paths.length ? `Upload ${plural(paths.length, 'item')}` : 'Upload';
  }

  async function upload() {
    status.replaceChildren();
    button.disabled = true;
    try {
      transfers.add(
        await api('upload', {
          project: project.id,
          paths,
          folder: folder.value,
          overwrite: overwrite.input.checked,
        }),
      );
      paths = [];
    } catch (err) {
      status.replaceChildren(message('error', err.message));
    }
    render();
  }

  const choose = (kind) => async () => add(await api('chooseUpload', kind));
  const drop = el(
    '.drop',
    {
      ondragover: (event) => {
        event.preventDefault();
        drop.classList.add('over');
      },
      ondragleave: () => drop.classList.remove('over'),
      ondrop: (event) => {
        event.preventDefault();
        drop.classList.remove('over');
        add([...event.dataTransfer.files].map((file) => window.dds.droppedPath(file)));
      },
    },
    el('p', {}, 'Drag files or folders here, or'),
    el(
      '.row',
      {},
      el('button', { type: 'button', onclick: choose('files') }, 'Choose files'),
      el('button', { type: 'button', onclick: choose('folders') }, 'Choose folders'),
    ),
  );

  render();
  return el(
    'div',
    {},
    drop,
    list,
    field('Folder in the project (optional)', folder),
    overwrite.node,
    el('p.hint', {}, 'Files are compressed and encrypted on this computer before they are uploaded, which temporarily needs extra disk space.'),
    status,
    button,
  );
}
