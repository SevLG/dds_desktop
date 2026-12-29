// Finds the DDS CLI that the app runs in the background.
const fs = require('node:fs');
const path = require('node:path');

const isWindows = process.platform === 'win32';
const root = path.join(__dirname, '../../..');

/** Returns the program to start and its first arguments, or undefined. */
function locateCli() {
  return [
    // Explicit override
    process.env.DDS_CLI_PATH && { command: process.env.DDS_CLI_PATH, args: [] },
    // Shipped inside a packaged app (see "Packaging" in the README)
    process.resourcesPath && {
      command: path.join(process.resourcesPath, 'cli', isWindows ? 'dds.exe' : 'dds'),
      args: [],
    },
    // Development: created by 'npm run setup-cli'
    {
      command: path.join(root, '.venv', isWindows ? 'Scripts/python.exe' : 'bin/python'),
      args: [path.join(root, 'cli/dds_app.py')],
    },
  ].find((cli) => cli && fs.existsSync(cli.command));
}

module.exports = { locateCli };
