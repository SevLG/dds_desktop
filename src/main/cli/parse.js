// Turns the CLI's terminal output into data. Everything that depends on the exact wording or
// layout of the CLI output is in this file, so this is the place to look if a new CLI version
// breaks the app.

// Colours, cursor movement and hyperlinks
const ANSI = /\x1b\[[0-9;?]*[A-Za-z]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g;
const stripAnsi = (text) => text.replace(ANSI, '');

const LEVEL = /^(DEBUG|INFO|WARNING|ERROR|CRITICAL)\s+(.*)$/;

/** Parse log messages: 'ERROR    text', where following lines are indented. */
function parseLog(text) {
  const messages = [];
  let current = null;
  for (const raw of stripAnsi(text).split(/\r?\n|\r/)) {
    const line = raw.trimEnd();
    const match = line.match(LEVEL);
    if (match) {
      current = { level: match[1], message: match[2].trim() };
      messages.push(current);
    } else if (current && /^\s{4,}/.test(line)) {
      current.message += `\n${line.trim()}`;
    } else {
      current = null;
    }
  }
  return messages.map((m) => ({ ...m, message: cleanMessage(m.message) }));
}

/** Remove the emojis that the CLI puts around its messages. */
const cleanMessage = (message) =>
  message.replace(/[\p{Extended_Pictographic}\uFE0F]/gu, '').replace(/[ \t]+/g, ' ').trim();

// Messages that are technical or tell the user to use an option on the command line
const REWORDED = [
  [/The database seems to be down/, 'Could not reach the DDS server. Check your internet connection and try again in a moment.'],
  [
    /The specified data has already been uploaded\./,
    'Everything you selected has already been uploaded. To upload it again, select "Replace files that have already been uploaded".',
  ],
  [/Errors occurred during upload\./, 'Some files could not be uploaded. Try again, or send the log to DDS support.'],
  [/Errors occurred during download\./, 'Some files could not be downloaded. Try again, or send the log to DDS support.'],
];

/** The most useful explanation of why a command failed. */
function errorMessage(stderr) {
  const reworded = REWORDED.find(([pattern]) => pattern.test(stderr));
  if (reworded) return reworded[1];

  const errors = parseLog(stderr).filter((m) => m.level === 'ERROR' || m.level === 'CRITICAL');
  if (errors.length) return errors.map((m) => m.message).join('\n');

  const lines = stripAnsi(stderr).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const last = lines.at(-1) || '';
  if (lines.some((l) => l.startsWith('Traceback'))) {
    return `The DDS client stopped unexpectedly (${last}).`;
  }
  // Skip the logo and the line about who is logged in
  if (!last || /[︵︶]|^Current user:/.test(last)) {
    return 'The DDS client stopped without an explanation.';
  }
  return cleanMessage(last.replace(/[│╭╰╮╯─]/g, ''));
}

/** True if the command failed because there is no valid session. */
const isSessionExpired = (output) =>
  /Authentication not possible when running with --no-prompt|DDS username:/.test(output);

/** 'dds user info' has no JSON output, so read the 'Label: value' lines. */
function parseUserInfo(stderr) {
  const text = stripAnsi(stderr);
  const field = (label) => text.match(new RegExp(`${label}:[ \\t]+(.*)`))?.[1].trim() || '';
  return {
    username: field('Username'),
    role: field('Role'),
    name: field('Name'),
    email: field('Primary Email'),
  };
}

const parseCreatedProject = (stdout) =>
  stripAnsi(stdout).match(/Project created with id:\s*(\S+)/)?.[1] || null;

/** Where the CLI saved the files. It is only told at the end of a successful download. */
const parseDownloadFolder = (stderr) =>
  stripAnsi(stderr).match(/Any downloaded files are located at: (.+?)\.\s*$/m)?.[1] || null;

/** Convert the nested object from 'dds data ls --tree --json' to a sorted list of nodes. */
function parseTree(children, parent = '') {
  return Object.values(children || {})
    .map((item) => {
      const path = parent ? `${parent}/${item.name}` : item.name;
      if (!item.is_folder) {
        return { name: item.name, path, folder: false, size: item.size || 0, files: 1 };
      }
      const nodes = parseTree(item.children, path);
      const sum = (key) => nodes.reduce((total, node) => total + node[key], 0);
      return { name: item.name, path, folder: true, children: nodes, size: sum('size'), files: sum('files') };
    })
    .sort((a, b) => b.folder - a.folder || a.name.localeCompare(b.name));
}

// Each file goes through two steps. 'offset' and 'weight' are the step's part of the file in percent.
// Decrypting gets a small part: it is usually much faster than downloading, and the CLI does not
// report how far it has come (its bar stays at 0% until the file is done).
const STEPS = {
  '🔒': { label: 'Encrypting', offset: 0, weight: 50 },
  '⬆': { label: 'Uploading', offset: 50, weight: 50 },
  '⬇': { label: 'Downloading', offset: 0, weight: 90 },
  '🔓': { label: 'Decrypting', offset: 90, weight: 10 },
};
// 'Upload ━━━━━ • 45.0%' or '⬆ folder/file.txt ━━━━━ • 45.0%'
const PROGRESS = /^(.*?)\s*[━╸╺]*\s*•\s+(\d+(?:\.\d+)?)%$/u;

/**
 * Reads the CLI's live progress bars. The CLI redraws all bars a few times per second:
 * first one for the whole transfer, then one for each file that is being processed.
 *
 * The CLI's bar for the whole transfer only moves when a file is finished, i.e. not at all during a
 * single large file. With 'totalFiles', the files in progress are included too.
 */
class ProgressParser {
  constructor(totalFiles = 0) {
    this.totalFiles = totalFiles;
    this.pending = '';
    this.finished = 0; // Percent of the files that are done, from the CLI
    this.percent = 0;
    this.files = [];
    this.started = false;
  }

  /** Feed a chunk of output. Returns true if the progress changed. */
  push(chunk) {
    this.pending += chunk;
    const parts = this.pending.split(/\r?\n|\r/);
    this.pending = parts.pop();
    let changed = false;
    for (const part of parts) changed = this.#line(stripAnsi(part).trim()) || changed;
    // There is no line break after the last bar until the next time the bars are drawn
    const last = stripAnsi(this.pending).trim();
    if (PROGRESS.test(last)) {
      this.pending = '';
      changed = this.#line(last) || changed;
    }
    if (changed) this.#updateTotal();
    return changed;
  }

  #line(line) {
    const match = line.match(PROGRESS);
    if (!match) return false;
    const [, label, percent] = match;
    if (label === 'Upload' || label === 'Download') {
      this.started = true;
      this.finished = Number(percent);
      this.files = []; // The files that are still active follow on the next lines
      return true;
    }
    const symbol = Object.keys(STEPS).find((s) => label.startsWith(s));
    if (!symbol) return false;
    this.files.push({
      step: STEPS[symbol],
      name: label.slice(symbol.length).replace(/^\uFE0F/, '').trim(),
      percent: Number(percent),
    });
    return true;
  }

  #updateTotal() {
    const active = this.files.reduce((sum, file) => sum + file.step.offset + (file.percent * file.step.weight) / 100, 0);
    const total = this.finished + (this.totalFiles ? active / this.totalFiles : 0);
    // Never backwards, e.g. when a finished file is removed just before it is counted
    this.percent = Math.max(this.percent, Math.min(total, 100));
  }

  get state() {
    const files = this.files.map(({ step, name, percent }) => ({
      step: step.label,
      name,
      // null = unknown. Shows the percentage if a later CLI version starts to report it.
      percent: step.label === 'Decrypting' && percent === 0 ? null : percent,
    }));
    return { started: this.started, percent: this.percent, files };
  }
}

module.exports = {
  ProgressParser,
  errorMessage,
  isSessionExpired,
  parseCreatedProject,
  parseDownloadFolder,
  parseLog,
  parseTree,
  parseUserInfo,
  stripAnsi,
};
