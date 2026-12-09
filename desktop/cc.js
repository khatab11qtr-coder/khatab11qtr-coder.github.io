// جسر تشغيل Claude Code المثبّت على جهاز المستخدم (يستخدم تسجيل دخوله هو). لا يعتمد على Electron ليسهل اختباره.
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');

// يبحث عن Claude Code: أولاً في أماكن التثبيت المعروفة (لا يعتمد على PATH)، ثم في PATH
function findClaude({ platform = process.platform, home = os.homedir(), env = process.env, exists = fs.existsSync } = {}) {
  const win = platform === 'win32';
  const cands = win
    ? [path.join(home, '.local', 'bin', 'claude.exe'), env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'Programs', 'claude', 'claude.exe'), env.APPDATA && path.join(env.APPDATA, 'npm', 'claude.cmd')]
    : [path.join(home, '.local', 'bin', 'claude'), '/usr/local/bin/claude', '/opt/homebrew/bin/claude'];
  for (const c of cands) if (c && exists(c)) return { cmd: c, shell: win && /\.cmd$/i.test(c) };
  return { cmd: 'claude', shell: win };
}

function run(args, { cwd, input, timeout = 240000 } = {}) {
  return new Promise((resolve, reject) => {
    const c = findClaude();
    let p;
    try { p = spawn(c.shell && /\s/.test(c.cmd) ? `"${c.cmd}"` : c.cmd, args, { cwd, shell: c.shell, windowsHide: true }); }
    catch (e) { return reject(new Error('NOT_FOUND')); }
    let out = '', err = '', done = false;
    const finish = (fn, v) => { if (done) return; done = true; clearTimeout(t); fn(v); };
    const t = setTimeout(() => { try { p.kill(); } catch (e) {} finish(reject, new Error('انتهت المهلة (٤ دقائق) دون رد من Claude Code')); }, timeout);
    p.stdout.on('data', d => out += d);
    p.stderr.on('data', d => err += d);
    p.on('error', e => finish(reject, new Error(e.code === 'ENOENT' ? 'NOT_FOUND' : e.message)));
    p.on('close', code => {
      if (code === 0) return finish(resolve, out);
      if (/not recognized|not found|ENOENT/i.test(err)) return finish(reject, new Error('NOT_FOUND'));
      finish(reject, new Error((err || out || 'خرج Claude Code بالرمز ' + code).trim().slice(0, 400)));
    });
    if (input) p.stdin.write(input);
    p.stdin.end();
  });
}

async function check() {
  try {
    const v = (await run(['--version'], { timeout: 20000 })).trim();
    return { ok: true, version: v };
  } catch (e) {
    return { ok: false, error: e.message === 'NOT_FOUND' ? 'Claude Code غير مثبّت أو غير موجود في PATH' : e.message };
  }
}

async function plan({ prompt, frames = [] }) {
  if (typeof prompt !== 'string' || !prompt || prompt.length > 200000) throw new Error('طلب غير صالح');
  if (!Array.isArray(frames) || frames.length > 6) throw new Error('لقطات غير صالحة');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qs-'));
  try {
    frames.forEach((b64, i) => {
      if (typeof b64 !== 'string' || b64.length > 3e6) throw new Error('لقطة كبيرة جداً');
      fs.writeFileSync(path.join(dir, `frame${i + 1}.jpg`), Buffer.from(b64, 'base64'));
    });
    // أداة القراءة فقط (لقراءة اللقطات)، بدون حفظ جلسة، والنص يمرّ عبر stdin
    const out = await run(['-p', '--output-format', 'text', '--tools', 'Read', '--max-turns', '8', '--no-session-persistence'], { cwd: dir, input: prompt });
    return out;
  } catch (e) {
    if (e.message === 'NOT_FOUND') throw new Error('Claude Code غير مثبّت. ثبّته ثم سجّل الدخول بحسابك (اكتب claude في الطرفية مرة واحدة).');
    if (/login|log in|authenticat|credential|401/i.test(e.message)) throw new Error('Claude Code غير مسجّل الدخول. شغّل claude في الطرفية وسجّل دخولك بحسابك ثم أعد المحاولة.');
    throw e;
  } finally {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {}
  }
}

module.exports = { check, plan, findClaude };
