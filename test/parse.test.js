// The sample output below is from CLI 2.15.1.
const assert = require('node:assert/strict');
const { test } = require('node:test');
const {
  ProgressParser, parseDownloadFolder, errorMessage, isSessionExpired, parseCreatedProject, parseLog, parseTree, parseUserInfo,
} = require('../src/main/cli/parse');

const LOGO = '\n     ︵ \n ︵ (  )   ︵ \n      ︶ (  )    CLI Version 2.15.1 \n          ︶\n';

test('log messages, also over several lines', () => {
  const log = `${LOGO}INFO     First          \nWARNING  Second   \n         line two   \nother output\n`;
  assert.deepEqual(parseLog(log), [
    { level: 'INFO', message: 'First' },
    { level: 'WARNING', message: 'Second\nline two' },
  ]);
});

test('error messages', () => {
  assert.equal(errorMessage(`${LOGO}ERROR    🚫 Failed to authenticate user: Wrong. 🚫   \n`), 'Failed to authenticate user: Wrong.');
  assert.equal(errorMessage("Traceback (most recent call last):\n  File ...\nKeyError: 'message'\n"), "The DDS client stopped unexpectedly (KeyError: 'message').");
  assert.equal(errorMessage(`${LOGO}Directory '/x' already exists. Please specify\n`), "Directory '/x' already exists. Please specify");
  assert.match(errorMessage("ERROR    The specified data has already been uploaded. Use '--overwrite'\n"), /^Everything you selected/);
  assert.match(errorMessage('ERROR    Failed to get cloud information: The database seems to be down -- \nHTTPSConnectionPool(...)\n'), /^Could not reach the DDS server/);
  assert.equal(errorMessage(LOGO), 'The DDS client stopped without an explanation.');
});

test('expired session', () => {
  assert.equal(isSessionExpired('ERROR    Authentication not possible when running with --no-prompt. Please'), true);
  assert.equal(isSessionExpired('ERROR    Something else'), false);
});

test('user info', () => {
  const output = `${LOGO}Current user: unituser_1\nINFO     Username:          unituser_1   \n         Role:              Unit Personnel  \n         Name:              First Unit User \n         Primary Email:     unituser1@mailtrap.io \n         Associated Emails: a@b.se, c@d.se \n`;
  assert.deepEqual(parseUserInfo(output), {
    username: 'unituser_1', role: 'Unit Personnel', name: 'First Unit User', email: 'unituser1@mailtrap.io',
  });
});

test('created project', () => {
  assert.equal(parseCreatedProject('Project created with id: someunit00001\n'), 'someunit00001');
  assert.equal(parseCreatedProject(''), null);
});

test('file tree: folders first, with total size', () => {
  const file = (name, size) => ({ name, is_folder: false, children: {}, size });
  const tree = parseTree({
    'a.txt': file('a.txt', 1),
    src: { name: 'src', is_folder: true, children: { 'b.txt': file('b.txt', 2), 'c.txt': file('c.txt', 3) } },
  });
  assert.deepEqual(tree.map((n) => [n.path, n.size, n.files]), [['src', 5, 2], ['a.txt', 1, 1]]);
  assert.equal(tree[0].children[0].path, 'src/b.txt');
  assert.deepEqual(parseTree(undefined), []);
});

test('progress bars, also when output is split in the middle of a line', () => {
  const output =
    '\x1b[?25l\x1b[2KUpload   \x1b[38;5;237m━━━━\x1b[0m  •  \x1b[35m0.0%\x1b[0m\n🔒 src/big.bin \x1b[38;5;237m━━━\x1b[0m  •  \x1b[35m0.0%\x1b[0m\n' +
    '\x1b[2K\x1b[1A\x1b[2KUpload   \x1b[38;2;249;38;114m━━\x1b[0m\x1b[38;5;237m╺\x1b[0m\x1b[38;5;237m━━\x1b[0m  •  \x1b[35m66.7%\x1b[0m\n⬆ src/ö b.txt \x1b[38;5;237m━━\x1b[0m  •  \x1b[35m12.5%\x1b[0m \n';
  const parser = new ProgressParser();
  assert.equal(parser.state.started, false);
  for (const char of output) parser.push(char);
  assert.deepEqual(parser.state, {
    started: true, percent: 66.7, files: [{ step: 'Uploading', name: 'src/ö b.txt', percent: 12.5 }],
  });
});

test('progress of a single file, which has no line break after it', () => {
  const parser = new ProgressParser(1);
  const seen = [];
  const redraw = '\r\x1b[2K\x1b[1A\x1b[2K';
  for (const line of ['⬇ big.bin ━━ • 50.0%', '⬇ big.bin ━━ • 100.0%', '🔓 big.bin ━━ • 0.0%', '🔓 big.bin ━━ • 50.0%']) {
    parser.push(`${redraw}Download ━━ • 0.0%\n${line}`);
    seen.push([parser.state.percent, parser.state.files[0].percent]);
  }
  parser.push(`${redraw}Download ━━ • 0.0%`); // Removed, but not counted yet
  seen.push([parser.state.percent, parser.state.files.length]);
  parser.push(`${redraw}Download ━━ • 100.0%\n`);
  seen.push([parser.state.percent, parser.state.files.length]);
  assert.deepEqual(seen, [[45, 50], [90, 100], [90, null], [95, 50], [95, 0], [100, 0]]);
});

test('download folder', () => {
  const line = 'INFO     Any downloaded files are located at: /home/a.b/DDS/DataDelivery_x_download/files.   \n';
  assert.equal(parseDownloadFolder(line), '/home/a.b/DDS/DataDelivery_x_download/files');
  assert.equal(parseDownloadFolder(''), null);
});
