// One place for every call to the server.
export async function api(method, url, body, file) {
  const res = await fetch(url, {
    method,
    headers: file ? { 'Content-Type': file.type } : body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: file || (body !== undefined ? JSON.stringify(body) : undefined),
    credentials: 'same-origin',
  });
  let data = {};
  try {
    data = await res.json();
  } catch (e) {
    data = {};
  }
  if (!res.ok) {
    const err = new Error(data.error || 'Something went wrong. Try again.');
    err.status = res.status;
    err.code = data.code;
    throw err;
  }
  return data;
}

export const get = (url) => api('GET', url);
export const post = (url, body) => api('POST', url, body || {});
export const put = (url, body) => api('PUT', url, body || {});
export const del = (url) => api('DELETE', url);
// Sends an image file as it is, for device photos.
export const upload = (url, file) => api('POST', url, undefined, file);
