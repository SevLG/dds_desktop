import { api } from '../api.js';
import { checkbox, el, field, message } from '../dom.js';

export function createProjectView({ onCreated }) {
  const title = el('input', { type: 'text', required: true });
  const description = el('textarea', { rows: 3, required: true });
  const pi = el('input', { type: 'email', required: true });
  const owners = el('input', { type: 'text' });
  const researchers = el('input', { type: 'text' });
  const nonSensitive = checkbox('The project only contains non-sensitive data');
  const status = el('div');
  const button = el('button.primary', { type: 'submit' }, 'Create project');

  return el(
    'form.page.narrow',
    {
      onsubmit: async (event) => {
        event.preventDefault();
        button.disabled = true;
        button.textContent = 'Creating…';
        status.replaceChildren();
        try {
          const created = await api('createProject', {
            title: title.value,
            description: description.value,
            pi: pi.value,
            owners: owners.value,
            researchers: researchers.value,
            nonSensitive: nonSensitive.input.checked,
          });
          if (created) return await onCreated(created.id, created.notes);
        } catch (err) {
          status.replaceChildren(message('error', err.message));
        }
        button.disabled = false;
        button.textContent = 'Create project';
      },
    },
    el('h2', {}, 'New project'),
    field('Title', title),
    field('Description', description),
    field('Principal investigator (email)', pi, 'The PI does not get access automatically. Add the address below too if they should.'),
    field('Project owners (optional)', owners, 'Email addresses, separated by commas. Owners can also invite other users.'),
    field('Researchers (optional)', researchers, 'Email addresses, separated by commas.'),
    nonSensitive.node,
    status,
    button,
  );
}
