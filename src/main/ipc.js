// The only functions the user interface can call. Input is checked here: the interface sends
// values such as a project ID, never command-line arguments.
const { dialog, ipcMain, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const commands = require('./cli/commands');
const { locateCli } = require('./cli/locate');
const { beginLogin, cancelLogin, submitCode } = require('./cli/login');
const { CliError } = require('./cli/runner');
const transfers = require('./cli/transfers');
const features = require('./features');
const settings = require('./settings');

function check(condition, message) {
  if (!condition) throw new CliError(message, 'INVALID');
}
const text = (value) => (typeof value === 'string' ? value.trim() : '');
const isEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

function projectId(value) {
  check(/^\w[\w-]*$/.test(text(value)), 'Invalid project ID.');
  return text(value);
}

function emails(value) {
  const list = [...new Set(text(value).split(/[\s,;]+/).filter(Boolean))];
  const invalid = list.find((email) => !isEmail(email));
  check(!invalid, `"${invalid}" is not a valid email address.`);
  return list;
}

function projectFields(input) {
  const fields = {
    title: text(input?.title),
    description: text(input?.description),
    pi: text(input?.pi),
    owners: emails(input?.owners),
    researchers: emails(input?.researchers),
    nonSensitive: input?.nonSensitive === true,
  };
  check(fields.title, 'Enter a title.');
  check(fields.description, 'Enter a description.');
  check(isEmail(fields.pi), 'Enter a valid email address for the principal investigator.');
  const both = fields.owners.find((email) => fields.researchers.includes(email));
  check(!both, `${both} can not be both project owner and researcher.`);
  return fields;
}

function publicSettings() {
  const { environment, downloadDir } = settings.load();
  return {
    environment,
    downloadDir,
    environments: Object.entries(settings.ENVIRONMENTS).map(([id, { label, url }]) => ({ id, label, url })),
    cliFound: Boolean(locateCli()),
    features,
  };
}

function registerIpc(getWindow) {
  // Errors lose their 'code' on the way to the interface, so return { data } or { error } instead
  const handle = (channel, handler) =>
    ipcMain.handle(channel, async (_event, input) => {
      try {
        return { data: await handler(input) };
      } catch (err) {
        if (!(err instanceof CliError)) console.error(channel, err);
        return { error: { message: err.message, code: err.code } };
      }
    });

  handle('settings:get', publicSettings);
  handle('settings:environment', (environment) => {
    check(Object.hasOwn(settings.ENVIRONMENTS, environment), 'Unknown server.');
    check(!transfers.anyActive(), 'Wait until all transfers have finished.');
    settings.save({ environment });
    return publicSettings();
  });
  handle('settings:choose-download-dir', async () => {
    const { downloadDir } = settings.load();
    const { canceled, filePaths } = await dialog.showOpenDialog(getWindow(), {
      title: 'Choose where downloads are saved',
      defaultPath: fs.existsSync(downloadDir) ? downloadDir : path.dirname(downloadDir),
      buttonLabel: 'Choose',
      properties: ['openDirectory', 'createDirectory'],
    });
    if (!canceled) settings.save({ downloadDir: filePaths[0] });
    return publicSettings();
  });

  handle('auth:login', (input) => beginLogin(text(input?.username), input?.password));
  handle('auth:code', (code) => submitCode(text(code)));
  handle('auth:cancel', cancelLogin);
  handle('auth:user', commands.userInfo);
  handle('auth:logout', async () => {
    check(!transfers.anyActive(), 'Wait until all transfers have finished before you log out.');
    await commands.logout();
  });

  handle('projects:list', (input) => commands.listProjects({ showAll: input?.showAll === true }));
  handle('projects:files', (input) => commands.listFiles({ project: projectId(input?.project) }));
  handle('projects:create', (input) =>
    commands.createProject(projectFields(input), async (question) => {
      const { response } = await dialog.showMessageBox(getWindow(), {
        type: 'warning',
        message: 'Create this project?',
        detail: question,
        buttons: ['Cancel', 'Create anyway'],
        defaultId: 0,
        cancelId: 0,
      });
      return response === 1;
    }),
  );

  handle('upload:choose', async (kind) => {
    const { filePaths } = await dialog.showOpenDialog(getWindow(), {
      title: kind === 'folders' ? 'Choose folders to upload' : 'Choose files to upload',
      buttonLabel: 'Add',
      properties: [kind === 'folders' ? 'openDirectory' : 'openFile', 'multiSelections'],
    });
    return filePaths;
  });
  handle('transfer:upload', (input) => {
    const paths = Array.isArray(input?.paths) ? input.paths : [];
    check(paths.length, 'Choose what to upload first.');
    for (const p of paths) {
      check(typeof p === 'string' && path.isAbsolute(p) && !/[\r\n]/.test(p), 'Invalid file path.');
      check(fs.existsSync(p), `${p} does not exist anymore.`);
    }
    const names = paths.map((p) => path.basename(p));
    const duplicate = names.find((name, i) => names.indexOf(name) !== i);
    // The CLI only keeps the last part of the path, so one of them would be lost
    check(!duplicate, `There are two items called "${duplicate}". Upload them separately.`);
    const folder = text(input.folder).replace(/^\/+|\/+$/g, '');
    check(!folder.split('/').includes('..'), 'Invalid folder name.');
    return transfers.upload({
      project: projectId(input.project),
      paths,
      folder,
      overwrite: input.overwrite === true,
    });
  });
  handle('transfer:download', (input) => {
    const paths = input?.paths ?? null; // null = everything
    check(
      paths === null || (Array.isArray(paths) && paths.length && paths.every((p) => typeof p === 'string' && p)),
      'Choose what to download first.',
    );
    return transfers.download({
      project: projectId(input.project),
      paths,
      verify: input.verify === true,
      totalFiles: Number.isInteger(input.totalFiles) ? Math.max(input.totalFiles, 0) : 0,
    });
  });
  handle('transfer:cancel', transfers.cancel);
  handle('transfer:open-folder', async (id) => {
    const folder = transfers.get(id)?.folder;
    check(folder && fs.existsSync(folder), 'The folder does not exist.');
    await shell.openPath(folder);
  });
  handle('transfer:show-log', (id) => {
    const logFile = transfers.get(id)?.logFile;
    check(logFile && fs.existsSync(logFile), 'There is no log for this transfer.');
    shell.showItemInFolder(logFile);
  });

  transfers.onUpdate((transfer) => getWindow()?.webContents.send('transfer:update', transfer));
}

module.exports = { registerIpc };
