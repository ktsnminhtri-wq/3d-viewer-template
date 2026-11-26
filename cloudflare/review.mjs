import { requireUser } from './auth.mjs';

const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
async function bodyOf(request) {
  if (Number(request.headers.get('content-length') || 0) > 8192) fail(413, 'Request too large.');
  const bytes = await request.arrayBuffer();
  if (bytes.byteLength > 8192) fail(413, 'Request too large.');
  try { return JSON.parse(new TextDecoder().decode(bytes)); } catch { fail(400, 'Invalid JSON.'); }
}
function note(value) {
  if (typeof value !== 'string' || !value.trim() || value.length > 2000) fail(400, 'Text must contain 1–2000 characters.');
  return value.trim();
}

// Returns null for non-review routes. All review operations require a verified identity.
export async function reviewRoute(request, env, path) {
  const match = path.match(/^\/api\/projects\/([^/]+)\/(reviewers|comments)(?:\/([^/]+))?(?:\/(replies))?$/);
  if (!match) return null;
  const [, projectId, resource, item, sub] = match;
  if (!uuid(projectId)) fail(400, 'Invalid project ID.');
  const user = await requireUser(request, env);
  const project = await env.DB.prepare('SELECT owner_user_id, current_job_id FROM projects WHERE id = ?').bind(projectId).first();
  if (!project) fail(404, 'Project not found.');
  const owner = project.owner_user_id === user.id;
  if (resource === 'reviewers') {
    if (!owner) fail(403, 'Only the owner can manage reviewers.');
    if (item || sub) fail(404, 'Not found.');
    if (request.method === 'GET') return { reviewers: (await env.DB.prepare('SELECT user_id, created_at FROM project_reviewers WHERE project_id = ?').bind(projectId).all()).results.map(row => ({ subject: row.user_id.slice(row.user_id.lastIndexOf('|') + 1), createdAt: row.created_at })) };
    if (request.method !== 'POST') fail(405, 'Method not allowed.');
    const body = await bodyOf(request);
    if (typeof body.subject !== 'string' || !/^user_[A-Za-z0-9_]{1,100}$/.test(body.subject) || !['grant', 'revoke'].includes(body.action)) fail(400, 'Invalid reviewer request.');
    const id = `${env.CLERK_ISSUER}|${body.subject}`;
    if (id === user.id) fail(400, 'The owner is already authorized.');
    if (body.action === 'grant') await env.DB.prepare('INSERT INTO project_reviewers(project_id,user_id,created_at) VALUES(?,?,?) ON CONFLICT(project_id,user_id) DO NOTHING').bind(projectId,id,new Date().toISOString()).run();
    else await env.DB.prepare('DELETE FROM project_reviewers WHERE project_id = ? AND user_id = ?').bind(projectId,id).run();
    return { ok: true };
  }
  const reviewer = owner || await env.DB.prepare('SELECT 1 AS allowed FROM project_reviewers WHERE project_id = ? AND user_id = ?').bind(projectId,user.id).first();
  if (!reviewer) fail(403, 'Project review access required.');
  if (item && !uuid(item)) fail(400, 'Invalid comment ID.');
  if (!item && request.method === 'GET') {
    const comments = (await env.DB.prepare('SELECT * FROM review_comments WHERE project_id = ? ORDER BY created_at, id').bind(projectId).all()).results;
    const replies = (await env.DB.prepare('SELECT r.* FROM review_replies r JOIN review_comments c ON c.id = r.comment_id WHERE c.project_id = ? ORDER BY r.created_at, r.id').bind(projectId).all()).results;
    return { revision: project.current_job_id, comments: comments.map(c => ({ id:c.id, revision:c.revision, anchor:{ modelId:projectId, revision:c.revision, position:{x:c.x,y:c.y,z:c.z}, validity:c.revision === project.current_job_id ? 'valid' : 'requires_review' }, arrow:!!c.arrow, text:c.text, author:c.author_id.split('|').pop(), createdAt:c.created_at, resolved:!!c.resolved, version:c.version, replies:replies.filter(r => r.comment_id === c.id).map(r => ({id:r.id,text:r.text,author:r.author_id.split('|').pop(),createdAt:r.created_at})) })) };
  }
  if (!item && request.method === 'POST') {
    const body = await bodyOf(request), p = body.position;
    if (!uuid(body.id) || !uuid(body.revision) || body.revision !== project.current_job_id || !p || ![p.x,p.y,p.z].every(v => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 1e9) || typeof body.arrow !== 'boolean') fail(400, 'Invalid anchor or revision.');
    const text = note(body.text);
    const result = await env.DB.prepare('INSERT INTO review_comments(id,project_id,revision,x,y,z,arrow,text,author_id,created_at) VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING').bind(body.id,projectId,body.revision,p.x,p.y,p.z,body.arrow ? 1 : 0,text,user.id,new Date().toISOString()).run();
    if (!result.meta.changes) fail(409, 'Comment ID already exists.');
    return { ok:true };
  }
  const comment = item && await env.DB.prepare('SELECT id, version FROM review_comments WHERE id = ? AND project_id = ?').bind(item,projectId).first();
  if (!comment) fail(404, 'Comment not found.');
  if (sub === 'replies' && request.method === 'POST') {
    const body = await bodyOf(request); if (!uuid(body.id)) fail(400, 'Invalid reply ID.');
    const result = await env.DB.prepare('INSERT INTO review_replies(id,comment_id,text,author_id,created_at) VALUES(?,?,?,?,?) ON CONFLICT(id) DO NOTHING').bind(body.id,item,note(body.text),user.id,new Date().toISOString()).run();
    if (!result.meta.changes) fail(409, 'Reply ID already exists.');
    return { ok:true };
  }
  if (!sub && request.method === 'POST') {
    const body = await bodyOf(request);
    if (typeof body.resolved !== 'boolean' || !Number.isSafeInteger(body.version)) fail(400, 'Invalid status update.');
    const result = await env.DB.prepare('UPDATE review_comments SET resolved = ?, version = version + 1 WHERE id = ? AND project_id = ? AND version = ?').bind(body.resolved ? 1 : 0,item,projectId,body.version).run();
    if (!result.meta.changes) fail(409, 'Comment changed; reload and try again.');
    return { ok:true };
  }
  fail(405, 'Method not allowed.');
}
