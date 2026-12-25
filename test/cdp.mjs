import { spawn, spawnSync } from 'node:child_process'; import https from 'node:https'; import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os';
const here = import.meta.dirname; export const EXT = process.env.EXT || path.join(here, '..', 'extension');
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export async function launch() {
  const srv = https.createServer({ key: fs.readFileSync(here + '/key.pem'), cert: fs.readFileSync(here + '/cert.pem') },
    (q, r) => { r.setHeader('content-type', 'text/html'); r.setHeader('content-security-policy', "require-trusted-types-for 'script'; frame-src 'self'; script-src 'self' 'unsafe-inline'"); r.setHeader('cross-origin-embedder-policy', 'require-corp'); r.setHeader('cross-origin-opener-policy', 'same-origin'); r.end(fs.readFileSync(here + '/meeting.html')); });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'poof-test-'));
  const proc = spawn(process.env.BROWSER || process.env.LOCALAPPDATA + '/Google/Chrome/Application/chrome.exe', ['--headless=new', `--user-data-dir=${dir}`, '--remote-debugging-pipe', '--enable-unsafe-extension-debugging', '--no-first-run',
    '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${process.env.CAM || here + '/cam.mjpeg'}`, '--ignore-certificate-errors', '--mute-audio', '--window-size=1440,900',
    `--host-resolver-rules=MAP meet.google.com 127.0.0.1:${srv.address().port}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
  const quit = setTimeout(() => { console.log('ERR test took too long'); spawnSync('taskkill', ['/PID', String(proc.pid), '/T', '/F']); process.exit(2); }, (process.env.LIMIT || 75) * 1000);
  let id = 0, buf = ''; const wait = new Map(), logs = [];
  proc.stdio[4].on('data', d => { buf += d; let i; while ((i = buf.indexOf('\0')) >= 0) { const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1);
    if (m.id) { const [ok, no] = wait.get(m.id); wait.delete(m.id); m.error ? no(new Error(JSON.stringify(m.error))) : ok(m.result); }
    else if (m.method === 'Runtime.consoleAPICalled') logs.push(m.params.type + ': ' + m.params.args.map(a => a.value ?? a.description).join(' '));
    else if (m.method === 'Runtime.exceptionThrown') logs.push('EXCEPTION ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text)); } });
  const send = (method, params = {}, sessionId) => new Promise((ok, no) => { wait.set(++id, [ok, no]); proc.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + '\0'); });
  const ext = (await send('Extensions.loadUnpacked', { path: EXT })).id;
  await sleep(1500); // the studio opens itself on install; let it, then open our page in front
  for (const t of (await send('Target.getTargets')).targetInfos) if (t.url.includes('/studio/')) await send('Target.closeTarget', { targetId: t.targetId });
  const attach = async targetId => {
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const s = (m, p) => send(m, p, sessionId); await s('Runtime.enable'); await s('Page.enable'); await s('DOM.enable'); await s('Page.bringToFront');
    const js = async (e, ctx) => { const r = await s('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true, userGesture: true, contextId: ctx }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
    const shot = async (f, clip) => fs.writeFileSync(here + '/out/' + f, Buffer.from((await s('Page.captureScreenshot', { format: 'png', ...(clip && { clip: { scale: 1, ...clip } }) })).data, 'base64'));
    return { s, js, shot, targetId };
  };
  const open = async url => attach((await send('Target.createTarget', { url })).targetId);
  fs.mkdirSync(here + '/out', { recursive: true });
  const close = async () => { clearTimeout(quit);  await send('Browser.close').catch(() => {}); srv.close(); await sleep(500); spawnSync('taskkill', ['/PID', String(proc.pid), '/T', '/F']); try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} };
  return { send, open, attach, ext, logs, close };
}
