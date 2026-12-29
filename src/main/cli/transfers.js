// Uploads and downloads: long-running CLI processes with progress that can be cancelled.
const fs = require('node:fs');
const path = require('node:path');
const settings = require('../settings');
const { ProgressParser, parseDownloadFolder, parseLog } = require('./parse');
const { kill, start, toError } = require('./runner');

const transfers = new Map();
let nextId = 1;
let notify = () => {};

const timestamp = () => {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const date = [now.getFullYear(), pad(now.getMonth() + 1), pad(now.getDate())].join('-');
  return `${date}_${[now.getHours(), now.getMinutes(), now.getSeconds()].map(pad).join('')}`;
};

/** First path that does not exist yet. */
function unusedPath(base) {
  let candidate = base;
  for (let i = 2; fs.existsSync(candidate); i++) candidate = `${base}_${i}`;
  return candidate;
}

/** Number of files in the given files and folders, for the progress bar. */
async function countFiles(paths) {
  const counts = await Promise.all(
    paths.map(async (p) => {
      if (!(await fs.promises.stat(p)).isDirectory()) return 1;
      const items = await fs.promises.readdir(p, { recursive: true, withFileTypes: true });
      return items.filter((item) => !item.isDirectory()).length;
    }),
  );
  return counts.reduce((sum, n) => sum + n, 0);
}

async function upload({ project, paths, folder, overwrite }) {
  // 0 (e.g. no permission to a subfolder) only makes the progress bar less exact
  const totalFiles = await countFiles(paths).catch(() => 0);
  const name = `upload_${project}_${timestamp()}`;
  // Encrypted temporary files are stored here during the upload
  const staging = unusedPath(settings.dataPath('staging', name));
  fs.mkdirSync(staging, { recursive: true });
  // A file instead of many --source options, since the length of a command is limited
  const sources = path.join(staging, 'sources.txt');
  fs.writeFileSync(sources, paths.join('\n'));

  const args = ['data', 'put', `--project=${project}`, `--source-path-file=${sources}`, `--mount-dir=${staging}`];
  if (folder) args.push(`--destination=${folder}`);
  if (overwrite) args.push('--overwrite');
  return begin({ type: 'upload', project, name, args, staging, totalFiles });
}

function download({ project, paths, verify, totalFiles }) {
  // Without --destination, the CLI creates 'DataDelivery_<time>_<project>_download' in the current
  // directory. So start it in the chosen folder to get the same names as in the terminal.
  const { downloadDir } = settings.load();
  fs.mkdirSync(downloadDir, { recursive: true });
  const args = ['data', 'get', `--project=${project}`];
  // Not --source-path-file: in CLI 2.15.1 it makes 'data get' crash after the download
  if (paths) args.push(...paths.map((p) => `--source=${p}`));
  else args.push('--get-all');
  if (verify) args.push('--verify-checksum');
  const name = `download_${project}_${timestamp()}`;
  return begin({ type: 'download', project, name, args, cwd: downloadDir, totalFiles });
}

function begin({ type, project, name, args, staging, cwd, totalFiles }) {
  const logDir = settings.dataPath('logs');
  fs.mkdirSync(logDir, { recursive: true });
  const logFile = unusedPath(path.join(logDir, `${name}.log`));
  const child = start(['--no-prompt', `--log-file=${logFile}`, ...args], {
    liveProgress: true,
    cwd,
  });

  const transfer = {
    child,
    progress: new ProgressParser(totalFiles),
    info: { id: nextId++, type, project, status: 'running', message: '', logFile },
  };
  transfers.set(transfer.info.id, transfer);

  let stdout = '';
  let stderr = '';
  child.stdout.on('data', (chunk) => (stdout += chunk));
  child.stderr.on('data', (chunk) => {
    // Progress bars are redrawn all the time, so only keep the latest output
    stderr = (stderr + chunk).slice(-200_000);
    if (transfer.progress.push(chunk)) update(transfer);
  });
  child.on('error', (err) => finish(transfer, 'failed', err.message));
  child.on('close', (code) => {
    if (transfer.info.status === 'cancelling') {
      // Before the exit code: a cancelled upload also ends with 0
      if (staging) fs.rmSync(staging, { recursive: true, force: true, maxRetries: 5 });
      finish(transfer, 'cancelled');
    } else if (code === 0) {
      const warnings = parseLog(stderr).filter((m) => m.level === 'WARNING').map((m) => m.message);
      if (staging) fs.rmSync(staging, { recursive: true, force: true, maxRetries: 5 });
      if (type === 'download') transfer.info.folder = parseDownloadFolder(stderr) || cwd;
      finish(transfer, 'done', [...new Set(warnings)].join('\n'));
    } else {
      // Keep the staging directory: it has details that DDS support may need
      const error = toError(stdout, stderr);
      finish(transfer, 'failed', error.message, error.code);
    }
  });
  return snapshot(transfer);
}

function finish(transfer, status, message = '', code) {
  if (['done', 'failed', 'cancelled'].includes(transfer.info.status)) return;
  Object.assign(transfer.info, { status, message, code });
  update(transfer);
}

const snapshot = ({ info, progress }) => ({ ...info, progress: progress.state });
const update = (transfer) => notify(snapshot(transfer));

/** First call: let the CLI finish the files in progress. Second call: stop at once. */
function cancel(id) {
  const transfer = transfers.get(id);
  if (!transfer) return;
  if (transfer.info.status === 'running') {
    transfer.info.status = 'cancelling';
    update(transfer);
    // Windows has no signal that asks a program without a window to stop, so stop at once there
    if (process.platform === 'win32') kill(transfer.child);
    else transfer.child.kill('SIGINT');
  } else if (transfer.info.status === 'cancelling') {
    kill(transfer.child);
  }
}

const anyActive = () =>
  [...transfers.values()].some((t) => ['running', 'cancelling'].includes(t.info.status));

module.exports = {
  anyActive,
  cancel,
  download,
  get: (id) => transfers.get(id)?.info,
  onUpdate: (callback) => (notify = callback),
  upload,
};
