// Decides what to show: the login page, or the main page with projects.
import { api, setSessionExpiredHandler } from './api.js';
import { el, loading } from './dom.js';
import { loginView } from './views/login.js';
import { mainView } from './views/main.js';

const root = document.getElementById('app');
const show = (view) => root.replaceChildren(view);

async function showLogin(notice) {
  const settings = await api('getSettings');
  show(loginView({ settings, notice, onLoggedIn: showMain }));
}

async function showMain() {
  show(el('.center', {}, loading('Loading your account…')));
  try {
    const user = await api('getUser');
    show(mainView({ user, settings: await api('getSettings'), onLoggedOut: () => showLogin() }));
  } catch (err) {
    // An expired session is handled below
    if (err.code !== 'SESSION_EXPIRED') showLogin(err.message);
  }
}

setSessionExpiredHandler((message) => showLogin(message));

async function init() {
  const { cliFound } = await api('getSettings');
  if (!cliFound) return showLogin();
  // Continue with the session from last time, if it is still valid
  show(el('.center', {}, loading('Starting…')));
  try {
    await api('getUser');
  } catch (err) {
    return err.code === 'SESSION_EXPIRED' ? showLogin() : showLogin(err.message);
  }
  return showMain();
}

init();
