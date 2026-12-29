// Everything the CLI can do, grouped by where it belongs in the app. Features that are not ready
// are shown as "TBD", so there is already a place for them.
//   area: 'project' = tab on a project, 'admin' = item in the sidebar
//   roles: who sees it (omitted = everybody). The server always does the real access check.
const UNIT = ['Unit Admin', 'Unit Personnel'];
const SUPER = ['Super Admin'];

module.exports = [
  { id: 'files', area: 'project', label: 'Files', ready: true, command: 'dds data ls / dds data get' },
  { id: 'upload', area: 'project', label: 'Upload', ready: true, roles: UNIT, command: 'dds data put' },
  { id: 'people', area: 'project', label: 'People', command: 'dds project access grant / revoke / fix' },
  { id: 'status', area: 'project', label: 'Status', command: 'dds project status release / retract / archive / extend' },
  { id: 'details', area: 'project', label: 'Details', command: 'dds project info display / change' },
  // Deleting files ('dds data rm') belongs in the Files tab.

  { id: 'users', area: 'admin', label: 'Users', roles: [...UNIT, ...SUPER], command: 'dds user ls / add / delete / activate' },
  { id: 'units', area: 'admin', label: 'Units', roles: SUPER, command: 'dds unit ls' },
  { id: 'motd', area: 'admin', label: 'Messages', roles: SUPER, command: 'dds motd' },
  { id: 'account', area: 'admin', label: 'My account', command: 'dds auth twofactor / dds user delete --self' },
];
