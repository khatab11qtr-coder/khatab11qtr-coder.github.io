// خلفيات جاهزة من مكتبات مجانية: بحث واختيار أفضل ملف (4K أو Full HD) وتنزيله إلى جهاز المستخدم.
// المصادر: Wikimedia Commons (بدون مفتاح)، Pixabay (مفتاح مجاني)، Pexels (مفتاح).
const fs = require('fs'), path = require('path');
const { Readable } = require('stream');
const { pipeline } = require('stream/promises');

const UA = 'QuranStudio/1.0 (desktop video editor)';
const long = f => Math.max(f.width, f.height);
const fitsOrientation = (f, o) => o === 'portrait' ? f.height >= f.width : o === 'landscape' ? f.width >= f.height : true;

// أصغر ملف يحقق الدقة المطلوبة، وإلا الأكبر المتاح
function pickFile(files, { uhd, orientation }) {
  files = files.filter(f => f && f.link && f.width && f.height);
  const fit = files.filter(f => fitsOrientation(f, orientation));
  const pool = fit.length ? fit : files;
  const target = uhd ? 3840 : 1920;
  const atLeast = pool.filter(f => long(f) >= target).sort((a, b) => long(a) - long(b));
  return atLeast[0] || [...pool].sort((a, b) => long(b) - long(a))[0] || null;
}

function checkArgs({ key, query }, needKey) {
  if (needKey && (typeof key !== 'string' || !key.trim())) throw new Error('أدخل المفتاح المجاني لهذا المصدر');
  if (typeof query !== 'string' || !query.trim() || query.length > 100) throw new Error('كلمات بحث غير صالحة');
}

/* ---------- Pexels ---------- */
async function searchPexels({ key, query, orientation, uhd }) {
  checkArgs({ key, query }, true);
  const u = new URL('https://api.pexels.com/videos/search');
  u.searchParams.set('query', query.trim());
  u.searchParams.set('orientation', orientation);
  u.searchParams.set('size', uhd ? 'large' : 'medium');
  u.searchParams.set('per_page', '15');
  const r = await fetch(u, { headers: { Authorization: key.trim() } });
  if (r.status === 401 || r.status === 403) throw new Error('مفتاح Pexels غير صالح');
  if (r.status === 429) throw new Error('تجاوزت حد Pexels المؤقت، أعد المحاولة لاحقاً');
  if (!r.ok) throw new Error('Pexels: خطأ ' + r.status);
  const j = await r.json();
  return (j.videos || []).map(v => {
    const f = pickFile((v.video_files || []).filter(x => !x.file_type || x.file_type === 'video/mp4'), { uhd, orientation });
    return f && { id: v.id, duration: v.duration, page: v.url, author: v.user && v.user.name, license: 'Pexels License', file: { link: f.link, width: f.width, height: f.height } };
  }).filter(Boolean);
}

/* ---------- Pixabay ---------- */
async function searchPixabay({ key, query, orientation, uhd }) {
  checkArgs({ key, query }, true);
  const u = new URL('https://pixabay.com/api/videos/');
  u.searchParams.set('key', key.trim());
  u.searchParams.set('q', query.trim().slice(0, 100));
  u.searchParams.set('video_type', 'film');
  u.searchParams.set('safesearch', 'true');
  u.searchParams.set('per_page', '30');
  const r = await fetch(u);
  if (r.status === 400 || r.status === 401 || r.status === 403) throw new Error('مفتاح Pixabay غير صالح');
  if (r.status === 429) throw new Error('تجاوزت حد Pixabay المؤقت، أعد المحاولة بعد دقيقة');
  if (!r.ok) throw new Error('Pixabay: خطأ ' + r.status);
  const j = await r.json();
  return (j.hits || []).map(h => {
    const files = Object.values(h.videos || {}).filter(x => x && x.url).map(x => ({ link: x.url, width: x.width, height: x.height }));
    const f = pickFile(files, { uhd, orientation });
    return f && fitsOrientation(f, orientation) && { id: h.id, duration: h.duration, page: h.pageURL, author: h.user, license: 'Pixabay Content License', file: f };
  }).filter(Boolean);
}

/* ---------- Wikimedia Commons (بدون مفتاح) ---------- */
const stripHtml = s => String(s || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
// رخص لا تشترط نشر عملك بالرخصة نفسها
const permissive = lic => /public domain|^pd|cc0|^cc[- ]by(?![- ]?sa)/i.test(lic) && !/sa/i.test(lic.replace(/^public domain/i, ''));
async function searchCommons({ query, orientation, uhd, allowShareAlike = false }) {
  checkArgs({ query }, false);
  const run = async (q) => {
    const u = new URL('https://commons.wikimedia.org/w/api.php');
    Object.entries({ action: 'query', format: 'json', generator: 'search', gsrsearch: q, gsrnamespace: '6', gsrlimit: '40',
      prop: 'imageinfo', iiprop: 'url|size|mime|extmetadata', iiextmetadatafilter: 'LicenseShortName|Artist' }).forEach(([k, v]) => u.searchParams.set(k, v));
    const r = await fetch(u, { headers: { 'User-Agent': UA, 'Api-User-Agent': UA } });
    if (!r.ok) throw new Error('Wikimedia: خطأ ' + r.status);
    const j = await r.json();
    return Object.values((j.query && j.query.pages) || {});
  };
  const base = query.trim() + ' filetype:video';
  let pages = uhd ? await run(base + ' filew:>3000') : [];
  if (pages.length < 3) pages = pages.concat(await run(base));
  const seen = new Set();
  const items = [];
  for (const p of pages) {
    const ii = p.imageinfo && p.imageinfo[0];
    if (!ii || seen.has(p.pageid)) continue; seen.add(p.pageid);
    if (!/^video\/(webm|mp4)/i.test(ii.mime || '')) continue;            // Ogg/Theora لا يعمل في المتصفحات الحديثة
    if (!ii.width || !ii.height || (ii.size && ii.size > 900 * 1048576)) continue;
    if (!fitsOrientation(ii, orientation)) continue;
    const md = ii.extmetadata || {};
    const lic = stripHtml(md.LicenseShortName && md.LicenseShortName.value) || 'غير معروفة';
    if (!allowShareAlike && !permissive(lic)) continue;
    items.push({ id: p.pageid, duration: null, page: ii.descriptionurl, author: stripHtml(md.Artist && md.Artist.value).slice(0, 80) || 'Wikimedia Commons', license: lic,
      file: { link: ii.url, width: ii.width, height: ii.height } });
  }
  // الأعلى دقة أولاً عند طلب 4K
  return items.sort((a, b) => uhd ? long(b.file) - long(a.file) : Math.abs(long(a.file) - 1920) - Math.abs(long(b.file) - 1920));
}

const PROVIDERS = {
  commons: { search: searchCommons, host: /^upload\.wikimedia\.org$/i },
  pixabay: { search: searchPixabay, host: /(^|\.)pixabay\.com$/i },
  pexels: { search: searchPexels, host: /(^|\.)pexels\.com$/i }
};

async function search(p = {}) {
  const pr = PROVIDERS[p.provider || 'pexels'];
  if (!pr) throw new Error('مصدر غير معروف');
  const orientation = ['portrait', 'landscape', 'square'].includes(p.orientation) ? p.orientation : 'landscape';
  return pr.search({ ...p, orientation, uhd: p.uhd !== false });
}

async function download({ provider = 'pexels', link, id, width, height } = {}, dir, onProgress) {
  const pr = PROVIDERS[provider];
  if (!pr) throw new Error('مصدر غير معروف');
  let u;
  try { u = new URL(link); } catch (e) { throw new Error('رابط غير صالح'); }
  if (u.protocol !== 'https:' || !pr.host.test(u.hostname)) throw new Error('رابط غير مسموح');
  const ext = /\.webm$/i.test(u.pathname) ? '.webm' : '.mp4';
  fs.mkdirSync(dir, { recursive: true });
  const name = `${provider}-${String(id).replace(/[^0-9a-z]/gi, '').slice(0, 20) || 0}-${parseInt(width) || 0}x${parseInt(height) || 0}${ext}`;
  const out = path.join(dir, name);
  if (fs.existsSync(out) && fs.statSync(out).size > 0) return out; // نُزّل سابقاً
  const tmp = out + '.part';
  const r = await fetch(u, { headers: { 'User-Agent': UA } });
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

module.exports = { search, download, pickFile, permissive };
