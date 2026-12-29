// The panel at the bottom with running and finished transfers.
import { el, loading, message } from '../dom.js';
import { api } from '../api.js';

const TITLES = {
  upload: { running: 'Uploading to', cancelling: 'Stopping upload to', done: 'Uploaded to', failed: 'Upload failed:', cancelled: 'Upload cancelled:' },
  download: { running: 'Downloading from', cancelling: 'Stopping download from', done: 'Downloaded from', failed: 'Download failed:', cancelled: 'Download cancelled:' },
};

// Kept outside the view, so that transfers are still shown after logging in again
const transfers = new Map();
let render = () => {};
let uploaded = () => {};

window.dds.onTransfer((transfer) => {
  const before = transfers.get(transfer.id);
  transfers.set(transfer.id, transfer);
  render();
  if (transfer.type === 'upload' && transfer.status === 'done' && before?.status !== 'done') uploaded();
});

export function transfersPanel({ onUploaded }) {
  const node = el('section.transfers', { 'aria-label': 'Transfers' });
  uploaded = onUploaded;
  render = () => {
    node.replaceChildren(...[...transfers.values()].reverse().map(card));
    node.hidden = !transfers.size;
  };

  function card(transfer) {
    const { id, type, project, status, progress } = transfer;
    const active = status === 'running' || status === 'cancelling';
    const action = (label, onclick) => el('button', { type: 'button', onclick }, label);
    return el(
      `.transfer.${status}`,
      {},
      el(
        '.row',
        {},
        el('strong', {}, `${TITLES[type][status]} ${project}`),
        el('span.spacer'),
        status === 'running' && action('Cancel', () => api('cancelTransfer', id)),
        status === 'cancelling' && action('Stop now', () => api('cancelTransfer', id)),
        status === 'done' && type === 'download' && action('Open folder', () => api('openFolder', id)),
        status === 'failed' && action('Show log', () => api('showLog', id)),
        !active && action('Dismiss', () => {
          transfers.delete(id);
          render();
        }),
      ),
      active && !progress.started && loading('Preparing…'),
      status === 'cancelling' && el('p.hint', {}, 'Finishing the files that are in progress.'),
      active && progress.started && [
        bar('Total', progress.percent),
        ...progress.files.map((f) => bar(`${f.step} ${f.name}`, f.percent)),
      ],
      transfer.message && message(status === 'failed' ? 'error' : 'info', transfer.message),
    );
  }

  render();
  return {
    node,
    add: (transfer) => {
      // An update may have arrived before the answer to the call that started it
      if (!transfers.has(transfer.id)) transfers.set(transfer.id, transfer);
      render();
    },
  };
}

/** 'percent' is null if it is not known how far the step has come. */
function bar(label, percent) {
  if (percent === null) {
    const node = el('.busy', { role: 'progressbar', 'aria-label': label });
    // The bars are rebuilt at each update: continue the animation instead of starting over
    node.style.setProperty('--elapsed', `-${Date.now() % 1500}ms`);
    return el('.bar', {}, el('span', {}, label), node);
  }
  return el('.bar', {}, el('span', {}, label), el('progress', { max: 100, value: percent, 'aria-label': label }), el('span.percent', {}, `${Math.round(percent)}%`));
}
