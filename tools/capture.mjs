// README 에 넣을 스크린샷과 시연 gif 를 헤드리스 크롬으로 찍는다. 외부 패키지 없이 Node 22 의 WebSocket 과 zlib 만 쓴다.
// 사용: (다른 터미널에서) python3 -m http.server 4393 --bind 127.0.0.1
//       node tools/capture.mjs shots   → docs/screenshots/*.png
//       node tools/capture.mjs gif     → docs/demo.gif
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';

const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const BASE = process.env.BASE ?? 'http://127.0.0.1:4393/index.html';
const PORT = 9347;
const root = new URL('..', import.meta.url).pathname;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function launch(width, height, scale = 1) {
  const dir = mkdtempSync(join(tmpdir(), 'cc-chrome-'));
  const proc = spawn(CHROME, [
    '--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${dir}`, '--hide-scrollbars', '--mute-audio',
    '--no-first-run', '--disable-extensions', `--window-size=${width},${height}`, `--force-device-scale-factor=${scale}`, 'about:blank',
  ], { stdio: 'ignore' });
  let target = null;
  for (let i = 0; i < 50 && !target; i += 1) {
    await sleep(200);
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
      target = list.find((t) => t.type === 'page');
    } catch {
      // 아직 뜨는 중
    }
  }
  if (!target) throw new Error('크롬에 연결하지 못했습니다');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r, { once: true }));
  let id = 0;
  const waiting = new Map();
  ws.addEventListener('message', (e) => {
    const msg = JSON.parse(e.data);
    if (msg.id && waiting.has(msg.id)) {
      waiting.get(msg.id)(msg);
      waiting.delete(msg.id);
    }
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    id += 1;
    waiting.set(id, (msg) => (msg.error ? reject(new Error(`${method}: ${msg.error.message}`)) : resolve(msg.result)));
    ws.send(JSON.stringify({ id, method, params }));
  });
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: false });
  return {
    send,
    async open(query = '') {
      await send('Page.navigate', { url: BASE + query });
      await sleep(900);
    },
    async run(code) {
      const r = await send('Runtime.evaluate', { expression: `(async () => { ${code} })()`, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
      return r.result.value;
    },
    async shot() {
      return Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64');
    },
    close() {
      ws.close();
      proc.kill();
    },
  };
}

// ───── PNG 풀기(8비트 RGB/RGBA, 인터레이스 없음)
function decodePng(buf) {
  let pos = 8;
  let width = 0;
  let height = 0;
  let channels = 4;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('latin1', pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      channels = data[9] === 6 ? 4 : 3;
    } else if (type === 'IDAT') idat.push(data);
    pos += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const out = new Uint8Array(width * height * 3);
  let prev = new Uint8Array(stride);
  for (let y = 0; y < height; y += 1) {
    const f = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const cur = new Uint8Array(stride);
    for (let i = 0; i < stride; i += 1) {
      const a = i >= channels ? cur[i - channels] : 0;
      const b = prev[i];
      const c = i >= channels ? prev[i - channels] : 0;
      let v = line[i];
      if (f === 1) v += a;
      else if (f === 2) v += b;
      else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      cur[i] = v & 255;
    }
    for (let x = 0; x < width; x += 1) {
      out[(y * width + x) * 3] = cur[x * channels];
      out[(y * width + x) * 3 + 1] = cur[x * channels + 1];
      out[(y * width + x) * 3 + 2] = cur[x * channels + 2];
    }
    prev = cur;
  }
  return { width, height, rgb: out };
}

// ───── GIF 만들기: 전체 프레임에서 많이 쓰인 색 255개 + 투명색, 앞 프레임과 같은 픽셀은 투명으로 둔다.
function encodeGif(frames, width, height, delayCs) {
  const hist = new Map();
  for (const f of frames) {
    for (let i = 0; i < f.length; i += 3) {
      const k = ((f[i] >> 3) << 10) | ((f[i + 1] >> 3) << 5) | (f[i + 2] >> 3);
      hist.set(k, (hist.get(k) ?? 0) + 1);
    }
  }
  const top = [...hist].sort((a, b) => b[1] - a[1]).slice(0, 255).map(([k]) => k);
  const palette = top.map((k) => [((k >> 10) & 31) * 8 + 4, ((k >> 5) & 31) * 8 + 4, (k & 31) * 8 + 4]);
  const lookup = new Map(top.map((k, i) => [k, i]));
  const nearest = (k) => {
    let idx = lookup.get(k);
    if (idx !== undefined) return idx;
    const r = ((k >> 10) & 31) * 8 + 4;
    const g = ((k >> 5) & 31) * 8 + 4;
    const b = (k & 31) * 8 + 4;
    let best = Infinity;
    for (let i = 0; i < palette.length; i += 1) {
      const d = (palette[i][0] - r) ** 2 + (palette[i][1] - g) ** 2 + (palette[i][2] - b) ** 2;
      if (d < best) {
        best = d;
        idx = i;
      }
    }
    lookup.set(k, idx);
    return idx;
  };
  const TRANSPARENT = 255;
  const bytes = [];
  const push = (...v) => bytes.push(...v);
  const word = (v) => push(v & 255, (v >> 8) & 255);
  push(...Buffer.from('GIF89a'));
  word(width);
  word(height);
  push(0xf7, 0, 0);
  for (let i = 0; i < 256; i += 1) push(...(palette[i] ?? [0, 0, 0]));
  push(0x21, 0xff, 11, ...Buffer.from('NETSCAPE2.0'), 3, 1, 0, 0, 0);
  let prev = null;
  for (const f of frames) {
    const idx = new Uint8Array(width * height);
    for (let p = 0; p < idx.length; p += 1) {
      const i = p * 3;
      const k = ((f[i] >> 3) << 10) | ((f[i + 1] >> 3) << 5) | (f[i + 2] >> 3);
      const c = nearest(k);
      idx[p] = prev && prev[p] === c ? TRANSPARENT : c;
      if (prev) prev[p] = c;
    }
    if (!prev) prev = Uint8Array.from(idx);
    push(0x21, 0xf9, 4, 0x05, delayCs & 255, delayCs >> 8, TRANSPARENT, 0);
    push(0x2c);
    word(0);
    word(0);
    word(width);
    word(height);
    push(0, 8);
    // LZW
    const out = [];
    let cur = 0;
    let bits = 0;
    const emit = (code, size) => {
      cur |= code << bits;
      bits += size;
      while (bits >= 8) {
        out.push(cur & 255);
        cur >>>= 8;
        bits -= 8;
      }
    };
    let dict = new Map();
    let next = 258;
    let size = 9;
    emit(256, size);
    let w = idx[0];
    for (let p = 1; p < idx.length; p += 1) {
      const c = idx[p];
      const key = w * 256 + c;
      const found = dict.get(key);
      if (found !== undefined) w = found;
      else {
        emit(w, size);
        dict.set(key, next);
        next += 1;
        if (next > (1 << size) && size < 12) size += 1;
        if (next >= 4095) {
          emit(256, size);
          dict = new Map();
          next = 258;
          size = 9;
        }
        w = c;
      }
    }
    emit(w, size);
    emit(257, size);
    if (bits > 0) out.push(cur & 255);
    for (let i = 0; i < out.length; i += 255) {
      const chunk = out.slice(i, i + 255);
      push(chunk.length, ...chunk);
    }
    push(0);
  }
  push(0x3b);
  return Buffer.from(bytes);
}

const mode = process.argv[2];

if (mode === 'shots') {
  const dir = join(root, 'docs/screenshots');
  mkdirSync(dir, { recursive: true });
  const b = await launch(960, 540, 1);
  const save = async (name) => writeFileSync(join(dir, `${name}.png`), await b.shot());
  await b.open('?seed=7');
  await save('title');
  await b.run('pencilCaseExpedition.start()');
  await sleep(300);
  await save('map');
  await b.open('?seed=7&round=9');
  await b.run("pencilCaseExpedition.start(); pencilCaseExpedition.openDeck(); document.querySelector('#deck-grid .card.is-out').click();");
  await sleep(300);
  await save('deck');
  await b.open('?seed=7&round=9');
  await b.run('pencilCaseExpedition.start(); pencilCaseExpedition.draw();');
  await sleep(700);
  await save('shuffle');
  await sleep(1100);
  await save('deal');
  await b.run("pencilCaseExpedition.skipDraw(); pencilCaseExpedition.autoDeploy(); document.querySelector('.hand .card:not(.is-placed)').click();");
  await sleep(300);
  await save('deploy');
  await b.run('pencilCaseExpedition.fight();');
  await sleep(5200);
  await save('battle');
  await b.run('pencilCaseExpedition.finishBattle();');
  await sleep(300);
  await save('result');
  // 이길 때까지 다시 뽑아 보상 화면을 찍는다.
  await b.run("for (let i = 0; i < 30 && !pencilCaseExpedition.result.win; i += 1) { pencilCaseExpedition.draw(); pencilCaseExpedition.autoDeploy(); pencilCaseExpedition.finishBattle(); } document.querySelector('#btn-reward').click(); document.querySelector('#reward-cards .card').click();");
  await sleep(300);
  await save('reward');
  await b.open('?seed=7&round=25');
  await b.run("pencilCaseExpedition.start(); for (let i = 0; i < 200 && pencilCaseExpedition.state !== 'done'; i += 1) { pencilCaseExpedition.draw(); pencilCaseExpedition.autoDeploy(); if (pencilCaseExpedition.finishBattle().win) pencilCaseExpedition.claim(0); }");
  await sleep(300);
  await save('done');
  b.close();
  await sleep(500);
  const t = await launch(375, 812, 2);
  await t.open('?seed=7&round=16');
  await t.run("pencilCaseExpedition.start(); pencilCaseExpedition.draw(); pencilCaseExpedition.skipDraw(); pencilCaseExpedition.autoDeploy(); document.querySelector('.hand .card.is-placed').click();");
  await sleep(300);
  writeFileSync(join(dir, 'tall.png'), await t.shot());
  t.close();
  console.log('스크린샷 저장');
} else if (mode === 'gif') {
  const W = 560;
  const H = 315;
  const b = await launch(W, H, 1);
  await b.open(`?seed=${process.env.SEED ?? 7}&round=${process.env.ROUND ?? 6}`);
  const frames = [];
  let recording = true;
  const record = (async () => {
    while (recording) {
      const t0 = Date.now();
      frames.push(decodePng(await b.shot()).rgb);
      await sleep(Math.max(0, 100 - (Date.now() - t0)));
    }
  })();
  await sleep(900);
  await b.run('pencilCaseExpedition.start()');
  await sleep(1300);
  await b.run("document.querySelector('#btn-go').click()");
  await sleep(2700);
  // 규칙 배치가 정한 자리에 한 장씩 놓는다.
  const plan = await b.run("const { autoPlay } = await import('./src/ai.js'); const { roundSetup } = await import('./src/rounds.js'); const s = roundSetup(pencilCaseExpedition.round); return autoPlay(pencilCaseExpedition.hand, s.deploy, s.enemy);");
  for (const p of plan) {
    await b.run(`document.querySelector('.hand .card[data-id="${p.u}"]').click()`);
    await sleep(450);
    await b.run(`document.querySelector('.cell[data-x="${p.x}"][data-y="${p.y}"]').click()`);
    await sleep(450);
  }
  await sleep(400);
  await b.run("pencilCaseExpedition.speed(2); document.querySelector('#btn-fight').click()");
  for (let i = 0; i < 200 && (await b.run('return pencilCaseExpedition.state')) === 'battle'; i += 1) await sleep(200);
  await sleep(1500);
  if (await b.run('return pencilCaseExpedition.result.win')) {
    await b.run("document.querySelector('#btn-reward').click()");
    await sleep(1200);
    await b.run("document.querySelector('#reward-cards .card').click()");
    await sleep(1300);
  }
  recording = false;
  await record;
  b.close();
  const gif = encodeGif(frames, W, H, 10);
  writeFileSync(join(root, 'docs/demo.gif'), gif);
  console.log(`gif ${frames.length}프레임, ${(gif.length / 1e6).toFixed(2)}MB`);
} else {
  console.log('사용: node tools/capture.mjs shots | gif');
}
