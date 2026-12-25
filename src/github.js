import { USER } from './user.js';
import { btou, utob } from './utils.js';

export const ghApi = async (path, method = 'GET', body = null) => {
  const t = USER.githubToken;
  if (!t) throw new Error('No GH token');
  // GitHub lets the browser reuse an answer for a minute. An upload built on a stale listing writes a thread twice
  const r = await fetch(`https://api.github.com/repos/${path}`, {
    method,
    cache: 'no-store',
    headers: {
      'Authorization': `token ${t}`,
      'Accept': 'application/vnd.github.v3+json',
      'Content-Type': 'application/json'
    },
    body: body ? JSON.stringify(body) : null
  });
  if (!r.ok && r.status !== 404) throw Object.assign(new Error(`GH API ${r.status}`), { status: r.status });
  return r.status === 404 ? null : r.json();
};

export const parseGhUrl = u => {
  const p = u.substring(5).split('/'), owner = p[0], repoPart = p[1] || '',
    branch = repoPart.includes('@') ? repoPart.split('@')[1] : 'main',
    repo = repoPart.split('@')[0], path = p.slice(2).join('/').replace(/\/$/, '');
  return { owner, repo, branch, path, apiPath: `${owner}/${repo}/contents${path ? '/' + path.split('/').map(encodeURIComponent).join('/') : ''}` };
};

// Fetch a file's text content, transparently handling GitHub's 1MB Contents API
// limit. Files >1MB come back from the Contents API with encoding "none" and an
// empty `content` field, so we fall back to the Git Blobs API (supports up to 100MB).
export const ghGetFileContent = async (info, fileName) => {
  const meta = await ghApi(`${info.apiPath}/${encodeURIComponent(fileName)}?ref=${info.branch}`);
  if (!meta) { console.warn('[Sune] GH file not found:', fileName); return null; }
  console.log('[Sune] GH file meta:', { name: fileName, size: meta.size, encoding: meta.encoding, hasContent: !!(meta.content && meta.content.trim()), sha: meta.sha });
  if (meta.content && meta.encoding === 'base64') {
    try { return btou(meta.content); } catch (e) { console.error('[Sune] decode (contents) failed:', e); }
  }
  // Large file path: Contents API omitted the body, retrieve the raw blob by sha.
  if (meta.sha) {
    try {
      const blob = await ghApi(`${info.owner}/${info.repo}/git/blobs/${meta.sha}`);
      console.log('[Sune] GH blob:', { size: blob?.size, encoding: blob?.encoding, hasContent: !!(blob?.content && blob.content.trim()) });
      if (blob && blob.content && blob.encoding === 'base64') return btou(blob.content);
    } catch (e) { console.error('[Sune] blob fetch failed:', e); }
  }
  console.warn('[Sune] Could not retrieve content for', fileName);
  return null;
};

// A whole upload as one push, one commit per step. plan gets the folder as it is in the commit being built on, and
// returns steps of { message, set: { name: text | { sha } }, del: [name] }. A step that changes nothing is skipped.
// plan runs again if someone else pushed in the meantime
export const ghCommit = async (info, plan) => {
  const R = `${info.owner}/${info.repo}/git`, dir = info.path ? info.path + '/' : '', blobs = {},
    api = async (...a) => await ghApi(...a) ?? (() => { throw new Error('GH API 404'); })();
  for (let i = 0; i < 3; i++) {
    const head = (await ghApi(`${R}/ref/heads/${info.branch}`).catch(e => { if (e.status !== 409) throw e; }))?.object.sha,
      steps = await plan(head && await ghApi(`${info.apiPath}?ref=${head}`) || []);
    if (!head) {
      // The Git Data API refuses an empty repo, so its first commit goes through the Contents API
      const { message, set } = steps.find(s => Object.keys(s.set).length) || {};
      if (!set) return;
      const [n, v] = Object.entries(set)[0];
      if (!await ghApi(`${info.apiPath}/${encodeURIComponent(n)}`, 'PUT', { message, content: utob(v), branch: info.branch })) throw new Error('Branch not found');
      continue;
    }
    let tip = head, base = (await api(`${R}/commits/${head}`)).tree.sha;
    for (const { message, set, del } of steps) {
      const tree = del.map(n => ({ path: dir + n, mode: '100644', type: 'blob', sha: null }));
      for (const [n, v] of Object.entries(set))
        tree.push({ path: dir + n, mode: '100644', type: 'blob', sha: v.sha || (blobs[n] ??= (await api(`${R}/blobs`, 'POST', { content: v, encoding: 'utf-8' })).sha) });
      if (!tree.length) continue;
      const t = await api(`${R}/trees`, 'POST', { base_tree: base, tree });
      if (t.sha === base) continue;
      tip = (await api(`${R}/commits`, 'POST', { message, tree: t.sha, parents: [tip] })).sha;
      base = t.sha;
    }
    if (tip === head) return;
    try { return await api(`${R}/refs/heads/${info.branch}`, 'PATCH', { sha: tip }); }
    catch (e) { if (e.status !== 422) throw e; }
  }
  throw new Error('GitHub kept changing, try again');
};
