// The contents of a project, and downloading all or some of it.
import { api } from '../api.js';
import { checkbox, el, formatSize, loading, message, plural } from '../dom.js';

export function filesView({ project, settings, transfers }) {
  const tree = el('.tree');
  const status = el('div');
  const verify = checkbox('Verify checksums after the download (slower)');
  const folder = el('span.path', {}, settings.downloadDir);
  const selectedPaths = new Set();
  let nodes = [];

  const button = el('button.primary', { type: 'button', onclick: download }, 'Download everything');

  function updateButton() {
    button.textContent = selectedPaths.size
      ? `Download ${plural(selectedPaths.size, 'selected item')}`
      : 'Download everything';
  }

  /** Number of files in the selection, or in the whole project if nothing is selected. */
  function countFiles(list = nodes, all = !selectedPaths.size) {
    return list.reduce((sum, node) => {
      if (all || selectedPaths.has(node.path)) return sum + node.files;
      return sum + (node.folder ? countFiles(node.children, false) : 0);
    }, 0);
  }

  async function download() {
    status.replaceChildren();
    button.disabled = true;
    try {
      transfers.add(
        await api('download', {
          project: project.id,
          paths: selectedPaths.size ? [...selectedPaths] : null,
          verify: verify.input.checked,
          totalFiles: countFiles(),
        }),
      );
    } catch (err) {
      status.replaceChildren(message('error', err.message));
    }
    button.disabled = false;
  }

  /** A selected folder includes everything in it, so only the folder itself is remembered. */
  function row(node, locked = false) {
    const box = el('input', {
      type: 'checkbox',
      checked: locked || selectedPaths.has(node.path),
      disabled: locked,
      'aria-label': `Select ${node.name}`,
      onclick: (event) => event.stopPropagation(),
      onchange: () => {
        for (const path of selectedPaths) {
          if (path.startsWith(`${node.path}/`)) selectedPaths.delete(path);
        }
        if (box.checked) selectedPaths.add(node.path);
        else selectedPaths.delete(node.path);
        updateButton();
        // Redraw the contents of the folder
        if (node.folder && children.childElementCount) fill();
      },
    });
    const info = node.folder ? `${plural(node.files, 'file')}, ${formatSize(node.size)}` : formatSize(node.size);
    const line = [box, el('span.name', {}, node.folder ? `${node.name}/` : node.name), el('span.size', {}, info)];
    if (!node.folder) return el('.file', {}, line);

    const children = el('.children');
    const fill = () => children.replaceChildren(...node.children.map((c) => row(c, locked || box.checked)));
    // Only draw the contents when the folder is opened, since projects can have many files
    return el(
      'details',
      {
        ontoggle: (event) => {
          if (event.target.open) fill();
        },
      },
      el('summary', {}, line),
      children,
    );
  }

  async function load() {
    selectedPaths.clear();
    updateButton();
    tree.replaceChildren(loading('Loading files…'));
    try {
      nodes = await api('listFiles', project.id);
      tree.replaceChildren(...nodes.map((node) => row(node)));
      if (!nodes.length) tree.append(el('p.hint', {}, 'This project has no files yet.'));
      button.disabled = !nodes.length;
    } catch (err) {
      tree.replaceChildren(message('error', err.message));
    }
  }

  load();
  return el(
    'div',
    {},
    el('.row', {}, el('h3', {}, 'Files'), el('span.spacer'), el('button', { type: 'button', onclick: load }, 'Refresh')),
    tree,
    el('h3', {}, 'Download'),
    el('p', {}, 'Save to: ', folder, ' ', el(
      'button.link',
      {
        type: 'button',
        onclick: async () => {
          Object.assign(settings, await api('chooseDownloadDir'));
          folder.textContent = settings.downloadDir;
        },
      },
      'Change',
    )),
    el('p.hint', {}, 'Each download gets its own new folder there.'),
    verify.node,
    status,
    button,
  );
}
