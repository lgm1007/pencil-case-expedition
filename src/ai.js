// 정해진 규칙으로 덱을 고르고 유닛을 배치한다. 게임 안의 "자동 배치" 단추와 난이도 측정 도구(tools/)가 같이 쓴다.
import { UNITS } from './units.js';
import { ROWS } from './engine.js';

// 유닛의 기본 평가. 무작위 편성끼리 여러 번 싸워 잰 승률에서 나온 값(tools/balance.mjs)이고 1이 평균이다.
export const POWER = {
  paperweight: 1.22, clipboard: 1.19, stamp: 1.19, dictionary: 1.18, shredder: 1.18, fountain: 1.17, mug: 1.17, tapedisp: 1.16,
  padlock: 1.16, magnet: 1.14, dice: 1.13, eraser: 1.11, binder: 1.07, punch: 1.07, compass: 1.06, crane: 1.04, sticky: 1.04,
  top: 1.04, glue: 1.04, shuriken: 1.01, notebook: 1.01, tape: 0.99, car: 0.99, laser: 0.98, awl: 0.98, band: 0.98, box: 0.97,
  paint: 0.96, leadcase: 0.95, brush: 0.94, pencil: 0.94, mappin: 0.94, stapler: 0.94, mouse: 0.93, ball: 0.93, carver: 0.92,
  ink: 0.92, fan: 0.92, highlighter: 0.91, scissors: 0.9, plane: 0.9, tack: 0.89, sharp: 0.89, cutter: 0.89, ballpen: 0.88,
  chalk: 0.88, lamp: 0.88, battery: 0.88, clock: 0.79, calc: 0.75,
};

const isFront = (d) => d.role === 'guard' || (d.range === 1 && !d.fly && !d.leap && d.role !== 'support') || d.id === 'magnet';
const isBack = (d) => d.range >= 3 || (d.role === 'support' && d.id !== 'magnet');

// 적 구성의 특징을 센다. enemy: [{u, x, y, boss}]
export function analyze(enemy) {
  const info = { n: enemy.length, fly: 0, armor: 0, ranged: 0, leap: 0, splash: 0, heal: 0, big: 0, debuff: 0, taunt: 0, rows: new Array(ROWS).fill(0), boss: 0 };
  for (const e of enemy) {
    const d = UNITS[e.u];
    const w = e.boss ? 2 : 1;
    if (d.fly) info.fly += 1;
    info.armor += d.armor * w;
    if (d.range >= 2) info.ranged += 1;
    if (d.leap || d.aim === 'ranged' || d.pull) info.leap += 1;
    if (d.splash || d.volley || d.whirl || d.beam) info.splash += 1;
    if (d.heal || d.cleanse || d.regen || d.lifesteal) info.heal += 1;
    if (d.atk >= 16 || d.charge) info.big += 1;
    if (d.poison || d.slow || d.weaken || d.mark || d.atkSlow) info.debuff += 1;
    if (d.taunt) info.taunt += 1;
    if (e.boss) info.boss += 1;
    info.rows[e.y] += w;
  }
  return info;
}

// 이 적을 상대로 유닛이 얼마나 쓸모 있는지. 클수록 좋다.
export function scoreUnit(id, info) {
  const d = UNITS[id];
  let s = POWER[id] ?? 1;
  const n = Math.max(1, info.n);
  const fly = info.fly / n;
  const armor = info.armor / n;
  const ranged = info.ranged / n;
  const perHit = d.atk * (d.dice ? 3.5 : 1);
  if (d.range === 1 && !d.fly) s -= 1.3 * fly;
  else if (d.range >= 2) s += 0.5 * fly;
  if (d.antiAir) s += 2 * fly;
  if (d.pierce || d.shred || d.poison) s += 0.1 * armor;
  else if (perHit <= 9) s -= 0.07 * armor;
  else if (perHit >= 16) s += 0.03 * armor;
  if (d.splash || d.volley || d.whirl || d.beam) s += 0.07 * (info.n - 5);
  if (d.leap || d.aim === 'ranged' || d.pull || d.aim === 'lowest') s += 0.7 * ranged - 0.2;
  if (d.fly) s += 0.25 - 0.9 * ranged;
  if (d.block) s += 0.25 * (info.big / n) * 4 - 0.25;
  if (d.cleanse) s += 0.2 * info.debuff - 0.3;
  if (d.execute || d.aim === 'lowest') s += 0.1 * info.heal;
  if (d.stunEvery || d.atkSlow || d.weaken) s += 0.15 * info.boss;
  if (d.taunt) s += 0.1 * info.ranged - 0.15 * info.splash;
  return s;
}

export function chooseDeck(owned, enemy, size = 25) {
  const info = analyze(enemy);
  const scored = owned.map((id) => [id, scoreUnit(id, info)]).sort((a, b) => b[1] - a[1]);
  const deck = [];
  const rest = [];
  // 앞줄 유닛이 너무 적으면 뽑기에서 앞줄이 비므로 8장은 채운다.
  for (const [id] of scored) {
    if (deck.length < size) deck.push(id);
    else rest.push(id);
  }
  const fronts = () => deck.filter((id) => isFront(UNITS[id])).length;
  while (fronts() < 9) {
    const add = rest.find((id) => isFront(UNITS[id]));
    if (!add) break;
    let drop = -1;
    for (let i = deck.length - 1; i >= 0; i -= 1) {
      if (!isFront(UNITS[deck[i]])) {
        drop = i;
        break;
      }
    }
    if (drop < 0) break;
    rest.splice(rest.indexOf(add), 1);
    rest.push(deck[drop]);
    deck[drop] = add;
  }
  return deck;
}

// 뽑은 카드 가운데 내보낼 유닛을 고른다.
export function chooseDeploy(hand, limit, enemy) {
  const info = analyze(enemy);
  const scored = hand.map((id) => [id, scoreUnit(id, info)]).sort((a, b) => b[1] - a[1]);
  const maxSupport = Math.max(1, Math.floor(limit / 3));
  const minFront = Math.max(1, Math.round(limit / 3));
  const pick = [];
  let supports = 0;
  for (const [id] of scored) {
    if (pick.length >= limit) break;
    if (UNITS[id].role === 'support') {
      if (supports >= maxSupport) continue;
      supports += 1;
    }
    pick.push(id);
  }
  for (const [id] of scored) {
    if (pick.length >= limit) break;
    if (!pick.includes(id)) pick.push(id);
  }
  // 앞줄이 모자라면 점수가 낮은 뒷줄을 앞줄 유닛으로 바꾼다.
  const fronts = () => pick.filter((id) => isFront(UNITS[id])).length;
  const spare = scored.map(([id]) => id).filter((id) => !pick.includes(id) && isFront(UNITS[id]));
  while (fronts() < minFront && spare.length) {
    let drop = -1;
    for (let i = pick.length - 1; i >= 0; i -= 1) {
      if (!isFront(UNITS[pick[i]])) {
        drop = i;
        break;
      }
    }
    if (drop < 0) break;
    pick[drop] = spare.shift();
  }
  return pick;
}

// 고른 유닛을 놓을 칸을 정한다. 돌려주는 값: [{u, x, y}]
export function place(ids, enemy) {
  const info = analyze(enemy);
  // 적이 많은 줄부터, 같으면 가운데 줄부터
  const rowOrder = [...Array(ROWS).keys()].sort((a, b) => info.rows[b] - info.rows[a] || Math.abs(a - 1.5) - Math.abs(b - 1.5) || a - b);
  const taken = new Map();
  const out = [];
  const key = (x, y) => `${x},${y}`;
  const put = (id, x, y) => {
    taken.set(key(x, y), id);
    out.push({ u: id, x, y });
  };
  const firstFree = (cols, rows = rowOrder) => {
    for (const x of cols) for (const y of rows) if (!taken.has(key(x, y))) return [x, y];
    return null;
  };
  const defs = ids.map((id) => UNITS[id]);
  const guards = defs.filter((d) => d.role === 'guard' && !d.guard).sort((a, b) => b.hp + b.armor * 20 - (a.hp + a.armor * 20));
  const fronts = defs.filter((d) => isFront(d) && d.role !== 'guard').sort((a, b) => b.hp - a.hp);
  const beams = defs.filter((d) => d.beam);
  const auraUnits = defs.filter((d) => d.aura || d.guard);
  const backs = defs.filter((d) => isBack(d) && !d.beam && !d.aura).sort((a, b) => a.hp - b.hp);
  const used = new Set([...guards, ...fronts, ...beams, ...auraUnits, ...backs]);
  const mids = defs.filter((d) => !used.has(d));

  for (const d of guards) put(d.id, ...(firstFree([2, 1, 0])));
  for (const d of fronts) put(d.id, ...(firstFree([2, 1, 0])));
  // 사거리 2이거나 빠른 유닛은 가운데 열, 앞에 아군이 있는 줄부터
  const behindFront = [...rowOrder].sort((a, b) => (taken.has(key(2, b)) ? 1 : 0) - (taken.has(key(2, a)) ? 1 : 0));
  for (const d of mids) put(d.id, ...(d.leap ? firstFree([0, 1, 2], [...rowOrder].reverse()) : firstFree([1, 2, 0], behindFront)));
  for (const d of beams) put(d.id, ...(firstFree([0, 1, 2])));
  // 가장 약한 유닛을 적이 적은 줄의 뒤에 둔다.
  for (const d of backs) put(d.id, ...(firstFree([0, 1, 2], behindFront)));
  // 둘레에 효과를 주는 유닛은 아군이 가장 많이 닿는 빈칸에 둔다.
  for (const d of auraUnits) {
    let best = null;
    const cols = d.guard ? [2, 1, 0] : [1, 0, 2];
    for (const x of cols) {
      for (let y = 0; y < ROWS; y += 1) {
        if (taken.has(key(x, y))) continue;
        let near = 0;
        for (const o of out) {
          if (Math.max(Math.abs(o.x - x), Math.abs(o.y - y)) > 1) continue;
          const od = UNITS[o.u];
          near += d.aura?.armor || d.guard ? 1 : od.role === 'support' ? 0.2 : od.atk * (od.hits ?? 1) / od.cd / 12;
        }
        if (!best || near > best.near) best = { x, y, near };
      }
    }
    put(d.id, best.x, best.y);
  }
  return out;
}

export function autoPlay(hand, limit, enemy) {
  return place(chooseDeploy(hand, limit, enemy), enemy);
}

// 비교용: 아무 카드나 골라 아무 칸에나 놓는다.
export function randomPlay(hand, limit, rng) {
  const ids = [...hand];
  for (let i = ids.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  const cells = [];
  for (let x = 0; x < 3; x += 1) for (let y = 0; y < ROWS; y += 1) cells.push([x, y]);
  for (let i = cells.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [cells[i], cells[j]] = [cells[j], cells[i]];
  }
  return ids.slice(0, limit).map((u, i) => ({ u, x: cells[i][0], y: cells[i][1] }));
}
