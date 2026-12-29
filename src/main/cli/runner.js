// Starts the DDS CLI as a background process.
const { execFileSync, spawn } = require('node:child_process');
const fs = require('node:fs');
const settings = require('../settings');
const { locateCli } = require('./locate');
const { errorMessage, isSessionExpired } = require('./parse');

const children = new Set();

class CliError extends Error {
  constructor(message, code = 'FAILED') {
    super(message);
    this.code = code;
  }
}

function start(args, { liveProgress = false, input = false, cwd = settings.dataPath() } = {}) {
  const cli = locateCli();
  if (!cli) {
    throw new CliError('The DDS client (dds) was not found on this computer.', 'NO_CLI');
  }
  const { environment } = settings.load();
  const env = {
    ...process.env,
    DDS_CLI_ENV: settings.ENVIRONMENTS[environment].cliEnv,
    // A wide "terminal", so that messages are not wrapped and tables not cut off
    COLUMNS: '1000',
    LINES: '200',
    TERM: 'xterm-256color',
    PYTHONUTF8: '1',
    PYTHONUNBUFFERED: '1',
  };
  delete env.FORCE_COLOR;
  // Progress bars are normally only drawn in a real terminal. This turns them on.
  if (liveProgress) env.FORCE_COLOR = '1';

  fs.mkdirSync(settings.dataPath(), { recursive: true });
  const child = spawn(cli.command, [...cli.args, `--token-path=${tokenPath(environment)}`, ...args], {
    env,
    cwd,
    stdio: [input ? 'pipe' : 'ignore', 'pipe', 'pipe'],
    windowsHide: true,
    // Own process group, so that kill() also stops the CLI's child processes
    detached: process.platform !== 'win32',
  });
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  child.stdin?.on('error', () => {}); // The process ended before reading its input
  children.add(child);
  child.on('close', () => children.delete(child));
  return child;
}

/** One session per server, separate from the ~/.dds_cli_token used in the terminal. */
const tokenPath = (environment) => settings.dataPath(`token-${environment}`);

/** Run a command to its end. 'onOutput' may answer questions via child.stdin. */
function run(args, { onOutput, ...options } = {}) {
  return new Promise((resolve, reject) => {
    const child = start(args, options);
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
      onOutput?.(child, stdout);
    });
    child.stderr.on('data', (chunk) => (stderr += chunk));
    child.on('error', (err) => reject(new CliError(`Could not start the DDS client: ${err.message}`)));
    child.on('close', (code) => {
      if (code === 0) resolve({ stdout, stderr });
      else reject(toError(stdout, stderr));
    });
  });
}

function toError(stdout, stderr) {
  if (isSessionExpired(stdout + stderr)) {
    return new CliError('Your session has expired. Please log in again.', 'SESSION_EXPIRED');
  }
  return new CliError(errorMessage(stderr));
}

/** Kill immediately, including any child processes. */
function kill(child) {
  if (child.exitCode !== null || child.signalCode !== null || !child.pid) return;
  try {
    // /T = including child processes: python.exe in a venv only starts the real one
    if (process.platform === 'win32') {
      execFileSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
    }
    else process.kill(-child.pid, 'SIGKILL');
  } catch {
    child.kill('SIGKILL');
  }
}

const killAll = () => children.forEach(kill);

module.exports = { CliError, kill, killAll, run, start, toError };
