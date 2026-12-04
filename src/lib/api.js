export class ApiErr extends Error {
  constructor(status, data) { super(data?.error || 'Request failed'); this.status = status; this.data = data || {}; this.code = data?.code; }
}
let onAuthLost = () => {};
export const setAuthLostHandler = (f) => { onAuthLost = f; };

export async function api(path, { method = 'GET', body, signal } = {}) {
  let res;
  try {
    res = await fetch('/api' + path, {
      method, signal, credentials: 'same-origin',
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiErr(0, { error: 'No internet connection', code: 'offline' });
  }
  let data = {};
  try { data = await res.json(); } catch {}
  if (!res.ok) {
    if (res.status === 401 && path !== '/auth/login' && path !== '/auth/me') onAuthLost();
    throw new ApiErr(res.status, data);
  }
  return data;
}
export const get = (p, o) => api(p, o);
export const post = (p, body = {}) => api(p, { method: 'POST', body });
export const put = (p, body = {}) => api(p, { method: 'PUT', body });
export const del = (p) => api(p, { method: 'DELETE' });
