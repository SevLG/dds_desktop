import { api } from '../api.js';
import { el, field, message } from '../dom.js';

export function loginView({ settings, notice, onLoggedIn }) {
  const body = el('div');
  const card = el('.card.login', {}, el('h1', {}, 'Data Delivery System'), body);

  function passwordStep(error) {
    const username = el('input', { type: 'text', autocomplete: 'username', required: true, spellcheck: false });
    const password = el('input', { type: 'password', autocomplete: 'current-password', required: true });
    const server = el(
      'select',
      {
        onchange: async () => {
          settings = await api('setEnvironment', server.value);
        },
      },
      settings.environments.map((e) =>
        el('option', { value: e.id, selected: e.id === settings.environment }, `${e.label} (${e.url})`),
      ),
    );
    const button = el('button.primary', { type: 'submit', disabled: !settings.cliFound }, 'Log in');

    const form = el(
      'form',
      {
        onsubmit: async (event) => {
          event.preventDefault();
          button.disabled = true;
          button.textContent = 'Logging in…';
          try {
            codeStep(await api('login', username.value, password.value));
          } catch (err) {
            passwordStep(err.message);
            body.querySelector('input').value = username.value;
          }
        },
      },
      !settings.cliFound &&
        message('error', 'The DDS client was not found. Run "npm run setup-cli" and restart the app.'),
      error && message('error', error),
      field('Username', username),
      field('Password', password),
      field('Server', server),
      button,
    );
    body.replaceChildren(form);
    username.focus();
  }

  function codeStep({ method, digits }) {
    const code = el('input.code', {
      type: 'text',
      inputMode: 'numeric',
      autocomplete: 'one-time-code',
      maxLength: digits,
      required: true,
    });
    const button = el('button.primary', { type: 'submit' }, 'Continue');
    const status = el('div');
    const form = el(
      'form',
      {
        onsubmit: async (event) => {
          event.preventDefault();
          button.disabled = true;
          status.replaceChildren();
          try {
            await api('submitCode', code.value);
            onLoggedIn();
          } catch (err) {
            if (err.code !== 'BAD_CODE') return passwordStep(err.message);
            button.disabled = false;
            status.replaceChildren(message('error', err.message));
            code.focus();
          }
        },
      },
      el('p', {}, method === 'app'
        ? `Enter the ${digits}-digit code from your authenticator app.`
        : `Enter the ${digits}-digit code that was sent to your email address.`),
      method === 'email' &&
        el('p.hint', {}, 'If you got a code in the last 15 minutes, use that one. No new code is sent.'),
      field('One-time code', code),
      status,
      button,
      el(
        'button.link',
        {
          type: 'button',
          onclick: () => {
            api('cancelLogin');
            passwordStep();
          },
        },
        'Back',
      ),
    );
    body.replaceChildren(form);
    code.focus();
  }

  passwordStep(notice);
  return el('.center', {}, card);
}
