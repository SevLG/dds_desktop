// Installs the DDS CLI into dds_desktop/.venv, where the app looks for it during development.
// Uses the dds_cli checkout next to this folder if there is one (editable), otherwise PyPI.
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const venv = path.join(root, '.venv');
const checkout = path.join(root, '..', 'dds_cli');
const isWindows = process.platform === 'win32';
const venvPython = path.join(venv, isWindows ? 'Scripts/python.exe' : 'bin/python');

function run(command, args) {
  const result = spawnSync(command, args, { stdio: 'inherit' });
  if (result.error) {
    console.error(`Could not run ${command}: ${result.error.message}`);
  }
  if (result.status !== 0) process.exit(1);
}

if (!fs.existsSync(venvPython)) run(isWindows ? 'python' : 'python3', ['-m', 'venv', venv]);
const target = fs.existsSync(path.join(checkout, 'setup.py')) ? ['-e', checkout] : ['dds_cli'];
run(venvPython, ['-m', 'pip', 'install', ...target]);
console.log('\nDone. Start the app with: npm start');
