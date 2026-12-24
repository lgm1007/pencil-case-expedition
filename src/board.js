// 전장 그리기. 배치 단계에서는 정지 화면을, 전투 단계에서는 engine.js 가 남긴 사건을 시간에 맞춰 재생한다.
// 전투 결과는 이미 계산되어 있으므로 여기서는 보여 주기만 한다(프레임 속도와 결과는 무관하다).
import { COLS, ROWS, TPS, PLAYER_COLS, ENEMY_COLS } from './engine.js';
import { UNITS } from './units.js';
import { spriteCanvas } from './art.js';

const SIDE = [
  { ring: '#f6e7b4', fill: 'rgba(246, 231, 180, 0.28)', bar: '#8fd46a' },
  { ring: '#b48cff', fill: 'rgba(120, 80, 190, 0.34)', bar: '#e2679a' },
];
const STATUS_COLOR = { stun: '#ffd84a', slow: '#6fd3ff', poison: '#b06cf0', mark: '#d7ff4a', weak: '#b9b9b9', haste: '#ff9d3c' };
const SHOT_COLOR = {
  band: '#d9a05b', ballpen: '#5a8dee', chalk: '#ffffff', compass: '#d0d6e0', shuriken: '#ffffff', highlighter: '#d7ff4a', ink: '#6b4bd6',
  mappin: '#ff5a5a', dice: '#ffffff', paint: '#ff7ab8', glue: '#ffe08a', leadcase: '#9aa3b2', stamp: '#e0524d', awl: '#cfd6df',
  crane: '#9be7a0', sticky: '#ffe66b', lamp: '#ffe9a8', clock: '#ffe9a8', battery: '#ffb44a', tape: '#ffffff', calc: '#cfd6df', notebook: '#ffffff',
};

const ease = (t) => 1 - (1 - t) ** 2;
const clamp01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);

export function createBoard(canvas, { reducedMotion = () => false } = {}) {
  const ctx = canvas.getContext('2d');
  let W = 0; // CSS 픽셀
  let H = 0;
  let dpr = 1;
  let vertical = false;
  let cw = 0;
  let ch = 0;
  let bg = null;

  let units = new Map();
  let fx = [];
  let highlight = { cells: [], selected: null, focus: null };

  // 재생 상태
  let result = null;
  let evIdx = 0;
  let time = 0; // 틱
  let playing = false;
  let finished = false;
  let speed = 1;
  let onEnd = null;
  let onTick = null;
  let sudden = false;

  // 논리 좌표(열 x, 줄 y)를 화면 좌표로. 세로 화면에서는 아군이 아래, 적이 위에 온다.
  const sx = (x, y) => (vertical ? (y + 0.5) * cw : (x + 0.5) * cw);
  const sy = (x, y) => (vertical ? (COLS - 1 - x + 0.5) * ch : (y + 0.5) * ch);

  function resize(width, height, isVertical) {
    W = width;
    H = height;
    vertical = isVertical;
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    cw = W / (vertical ? ROWS : COLS);
    ch = H / (vertical ? COLS : ROWS);
    bg = null;
    draw();
  }

  function paintBackground() {
    bg = document.createElement('canvas');
    bg.width = canvas.width;
    bg.height = canvas.height;
    const g = bg.getContext('2d');
    g.scale(dpr, dpr);
    g.fillStyle = '#2f6b57';
    g.fillRect(0, 0, W, H);
    // 구역 표시: 아군 쪽은 밝게, 적 쪽은 잉크색으로
    const zone = (cols, color) => {
      g.fillStyle = color;
      for (const x of cols) {
        for (let y = 0; y < ROWS; y += 1) g.fillRect(sx(x, y) - cw / 2, sy(x, y) - ch / 2, cw, ch);
      }
    };
    zone(PLAYER_COLS, 'rgba(255, 244, 200, 0.10)');
    zone(ENEMY_COLS, 'rgba(58, 42, 92, 0.42)');
    // 커팅 매트의 잔눈금
    g.strokeStyle = 'rgba(255, 255, 255, 0.07)';
    g.lineWidth = 1;
    const fine = Math.min(cw, ch) / 4;
    g.beginPath();
    for (let x = fine; x < W; x += fine) {
      g.moveTo(Math.round(x) + 0.5, 0);
      g.lineTo(Math.round(x) + 0.5, H);
    }
    for (let y = fine; y < H; y += fine) {
      g.moveTo(0, Math.round(y) + 0.5);
      g.lineTo(W, Math.round(y) + 0.5);
    }
    g.stroke();
    g.strokeStyle = 'rgba(255, 255, 255, 0.28)';
    g.lineWidth = 1.5;
    g.beginPath();
    for (let i = 1; i < (vertical ? ROWS : COLS); i += 1) {
      g.moveTo(i * cw, 0);
      g.lineTo(i * cw, H);
    }
    for (let i = 1; i < (vertical ? COLS : ROWS); i += 1) {
      g.moveTo(0, i * ch);
      g.lineTo(W, i * ch);
    }
    g.stroke();
    // 가운데 선
    g.strokeStyle = 'rgba(255, 255, 255, 0.5)';
    g.setLineDash([6, 6]);
    g.lineWidth = 2;
    g.beginPath();
    if (vertical) {
      g.moveTo(0, H / 2);
      g.lineTo(W, H / 2);
    } else {
      g.moveTo(W / 2, 0);
      g.lineTo(W / 2, H);
    }
    g.stroke();
    g.setLineDash([]);
  }

  function makeUnit(o) {
    const d = UNITS[o.u];
    return {
      id: o.id, key: o.u, d, side: o.side, boss: !!o.boss,
      x: o.x, y: o.y, fx: o.x, fy: o.y, mvStart: -99, mvDur: 1, mvKind: 'walk',
      hp: o.max ?? d.hp, max: o.max ?? d.hp, shield: 0, block: o.block ?? d.block ?? 0,
      dead: false, deadAt: 0, bornAt: o.bornAt ?? -99, st: {}, lungeAt: -99, lx: 0, ly: 0, hitAt: -99,
    };
  }

  // 배치 단계: 정지 화면에 놓을 유닛들. list: [{id, u, side, x, y, boss, max}]
  function setUnits(list) {
    result = null;
    playing = false;
    finished = false;
    sudden = false;
    fx = [];
    time = 0;
    units = new Map(list.map((o) => [o.id, makeUnit(o)]));
    draw();
  }

  function setHighlight(h) {
    highlight = { cells: [], selected: null, focus: null, ...h };
    draw();
  }

  function posOf(u, now) {
    const t = clamp01((now - u.mvStart) / u.mvDur);
    const e = u.mvKind === 'walk' ? t : ease(t);
    const x = u.fx + (u.x - u.fx) * e;
    const y = u.fy + (u.y - u.fy) * e;
    let lift = 0;
    if (u.mvKind === 'leap' && t < 1) lift = Math.sin(t * Math.PI) * 1.1;
    return { x, y, lift };
  }

  function addNum(u, text, color, big) {
    if (reducedMotion()) return;
    fx.push({ type: 'num', t0: time, dur: 8, x: u.x, y: u.y, text, color, big, off: (fx.length % 3) - 1 });
  }

  function apply(ev) {
    const [type, tick] = ev;
    if (type === 'mv') {
      const u = units.get(ev[2]);
      if (!u) return;
      const p = posOf(u, tick);
      u.fx = p.x;
      u.fy = p.y;
      u.x = ev[3];
      u.y = ev[4];
      u.mvStart = tick;
      u.mvDur = reducedMotion() ? 0.01 : Math.max(1, ev[5]);
      u.mvKind = ev[6];
    } else if (type === 'at') {
      const u = units.get(ev[2]);
      const t = units.get(ev[3]);
      if (!u || !t) return;
      const d = u.d;
      const color = SHOT_COLOR[u.key] ?? '#ffffff';
      if (d.beam) {
        fx.push({ type: 'beam', t0: tick, dur: 3, x: u.x, y: u.y, dir: u.side === 0 ? 1 : -1, color: u.key === 'fan' ? 'rgba(255,255,255,0.7)' : '#ff4d4d', wide: u.key === 'fan' });
      } else if (d.whirl) {
        fx.push({ type: 'ring', t0: tick, dur: 3, x: u.x, y: u.y, r: 1.5, color: '#ffffff' });
      } else if (d.range === 1) {
        u.lungeAt = tick;
        u.lx = t.x - u.x;
        u.ly = t.y - u.y;
        fx.push({ type: 'slash', t0: tick, dur: 2.5, x: t.x, y: t.y, tall: d.splash === 'col' });
      } else {
        const hits = d.volley ? ev[4].map((id) => units.get(id)).filter(Boolean) : [t];
        for (const o of hits) fx.push({ type: 'shot', t0: tick, dur: 2, x0: u.x, y0: u.y, x1: o.x, y1: o.y, color });
        if (d.splash) fx.push({ type: 'ring', t0: tick + 1.5, dur: 3, x: t.x, y: t.y, r: d.splash === 'square' ? 1.5 : 1.1, color });
      }
    } else if (type === 'hp') {
      const u = units.get(ev[2]);
      if (!u) return;
      u.hp = ev[3];
      u.shield = ev[4];
      const delta = ev[5];
      const flag = ev[6];
      if (flag === 'miss') addNum(u, '빗나감', '#cfe8ff');
      else if (flag === 'block') addNum(u, '막음', '#e6d3a8');
      else if (flag === 'shield') fx.push({ type: 'ring', t0: tick, dur: 3, x: u.x, y: u.y, r: 0.55, color: '#ffe66b' });
      else if (delta < 0) {
        u.hitAt = tick;
        const dice = flag[0] === 'd' ? ` ×${flag[1]}` : '';
        const color = flag === 'poison' ? '#c79bff' : flag === 'thorn' ? '#ffb86b' : flag === 'sd' ? '#aaaaaa' : flag === 'crit' ? '#ffe14a' : u.side === 0 ? '#ff8f8f' : '#ffffff';
        addNum(u, `${-delta}${dice}`, color, flag === 'crit' || dice.endsWith('6') || dice.endsWith('5'));
      } else if (delta > 0 && flag !== 'regen') addNum(u, `+${delta}`, '#8ff0a0');
    } else if (type === 'st') {
      const u = units.get(ev[2]);
      if (!u) return;
      const kind = ev[3];
      if (kind === 'block') u.block = ev[4];
      else if (kind === 'clear') u.st = {};
      else if (kind === 'grow') addNum(u, '공격력↑', '#ffe14a');
      else if (kind === 'shred') u.st.shred = tick + 9999;
      else u.st[kind] = tick + ev[4];
    } else if (type === 'die') {
      const u = units.get(ev[2]);
      if (!u) return;
      u.dead = true;
      u.deadAt = tick;
      u.hp = 0;
    } else if (type === 'sp') {
      const u = makeUnit({ id: ev[2], u: ev[3], side: ev[4], x: ev[5], y: ev[6], max: ev[7], bornAt: tick });
      units.set(u.id, u);
    } else if (type === 'ab') {
      const u = units.get(ev[2]);
      const t = units.get(ev[4]);
      if (!u || !t) return;
      const color = { heal: '#8ff0a0', shield: '#ffe66b', boost: '#ffb44a', cleanse: '#ffffff', pull: '#ff6b9a' }[ev[3]] ?? '#ffffff';
      fx.push({ type: 'link', t0: tick, dur: 3, x0: u.x, y0: u.y, x1: t.x, y1: t.y, color });
    } else if (type === 'sd') {
      sudden = true;
    }
  }

  function drawUnit(u, now) {
    const p = posOf(u, now);
    let alpha = 1;
    let scale = 1;
    if (u.dead) {
      const t = (now - u.deadAt) / 4;
      if (t >= 1) return;
      alpha = 1 - t;
      scale = 1 - t * 0.4;
    }
    if (now - u.bornAt < 3) scale *= 0.5 + clamp01((now - u.bornAt) / 3) * 0.5;
    const cell = Math.min(cw, ch);
    const s = cell * (u.boss ? 1.06 : 0.86) * scale;
    let cx = sx(p.x, p.y);
    let cy = sy(p.x, p.y);
    const still = reducedMotion();
    // 근접 공격: 대상 쪽으로 잠깐 내민다.
    const lt = (now - u.lungeAt) / 2.5;
    if (!still && lt >= 0 && lt < 1) {
      const k = Math.sin(lt * Math.PI) * 0.28;
      const tx = sx(u.x + u.lx, u.y + u.ly) - sx(u.x, u.y);
      const ty = sy(u.x + u.lx, u.y + u.ly) - sy(u.x, u.y);
      cx += tx * k;
      cy += ty * k;
    }
    const ht = (now - u.hitAt) / 2;
    if (!still && ht >= 0 && ht < 1) cx += Math.sin(ht * Math.PI * 3) * cell * 0.04;
    const fly = u.d.fly ? cell * (0.16 + (still || !playing ? 0 : Math.sin(now * 0.35 + u.id) * 0.03)) : 0;
    const lift = p.lift * cell * 0.5 + fly;
    ctx.globalAlpha = alpha;
    // 받침: 어느 편인지 색으로 구분한다.
    const side = SIDE[u.side];
    ctx.beginPath();
    ctx.ellipse(cx, cy + s * 0.36, s * (0.4 - (lift > 0 ? 0.08 : 0)), s * 0.14, 0, 0, Math.PI * 2);
    ctx.fillStyle = side.fill;
    ctx.fill();
    ctx.lineWidth = Math.max(1.5, cell * 0.03);
    ctx.strokeStyle = side.ring;
    ctx.stroke();
    const img = spriteCanvas(u.key, u.side === 1, s * dpr);
    ctx.drawImage(img, cx - s / 2, cy - s * 0.56 - lift, s, s);
    if (u.boss) {
      // 대장 표시: 작은 왕관
      const w = s * 0.34;
      const bx = cx - w / 2;
      const by = cy - s * 0.66 - lift;
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(bx, by - w * 0.5);
      ctx.lineTo(bx + w * 0.25, by - w * 0.22);
      ctx.lineTo(bx + w * 0.5, by - w * 0.62);
      ctx.lineTo(bx + w * 0.75, by - w * 0.22);
      ctx.lineTo(bx + w, by - w * 0.5);
      ctx.lineTo(bx + w, by);
      ctx.closePath();
      ctx.fillStyle = '#ffd23e';
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = '#5a3d00';
      ctx.stroke();
    }
    if (!u.dead) {
      // 체력 막대
      const bw = cell * 0.62;
      const bh = Math.max(3, cell * 0.07);
      const bx = cx - bw / 2;
      const by = cy + s * 0.44;
      ctx.fillStyle = 'rgba(15, 20, 18, 0.75)';
      ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
      const total = Math.max(u.max, u.hp + u.shield);
      ctx.fillStyle = side.bar;
      ctx.fillRect(bx, by, (bw * u.hp) / total, bh);
      if (u.shield > 0) {
        ctx.fillStyle = '#fff3a6';
        ctx.fillRect(bx + (bw * u.hp) / total, by, (bw * u.shield) / total, bh);
      }
      // 상태 표시: 색 점
      const marks = [];
      for (const k of Object.keys(STATUS_COLOR)) if (u.st[k] > now) marks.push(STATUS_COLOR[k]);
      for (let i = 0; i < u.block; i += 1) marks.push('#e6d3a8');
      const r = Math.max(2, cell * 0.04);
      marks.forEach((color, i) => {
        ctx.beginPath();
        ctx.arc(cx - ((marks.length - 1) * r * 1.3) + i * r * 2.6, by + bh + r * 1.7, r, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = 'rgba(0,0,0,0.55)';
        ctx.stroke();
      });
      if (u.st.stun > now && !still) {
        // 기절: 머리 위에서 도는 별 둘
        for (let i = 0; i < 2; i += 1) {
          const a = now * 0.6 + i * Math.PI;
          ctx.beginPath();
          ctx.arc(cx + Math.cos(a) * s * 0.22, cy - s * 0.5 - lift + Math.sin(a) * s * 0.06, r * 1.1, 0, Math.PI * 2);
          ctx.fillStyle = '#ffd84a';
          ctx.fill();
        }
      }
    }
    ctx.globalAlpha = 1;
  }

  function drawFx(now) {
    const cell = Math.min(cw, ch);
    const still = reducedMotion();
    fx = fx.filter((f) => now < f.t0 + f.dur);
    for (const f of fx) {
      const t = (now - f.t0) / f.dur;
      if (t < 0) continue;
      if (f.type === 'shot') {
        const x = sx(f.x0, f.y0) + (sx(f.x1, f.y1) - sx(f.x0, f.y0)) * t;
        const y = sy(f.x0, f.y0) + (sy(f.x1, f.y1) - sy(f.x0, f.y0)) * t - Math.sin(t * Math.PI) * cell * 0.12;
        if (still) {
          ctx.globalAlpha = 0.5 * (1 - t);
          ctx.strokeStyle = f.color;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(sx(f.x0, f.y0), sy(f.x0, f.y0));
          ctx.lineTo(sx(f.x1, f.y1), sy(f.x1, f.y1));
          ctx.stroke();
          ctx.globalAlpha = 1;
        } else {
          ctx.beginPath();
          ctx.arc(x, y, cell * 0.07, 0, Math.PI * 2);
          ctx.fillStyle = f.color;
          ctx.fill();
          ctx.lineWidth = 1.5;
          ctx.strokeStyle = 'rgba(20, 16, 30, 0.8)';
          ctx.stroke();
        }
      } else if (f.type === 'beam') {
        ctx.globalAlpha = (1 - t) * 0.85;
        ctx.strokeStyle = f.color;
        ctx.lineWidth = f.wide ? ch * 0.5 : cell * 0.08;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(sx(f.x, f.y), sy(f.x, f.y));
        const end = f.dir > 0 ? COLS - 0.6 : -0.4;
        ctx.lineTo(sx(end, f.y), sy(end, f.y));
        if (f.wide) ctx.globalAlpha = (1 - t) * 0.25;
        ctx.stroke();
        ctx.globalAlpha = 1;
      } else if (f.type === 'ring') {
        ctx.globalAlpha = (1 - t) * 0.8;
        ctx.strokeStyle = f.color;
        ctx.lineWidth = cell * 0.06;
        ctx.beginPath();
        ctx.arc(sx(f.x, f.y), sy(f.x, f.y), cell * f.r * (still ? 1 : 0.3 + 0.7 * ease(t)), 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      } else if (f.type === 'slash' && !still) {
        ctx.globalAlpha = 1 - t;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = cell * 0.07;
        ctx.lineCap = 'round';
        const x = sx(f.x, f.y);
        const y = sy(f.x, f.y);
        const r = cell * (f.tall ? 0.9 : 0.32);
        ctx.beginPath();
        ctx.moveTo(x - r * 0.5, y - r);
        ctx.lineTo(x + r * 0.5 * (t * 2 - 1), y - r + r * 2 * t);
        ctx.stroke();
        ctx.globalAlpha = 1;
      } else if (f.type === 'link') {
        ctx.globalAlpha = (1 - t) * 0.8;
        ctx.strokeStyle = f.color;
        ctx.lineWidth = cell * 0.05;
        ctx.setLineDash([cell * 0.1, cell * 0.08]);
        ctx.beginPath();
        ctx.moveTo(sx(f.x0, f.y0), sy(f.x0, f.y0));
        ctx.lineTo(sx(f.x1, f.y1), sy(f.x1, f.y1));
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;
      } else if (f.type === 'num') {
        const size = Math.max(10, cell * (f.big ? 0.3 : 0.21));
        ctx.font = `800 ${size}px system-ui, -apple-system, 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif`;
        ctx.textAlign = 'center';
        ctx.globalAlpha = t < 0.7 ? 1 : (1 - t) / 0.3;
        const x = sx(f.x, f.y) + f.off * cell * 0.18;
        const y = sy(f.x, f.y) - cell * (0.3 + t * 0.35);
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(20, 16, 30, 0.85)';
        ctx.strokeText(f.text, x, y);
        ctx.fillStyle = f.color;
        ctx.fillText(f.text, x, y);
        ctx.globalAlpha = 1;
      }
    }
  }

  function draw() {
    if (!W || !H) return;
    if (!bg) paintBackground();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(bg, 0, 0);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // 놓을 수 있는 칸과 고른 칸
    for (const [x, y] of highlight.cells) {
      ctx.fillStyle = 'rgba(255, 240, 170, 0.2)';
      ctx.fillRect(sx(x, y) - cw / 2 + 2, sy(x, y) - ch / 2 + 2, cw - 4, ch - 4);
      ctx.strokeStyle = 'rgba(255, 240, 170, 0.85)';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 4]);
      ctx.strokeRect(sx(x, y) - cw / 2 + 3, sy(x, y) - ch / 2 + 3, cw - 6, ch - 6);
      ctx.setLineDash([]);
    }
    if (highlight.selected) {
      const [x, y] = highlight.selected;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3;
      ctx.strokeRect(sx(x, y) - cw / 2 + 2, sy(x, y) - ch / 2 + 2, cw - 4, ch - 4);
    }
    const list = [...units.values()].sort((a, b) => {
      const pa = posOf(a, time);
      const pb = posOf(b, time);
      return sy(pa.x, pa.y) - sy(pb.x, pb.y) || a.id - b.id;
    });
    for (const u of list) drawUnit(u, time);
    drawFx(time);
    if (sudden && !finished) {
      ctx.fillStyle = 'rgba(40, 10, 20, 0.16)';
      ctx.fillRect(0, 0, W, H);
    }
  }

  // 전투 재생을 준비한다. res 는 simulate() 의 결과.
  function load(res, handlers = {}) {
    result = res;
    evIdx = 0;
    time = 0;
    fx = [];
    sudden = false;
    finished = false;
    playing = true;
    onEnd = handlers.onEnd ?? null;
    onTick = handlers.onTick ?? null;
    units = new Map(res.initial.map((o) => [o.id, makeUnit(o)]));
    step(0);
  }

  function counts() {
    let a = 0;
    let b = 0;
    for (const u of units.values()) {
      if (u.dead) continue;
      if (u.side === 0) a += 1;
      else b += 1;
    }
    return [a, b];
  }

  function step(dtSec) {
    if (!result || finished) return;
    if (playing) time += dtSec * TPS * speed;
    const end = result.ticks + 6;
    if (time > end) time = end;
    while (evIdx < result.events.length && result.events[evIdx][1] <= time) {
      apply(result.events[evIdx]);
      evIdx += 1;
    }
    draw();
    onTick?.({ seconds: Math.min(time, result.ticks) / TPS, counts: counts(), sudden });
    if (time >= end) {
      finished = true;
      playing = false;
      onEnd?.(result);
    }
  }

  // 남은 사건을 한꺼번에 적용하고 끝낸다.
  function skip() {
    if (!result || finished) return;
    while (evIdx < result.events.length) {
      apply(result.events[evIdx]);
      evIdx += 1;
    }
    time = result.ticks + 6;
    fx = [];
    for (const u of units.values()) {
      u.mvStart = -99;
      u.lungeAt = -99;
      u.hitAt = -99;
    }
    draw();
    onTick?.({ seconds: result.ticks / TPS, counts: counts(), sudden });
    finished = true;
    playing = false;
    onEnd?.(result);
  }

  return {
    resize, setUnits, setHighlight, draw, load, step, skip,
    setSpeed: (s) => { speed = s; },
    setPlaying: (p) => { if (!finished) playing = p; },
    get playing() { return playing; },
    get active() { return !!result && !finished; },
    get vertical() { return vertical; },
  };
}
