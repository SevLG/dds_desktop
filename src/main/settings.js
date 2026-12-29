// User settings, stored as JSON in Electron's per-user data directory.
const { app } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

// 'cliEnv' is the value of DDS_CLI_ENV, which is how the CLI picks its server.
const ENVIRONMENTS = {
  // Disabled during the proof of concept. Also see 'defaults' below.
  // production: { label: 'Production', cliEnv: '', url: 'delivery.scilifelab.se' },
  // testing: { label: 'Testing', cliEnv: 'test-instance', url: 'testing.delivery.scilifelab.se' },
  dev: { label: 'Dev', cliEnv: 'dev-instance', url: 'dev.delivery.scilifelab.se' },
  local: { label: 'Local', cliEnv: 'development', url: 'localhost:5000' },
};

const dataPath = (...parts) => path.join(app.getPath('userData'), ...parts);
const settingsFile = () => dataPath('settings.json');

function load() {
  const defaults = {
    environment: app.isPackaged ? 'dev' : 'local', // Later: 'production' in a packaged app
    downloadDir: path.join(app.getPath('downloads'), 'DDS'),
  };
  let saved = {};
  try {
    saved = JSON.parse(fs.readFileSync(settingsFile(), 'utf8'));
  } catch {
    // First start, or an unreadable file: use the defaults.
  }
  const settings = { ...defaults, ...saved };
  if (!Object.hasOwn(ENVIRONMENTS, settings.environment)) {
    settings.environment = defaults.environment;
  }
  return settings;
}

function save(changes) {
  const settings = { ...load(), ...changes };
  fs.mkdirSync(path.dirname(settingsFile()), { recursive: true });
  fs.writeFileSync(settingsFile(), JSON.stringify(settings, null, 2));
  return settings;
}

module.exports = { ENVIRONMENTS, dataPath, load, save };
