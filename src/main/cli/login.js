// 'dds auth login' asks for username, password and one-time code in the same process, so the
// process is kept alive between the two login screens in the app.
const { CliError, kill, start, toError } = require('./runner');

const CODE_LENGTH = { app: 6, email: 8 };
let session = null;

function cancelLogin() {
  if (session) kill(session.child);
  session = null;
}

/** Resolves with the 2FA method when the CLI asks for the one-time code. */
function beginLogin(username, password) {
  cancelLogin();
  if (!username || !password) throw new CliError('Enter both username and password.');
  if (/[\r\n]/.test(username + password)) throw new CliError('Invalid username or password.');

  const child = start(['auth', 'login'], { input: true });
  const current = { child, stdout: '', stderr: '', method: null, waiting: null };
  session = current;

  const answered = new Set();
  const answer = (prompt, output, value) => {
    if (answered.has(prompt) || !output.includes(prompt)) return;
    answered.add(prompt);
    child.stdin.write(`${value}\n`);
  };

  return new Promise((resolve, reject) => {
    current.waiting = { resolve, reject };
    const onData = () => {
      answer('DDS username:', current.stdout, username);
      answer('DDS password:', current.stderr, password);
      // The question is on stdout and the 2FA method on stderr: wait until both have arrived.
      const method = current.stderr.match(/one-time authentication code (from your authenticator app|sent)/);
      if (!current.method && method && current.stdout.includes('one-time code:')) {
        current.method = method[1] === 'sent' ? 'email' : 'app';
        resolve({ method: current.method, digits: CODE_LENGTH[current.method] });
      }
    };
    child.stdout.on('data', (chunk) => {
      current.stdout += chunk;
      onData();
    });
    child.stderr.on('data', (chunk) => {
      current.stderr += chunk;
      onData();
    });
    child.on('error', (err) => current.waiting.reject(new CliError(err.message)));
    child.on('close', (code) => {
      if (session === current) session = null;
      if (code === 0) current.waiting.resolve();
      else current.waiting.reject(loginError(current));
    });
  });
}

function loginError({ stderr }) {
  // Not toError(stdout, ...): the login prompts would look like an expired session.
  return toError('', stderr);
}

/** Resolves when logged in. A wrong code ends the CLI process, i.e. login has to start over. */
function submitCode(code) {
  if (!session?.method) throw new CliError('The login was interrupted. Please start again.', 'RESTART');
  const digits = CODE_LENGTH[session.method];
  if (!new RegExp(`^\\d{${digits}}$`).test(code)) {
    throw new CliError(`The code should be ${digits} digits.`, 'BAD_CODE');
  }
  const current = session;
  return new Promise((resolve, reject) => {
    current.waiting = {
      resolve,
      reject: (err) => reject(new CliError(err.message, 'RESTART')),
    };
    current.child.stdin.write(`${code}\n`);
  });
}

module.exports = { beginLogin, cancelLogin, submitCode };
