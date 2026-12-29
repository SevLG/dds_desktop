// The bridge between the user interface and the main process, available as window.dds.
const { contextBridge, ipcRenderer, webUtils } = require('electron');

function call(channel, input) {
  return ipcRenderer.invoke(channel, input);
}

contextBridge.exposeInMainWorld('dds', {
  getSettings: () => call('settings:get'),
  setEnvironment: (id) => call('settings:environment', id),
  chooseDownloadDir: () => call('settings:choose-download-dir'),

  login: (username, password) => call('auth:login', { username, password }),
  submitCode: (code) => call('auth:code', code),
  cancelLogin: () => call('auth:cancel'),
  getUser: () => call('auth:user'),
  logout: () => call('auth:logout'),

  listProjects: (options) => call('projects:list', options),
  listFiles: (project) => call('projects:files', { project }),
  createProject: (fields) => call('projects:create', fields),

  chooseUpload: (kind) => call('upload:choose', kind),
  droppedPath: (file) => webUtils.getPathForFile(file),
  upload: (input) => call('transfer:upload', input),
  download: (input) => call('transfer:download', input),
  cancelTransfer: (id) => call('transfer:cancel', id),
  openFolder: (id) => call('transfer:open-folder', id),
  showLog: (id) => call('transfer:show-log', id),
  onTransfer: (callback) => ipcRenderer.on('transfer:update', (_event, transfer) => callback(transfer)),
});
