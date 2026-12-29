// Calls to the main process. Returns the data, or throws an Error with a 'code'.
let onSessionExpired = () => {};
export const setSessionExpiredHandler = (handler) => (onSessionExpired = handler);

export async function api(name, ...args) {
  const { data, error } = await window.dds[name](...args);
  if (!error) return data;
  if (error.code === 'SESSION_EXPIRED') onSessionExpired(error.message);
  throw Object.assign(new Error(error.message), { code: error.code });
}
