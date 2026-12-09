// خلفيات من Pexels: بحث واختيار أفضل ملف (4K أو Full HD) وتنزيله إلى جهاز المستخدم.
const fs = require('fs'), path = require('path');
const { Readable } = require('stream');
const { pipeline } = require('stream/promises');

const API = 'https://api.pexels.com/videos/search';

function pickFile(v, { uhd, orientation }) {
  const files = (v.video_files || []).filter(f => f && f.link && f.width && f.height && (!f.file_type || f.file_type === 'video/mp4'));
  const long = f => Math.max(f.width, f.height);
  const fits = f => orientation === 'portrait' ? f.height >= f.width : orientation === 'landscape' ? f.width >= f.height : true;
  const pool = files.filter(fits).length ? files.filter(fits) : files;
  const target = uhd ? 3840 : 1920;
  const atLeast = pool.filter(f => long(f) >= target).sort((a, b) => long(a) - long(b));
  return atLeast[0] || pool.sort((a, b) => long(b) - long(a))[0] || null;
}

async function search({ key, query, orientation = 'landscape', uhd = true, perPage = 15 } = {}) {
  if (typeof key !== 'string' || !key.trim()) throw new Error('أدخل مفتاح Pexels المجاني');
  if (typeof query !== 'string' || !query.trim() || query.length > 100) throw new Error('كلمات بحث غير صالحة');
  if (!['portrait', 'landscape', 'square'].includes(orientation)) orientation = 'landscape';
  const u = new URL(API);
  u.searchParams.set('query', query.trim());
  u.searchParams.set('orientation', orientation);
  u.searchParams.set('size', uhd ? 'large' : 'medium');
  u.searchParams.set('per_page', String(Math.min(40, Math.max(1, perPage | 0))));
  const r = await fetch(u, { headers: { Authorization: key.trim() } });
  if (r.status === 401 || r.status === 403) throw new Error('مفتاح Pexels غير صالح');
  if (r.status === 429) throw new Error('تجاوزت حد Pexels المؤقت، أعد المحاولة لاحقاً');
  if (!r.ok) throw new Error('Pexels: خطأ ' + r.status);
  const j = await r.json();
  return (j.videos || []).map(v => {
    const f = pickFile(v, { uhd, orientation });
    return f && { id: v.id, duration: v.duration, image: v.image, page: v.url, author: v.user && v.user.name, authorUrl: v.user && v.user.url, file: { link: f.link, width: f.width, height: f.height } };
  }).filter(Boolean);
}

async function download({ link, id, width, height } = {}, dir, onProgress) {
  let u;
  try { u = new URL(link); } catch (e) { throw new Error('رابط غير صالح'); }
  if (u.protocol !== 'https:' || !/(^|\.)pexels\.com$/i.test(u.hostname)) throw new Error('رابط غير مسموح');
  fs.mkdirSync(dir, { recursive: true });
  const name = `pexels-${parseInt(id) || 0}-${parseInt(width) || 0}x${parseInt(height) || 0}.mp4`;
  const out = path.join(dir, name);
  if (fs.existsSync(out) && fs.statSync(out).size > 0) return out; // نُزّل سابقاً
  const tmp = out + '.part';
  const r = await fetch(u);
  if (!r.ok || !r.body) throw new Error('تعذّر تنزيل الفيديو: ' + r.status);
  const total = +r.headers.get('content-length') || 0;
  let got = 0, last = 0;
  const body = Readable.fromWeb(r.body);
  body.on('data', c => { got += c.length; const now = Date.now(); if (onProgress && now - last > 200) { last = now; onProgress(got, total); } });
  try { await pipeline(body, fs.createWriteStream(tmp)); }
  catch (e) { try { fs.rmSync(tmp, { force: true }); } catch (x) {} throw e; }
  fs.renameSync(tmp, out);
  if (onProgress) onProgress(total || got, total || got);
  return out;
}

module.exports = { search, download, pickFile };
