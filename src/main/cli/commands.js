// The short-running CLI commands used by the app: one function per command, which builds the
// arguments and returns plain data. To support another command, add a function here, expose it in
// ../ipc.js and ../../preload.js, and set its feature to ready in ../features.js.
const { CliError, run } = require('./runner');
const { parseCreatedProject, parseLog, parseTree, parseUserInfo } = require('./parse');

// 'dds ... --json' prints nothing at all if there is nothing to list
const json = (stdout, empty) => (stdout.trim() ? JSON.parse(stdout) : empty);

async function userInfo() {
  const { stderr } = await run(['--no-prompt', 'user', 'info']);
  const user = parseUserInfo(stderr);
  if (!user.username) throw new CliError('Could not read the user information.');
  return user;
}

const logout = () => run(['auth', 'logout']);

async function listProjects({ showAll } = {}) {
  const args = ['--no-prompt', 'ls', '--json', '--sort=updated'];
  if (showAll) args.push('--show-all');
  const { stdout } = await run(args);
  return json(stdout, []).map((p) => ({
    id: p['Project ID'],
    title: p.Title,
    pi: p.PI,
    status: p.Status,
    updated: p['Last updated'],
    size: p.Size,
    access: p.Access !== false,
  }));
}

async function listFiles({ project }) {
  const { stdout } = await run([
    '--no-prompt', 'data', 'ls', `--project=${project}`, '--tree', '--size', '--json',
  ]);
  return parseTree(json(stdout, {}).project_files_and_directories);
}

/** 'confirm' is called with the CLI's question if it asks one, and returns true or false. */
async function createProject(fields, confirm) {
  const args = [
    'project',
    'create',
    `--title=${fields.title}`,
    `--description=${fields.description}`,
    `--principal-investigator=${fields.pi}`,
    ...fields.owners.map((email) => `--owner=${email}`),
    ...fields.researchers.map((email) => `--researcher=${email}`),
  ];
  if (fields.nonSensitive) args.push('--non-sensitive');

  let asked = false;
  let declined = false;
  const { stdout, stderr } = await run(args, {
    input: true,
    onOutput: async (child, output) => {
      if (output.includes('DDS username:')) return child.stdin.end(); // Session expired
      if (asked || !output.includes('[y/n]')) return;
      asked = true;
      const ok = await confirm(output.split('[y/n]')[0].trim());
      declined = !ok;
      child.stdin.write(ok ? 'y\n' : 'n\n');
    },
  });
  if (declined) return null;
  const id = parseCreatedProject(stdout);
  if (!id) {
    throw new CliError(parseLog(stderr).at(-1)?.message || 'The project was not created.');
  }
  // Results for the invited users follow after the line with the project ID
  const notes = stdout
    .split('\n')
    .slice(1)
    .map((line) => line.trim())
    // The CLI always prints this line, also when all users were added
    .filter((line) => line && !line.startsWith('Any users with errors'));
  return { id, notes };
}

module.exports = { createProject, listFiles, listProjects, logout, userInfo };
