// 전투 계산. 화면과 무관하게 한 번에 끝까지 계산하고, 그리는 쪽은 기록된 사건(events)을 시간에 맞춰 재생한다.
// 시간 단위는 틱(1초 = 10틱)이고 난수는 씨앗 하나에서만 나오므로 같은 배치와 씨앗이면 결과가 같다.
import { UNITS } from './units.js';
import { makeRng } from './rng.js';

export const COLS = 8;
export const ROWS = 4;
export const TPS = 10;
export const PLAYER_COLS = [0, 1, 2];
export const ENEMY_COLS = [5, 6, 7];
export const SUDDEN_AT = 300; // 30초부터 지침 피해
export const MAX_TICKS = 450;

// 대장: 체력과 공격력이 높고 기절 시간이 절반이다.
export const BOSS = { hp: 2.6, atk: 1.25, stun: 0.5 };

const T = (sec) => Math.max(1, Math.round(sec * TPS));
const cheb = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
const DIRS = [
  [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1],
];

// setup: { player: [{u, x, y}], enemy: [{u, x, y, boss}], level: {hp, atk}, seed }
export function simulate(setup, opts = {}) {
  const record = opts.record !== false;
  const level = setup.level ?? { hp: 1, atk: 1 };
  const rng = makeRng(setup.seed ?? 1);
  const events = [];
  const emit = record ? (...a) => events.push(a) : () => {};
  const units = [];
  const initial = [];
  const occ = new Array(COLS * ROWS).fill(null);
  let nextId = 1;
  let tick = 0;
  let sudden = 0;

  const at = (x, y) => (x < 0 || y < 0 || x >= COLS || y >= ROWS ? undefined : occ[y * COLS + x]);
  const free = (x, y) => at(x, y) === null;

  function add(key, side, x, y, boss = false, parent = null) {
    const d = UNITS[key];
    const hpMul = side === 1 ? level.hp * (boss ? BOSS.hp : 1) : 1;
    const atkMul = side === 1 ? level.atk * (boss ? BOSS.atk : 1) : 1;
    const ability = d.heal ? ['heal', d.heal]
      : d.shield ? ['shield', d.shield]
      : d.boost ? ['boost', d.boost]
      : d.cleanse ? ['cleanse', d.cleanse]
      : d.summon ? ['summon', d.summon]
      : d.pull ? ['pull', d.pull]
      : null;
    const u = {
      id: nextId, key, d, side, x, y, boss, parent,
      dir: side === 0 ? 1 : -1,
      max: Math.round(d.hp * hpMul), hp: Math.round(d.hp * hpMul),
      atk: d.atk * atkMul, mul: atkMul,
      armor: d.armor, shred: 0, shield: 0, block: d.block ?? 0,
      cdT: T(d.cd), cd: 4, mvT: T(d.move), mv: 0,
      abKind: ability?.[0], ab: ability ? T(ability[1].first ?? ability[1].cd) : 0, abT: ability ? T(ability[1].cd) : 0, abDef: ability?.[1],
      stun: 0, aslowT: 0, aslowM: 1, mslowT: 0, mslowM: 1, weakT: 0, weakM: 1, markT: 0, markM: 1, hasteT: 0, hasteM: 1,
      poison: [],
      auraAtk: 1, auraHaste: 1, auraArmor: 0,
      n: 0, rampM: 1, charged: false, killed: false, dead: false, tgt: null,
    };
    nextId += 1;
    units.push(u);
    occ[y * COLS + x] = u;
    initial.push({ id: u.id, u: key, side, x, y, max: u.max, boss, block: u.block });
    return u;
  }

  // 앞에 선 유닛이 먼저 움직이도록 정렬한 뒤 양쪽을 번갈아 넣는다.
  const ps = [...setup.player].sort((a, b) => b.x - a.x || a.y - b.y);
  const es = [...setup.enemy].sort((a, b) => a.x - b.x || a.y - b.y);
  for (let i = 0; i < Math.max(ps.length, es.length); i += 1) {
    if (ps[i]) add(ps[i].u, 0, ps[i].x, ps[i].y);
    if (es[i]) add(es[i].u, 1, es[i].x, es[i].y, !!es[i].boss);
  }
  const startCount = initial.length;

  const alive = (u) => u.hp > 0 && !u.dead;
  const foesOf = (u) => units.filter((o) => o.side !== u.side && alive(o));
  const alliesOf = (u) => units.filter((o) => o.side === u.side && alive(o));
  const canHit = (u, o) => !(o.d.fly && u.d.range === 1 && !u.d.fly);
  const inRange = (u, o) => (u.d.beam ? u.y === o.y : cheb(u, o) <= u.d.range);

  function armorOf(o) {
    let a = o.armor + o.auraArmor - o.shred;
    if (o.d.brace && o.hp <= o.max * o.d.brace.below) a += o.d.brace.armor;
    return a;
  }

  function nearest(u, list, beam = false) {
    let best = null;
    let bk = null;
    for (const o of list) {
      const dy = Math.abs(o.y - u.y);
      const dist = cheb(u, o);
      const k = beam ? [dy, Math.abs(o.x - u.x), o.hp, o.id] : [dist, dy, o.hp, o.id];
      if (!bk || k[0] < bk[0] || (k[0] === bk[0] && (k[1] < bk[1] || (k[1] === bk[1] && (k[2] < bk[2] || (k[2] === bk[2] && k[3] < bk[3])))))) {
        best = o;
        bk = k;
      }
    }
    return best;
  }

  function pickTarget(u) {
    const foes = foesOf(u).filter((o) => canHit(u, o));
    if (!foes.length) return null;
    const reach = Math.max(u.d.range, 2);
    const taunters = foes.filter((o) => o.d.taunt && cheb(u, o) <= reach);
    if (taunters.length) return nearest(u, taunters);
    const aim = u.d.aim;
    if (aim === 'lowest') {
      let best = foes[0];
      for (const o of foes) {
        if (o.hp < best.hp || (o.hp === best.hp && (cheb(u, o) < cheb(u, best) || (cheb(u, o) === cheb(u, best) && o.id < best.id)))) best = o;
      }
      return best;
    }
    if (aim === 'air') {
      const air = foes.filter((o) => o.d.fly);
      if (air.length) return nearest(u, air);
    }
    if (aim === 'ranged') {
      const back = foes.filter((o) => o.d.range >= 2);
      if (back.length) return nearest(u, back);
    }
    // 이미 때리던 적이 사거리 안에 있으면 그대로 둔다.
    if (u.tgt && alive(u.tgt) && canHit(u, u.tgt) && inRange(u, u.tgt)) return u.tgt;
    return nearest(u, foes, !!u.d.beam);
  }

  function moveTo(u, x, y, kind, dur) {
    occ[u.y * COLS + u.x] = null;
    u.x = x;
    u.y = y;
    occ[y * COLS + x] = u;
    emit('mv', tick, u.id, x, y, dur, kind);
  }

  function step(u, t) {
    const beam = !!u.d.beam;
    const score = (x, y) => {
      const dx = Math.abs(t.x - x);
      const dy = Math.abs(t.y - y);
      return beam ? [dy, dx] : [Math.max(dx, dy), dx + dy];
    };
    const cur = score(u.x, u.y);
    let best = null;
    let bs = cur;
    for (const [ox, oy] of DIRS) {
      const x = u.x + ox;
      const y = u.y + oy;
      if (!free(x, y)) continue;
      const s = score(x, y);
      if (s[0] < bs[0] || (s[0] === bs[0] && s[1] < bs[1])) {
        best = [x, y];
        bs = s;
      }
    }
    if (!best) return false;
    const mvT = Math.max(1, Math.round(u.mvT / (u.mslowT > 0 ? u.mslowM : 1)));
    moveTo(u, best[0], best[1], 'walk', mvT);
    u.mv = mvT;
    return true;
  }

  function hurt(o, dmg, src, flag, direct) {
    if (!alive(o)) return 0;
    let total = dmg;
    if (direct) {
      // 집게가 옆에 있으면 일부를 대신 받는다.
      const g = units.find((a) => a !== o && a.side === o.side && alive(a) && a.d.guard && cheb(a, o) <= 1);
      if (g && !o.d.guard) {
        const part = Math.round(total * g.d.guard);
        if (part > 0) {
          total -= part;
          hurt(g, part, src, 'guard', false);
        }
      }
    }
    let left = total;
    if (o.shield > 0 && flag !== 'sd') {
      const a = Math.min(o.shield, left);
      o.shield -= a;
      left -= a;
    }
    o.hp -= left;
    emit('hp', tick, o.id, Math.max(0, o.hp), o.shield, -total, flag || '');
    if (o.hp <= 0 && !o.killed) {
      o.killed = true;
      if (src && src.d.grow && alive(src)) {
        src.atk += src.d.grow * src.mul;
        emit('st', tick, src.id, 'grow', 0);
      }
    }
    return left;
  }

  function heal(o, amt, flag) {
    if (!alive(o) || sudden > 0) return;
    const before = o.hp;
    o.hp = Math.min(o.max, o.hp + Math.round(amt));
    if (o.hp !== before) emit('hp', tick, o.id, o.hp, o.shield, o.hp - before, flag || 'heal');
  }

  function stun(o, sec) {
    const t = Math.max(1, Math.round(T(sec) * (o.boss ? BOSS.stun : 1)));
    if (t > o.stun) {
      o.stun = t;
      emit('st', tick, o.id, 'stun', t);
    }
  }

  function push(u, o, cells) {
    if (o.d.immovable || !alive(o)) return;
    for (let i = 0; i < cells; i += 1) {
      const x = o.x + u.dir;
      if (!free(x, o.y)) return;
      moveTo(o, x, o.y, 'push', 2);
      o.mv = Math.max(o.mv, 3);
    }
  }

  function hit(u, o, mult, flag, primary, charging) {
    const d = u.d;
    if (!alive(o)) return;
    if (o.d.dodge && rng() < o.d.dodge) {
      emit('hp', tick, o.id, o.hp, o.shield, 0, 'miss');
      return;
    }
    if (o.block > 0) {
      o.block -= 1;
      emit('hp', tick, o.id, o.hp, o.shield, 0, 'block');
      emit('st', tick, o.id, 'block', o.block);
      return;
    }
    let dmg = u.atk * u.auraAtk * (u.weakT > 0 ? u.weakM : 1) * mult;
    if (d.distBonus) dmg *= 1 + d.distBonus * Math.max(0, cheb(u, o) - 1);
    if (d.execute && o.hp <= o.max * d.execute.below) {
      dmg *= d.execute.mult;
      flag = flag || 'crit';
    }
    if (d.antiAir && o.d.fly) dmg *= d.antiAir;
    if (d.hunter && o.d.range >= 2) dmg *= d.hunter;
    const arm = d.pierce ? Math.min(0, armorOf(o)) : armorOf(o);
    dmg = Math.max(dmg * 0.15, dmg - arm);
    if (o.markT > 0) dmg *= o.markM;
    dmg = Math.max(1, Math.round(dmg));
    hurt(o, dmg, u, flag, true);
    if (o.d.thorns && u.d.range === 1 && primary) hurt(u, Math.round(o.d.thorns * o.mul), null, 'thorn', false);
    if (d.lifesteal) heal(u, dmg * d.lifesteal, 'steal');
    // 맞았을 때 걸리는 효과
    if (d.stunEvery && u.n % d.stunEvery === 0) stun(o, d.stun);
    if (charging && d.charge.stun) stun(o, d.charge.stun);
    if (d.atkSlow) {
      o.aslowT = T(d.atkSlow.dur);
      o.aslowM = d.atkSlow.mult;
      emit('st', tick, o.id, 'slow', o.aslowT);
    }
    if (d.slow) {
      o.aslowT = T(d.slow.dur);
      o.aslowM = d.slow.mult;
      o.mslowT = T(d.slow.dur);
      o.mslowM = d.slow.mult;
      emit('st', tick, o.id, 'slow', o.aslowT);
    }
    if (d.weaken) {
      o.weakT = T(d.weaken.dur);
      o.weakM = d.weaken.mult;
      emit('st', tick, o.id, 'weak', o.weakT);
    }
    if (d.mark) {
      o.markT = T(d.mark.dur);
      o.markM = d.mark.mult;
      emit('st', tick, o.id, 'mark', o.markT);
    }
    if (d.poison) {
      if (o.poison.length >= d.poison.max) o.poison.shift();
      o.poison.push({ t: T(d.poison.dur), dps: d.poison.dps * u.mul });
      emit('st', tick, o.id, 'poison', T(d.poison.dur));
    }
    if (d.shred) {
      const cap = o.armor + 6;
      if (o.shred < cap) {
        o.shred = Math.min(cap, o.shred + d.shred);
        emit('st', tick, o.id, 'shred', 0);
      }
    }
  }

  function attack(u, t) {
    const d = u.d;
    u.n += 1;
    u.tgt = t;
    let mult = 1;
    let flag = '';
    if (d.dice) {
      const r = 1 + Math.floor(rng() * 6);
      mult *= r;
      flag = `d${r}`;
    }
    if (d.crit && rng() < d.crit.p) {
      mult *= d.crit.mult;
      flag = 'crit';
    }
    let charging = false;
    if (d.charge && !u.charged) {
      u.charged = true;
      charging = true;
      mult *= d.charge.mult;
      flag = 'crit';
    }
    const foes = foesOf(u).filter((o) => canHit(u, o));
    let targets;
    if (d.beam) targets = foes.filter((o) => o.y === u.y);
    else if (d.volley) targets = foes.filter((o) => cheb(u, o) <= d.range);
    else if (d.whirl) targets = foes.filter((o) => cheb(u, o) <= 1);
    else if (d.splash === 'square') targets = foes.filter((o) => cheb(t, o) <= 1);
    else if (d.splash === 'cross') targets = foes.filter((o) => Math.abs(t.x - o.x) + Math.abs(t.y - o.y) <= 1);
    else if (d.splash === 'col') targets = foes.filter((o) => o.x === t.x && Math.abs(o.y - t.y) <= 1);
    else if (d.line) {
      const bx = t.x + Math.sign(t.x - u.x);
      const by = t.y + Math.sign(t.y - u.y);
      targets = foes.filter((o) => o === t || (o.x === bx && o.y === by));
    } else targets = [t];
    emit('at', tick, u.id, t.id, targets.map((o) => o.id));
    // 선풍기는 먼 적부터 밀어야 뒤가 막히지 않는다.
    if (d.push) targets.sort((a, b) => (b.x - a.x) * u.dir);
    const times = d.hits ?? 1;
    for (const o of targets) {
      for (let i = 0; i < times; i += 1) hit(u, o, mult, flag, o === t, charging);
      if (d.push) push(u, o, d.push);
    }
    if (d.ramp) u.rampM = Math.max(d.rampMin, u.rampM * d.ramp);
    const haste = u.auraHaste * (u.hasteT > 0 ? u.hasteM : 1) * (u.aslowT > 0 ? u.aslowM : 1);
    u.cd = Math.max(2, Math.round((u.cdT * u.rampM) / haste));
  }

  function leap(u) {
    const foes = foesOf(u).sort((a, b) => cheb(u, b) - cheb(u, a) || a.hp - b.hp || a.id - b.id);
    for (const t of foes) {
      const spots = DIRS.map(([ox, oy]) => [t.x + ox, t.y + oy]).filter(([x, y]) => free(x, y));
      if (!spots.length) continue;
      // 대상의 뒤쪽 칸을 먼저 고른다.
      spots.sort((a, b) => (b[0] - a[0]) * u.dir || Math.abs(a[1] - t.y) - Math.abs(b[1] - t.y) || a[1] - b[1]);
      moveTo(u, spots[0][0], spots[0][1], 'leap', 5);
      u.mv = 5;
      u.cd = 6;
      return;
    }
  }

  function ability(u) {
    const a = u.abDef;
    const allies = alliesOf(u);
    if (u.abKind === 'heal') {
      if (sudden > 0) return false;
      let best = null;
      for (const o of allies) {
        if (o.hp >= o.max) continue;
        if (!best || o.hp / o.max < best.hp / best.max) best = o;
      }
      if (!best) return false;
      emit('ab', tick, u.id, 'heal', best.id);
      heal(best, a.amt * u.mul, 'heal');
      return true;
    }
    if (u.abKind === 'shield') {
      if (sudden > 0) return false;
      let best = null;
      for (const o of allies) {
        if (o.shield > 0 || o === u) continue;
        // 체력 비율이 낮은 아군, 같으면 앞에 선 아군
        const k = o.hp / o.max - o.x * u.dir * 0.001;
        if (!best || k < best.k) best = { o, k };
      }
      if (!best) return false;
      best.o.shield = Math.round(a.amt * u.mul);
      emit('ab', tick, u.id, 'shield', best.o.id);
      emit('hp', tick, best.o.id, best.o.hp, best.o.shield, 0, 'shield');
      return true;
    }
    if (u.abKind === 'boost') {
      let best = null;
      for (const o of allies) {
        if (o === u || o.abKind) continue;
        if (!best || o.atk * (o.d.hits ?? 1) / o.d.cd > best.atk * (best.d.hits ?? 1) / best.d.cd) best = o;
      }
      if (!best) return false;
      best.hasteT = T(a.dur);
      best.hasteM = a.haste;
      best.cd = Math.ceil(best.cd / a.haste);
      emit('ab', tick, u.id, 'boost', best.id);
      emit('st', tick, best.id, 'haste', best.hasteT);
      return true;
    }
    if (u.abKind === 'cleanse') {
      if (sudden > 0) return false;
      const bad = (o) => o.poison.length + (o.aslowT > 0) + (o.mslowT > 0) + (o.weakT > 0) + (o.markT > 0) + (o.stun > 0) + (o.shred > 0);
      let best = null;
      for (const o of allies) {
        const k = bad(o) * 10 + (1 - o.hp / o.max);
        if (k > 0 && (!best || k > best.k)) best = { o, k };
      }
      if (!best) return false;
      const o = best.o;
      o.poison = [];
      o.aslowT = 0;
      o.mslowT = 0;
      o.weakT = 0;
      o.markT = 0;
      o.stun = 0;
      o.shred = 0;
      emit('ab', tick, u.id, 'cleanse', o.id);
      emit('st', tick, o.id, 'clear', 0);
      heal(o, a.amt * u.mul, 'heal');
      return true;
    }
    if (u.abKind === 'summon') {
      const kids = units.filter((o) => o.parent === u && alive(o)).length;
      if (kids >= a.max) return false;
      const order = [[u.dir, 0], [u.dir, 1], [u.dir, -1], [0, 1], [0, -1], [-u.dir, 0], [-u.dir, 1], [-u.dir, -1]];
      const spot = order.map(([ox, oy]) => [u.x + ox, u.y + oy]).find(([x, y]) => free(x, y));
      if (!spot) return false;
      const k = add(a.unit, u.side, spot[0], spot[1], false, u);
      k.max = Math.round(k.d.hp * (u.side === 1 ? level.hp : 1));
      k.hp = k.max;
      emit('sp', tick, k.id, a.unit, u.side, spot[0], spot[1], k.max, u.id);
      return true;
    }
    if (u.abKind === 'pull') {
      const foes = foesOf(u).filter((o) => !o.d.immovable && cheb(u, o) >= 2);
      if (!foes.length) return false;
      foes.sort((p, q) => cheb(u, q) - cheb(u, p) || p.hp - q.hp || p.id - q.id);
      const order = [[u.dir, 0], [u.dir, 1], [u.dir, -1], [0, 1], [0, -1]];
      const spot = order.map(([ox, oy]) => [u.x + ox, u.y + oy]).find(([x, y]) => free(x, y));
      if (!spot) return false;
      const o = foes[0];
      emit('ab', tick, u.id, 'pull', o.id);
      moveTo(o, spot[0], spot[1], 'pull', 3);
      o.mv = Math.max(o.mv, 4);
      stun(o, a.stun);
      return true;
    }
    return false;
  }

  function auras() {
    for (const u of units) {
      u.auraAtk = 1;
      u.auraHaste = 1;
      u.auraArmor = 0;
    }
    for (const s of units) {
      if (!s.d.aura || !alive(s)) continue;
      for (const o of units) {
        if (o === s || o.side !== s.side || !alive(o) || cheb(s, o) > 1) continue;
        if (s.d.aura.atk) o.auraAtk = Math.max(o.auraAtk, s.d.aura.atk);
        if (s.d.aura.haste) o.auraHaste = Math.max(o.auraHaste, s.d.aura.haste);
        if (s.d.aura.armor) o.auraArmor = Math.max(o.auraArmor, s.d.aura.armor);
      }
    }
  }

  const sideAlive = (side) => units.some((u) => u.side === side && alive(u));

  // 전투 시작: 도약
  for (const u of [...units]) if (u.d.leap) leap(u);

  let winner = null;
  while (tick < MAX_TICKS && winner === null) {
    tick += 1;
    auras();
    const second = tick % TPS === 0;
    if (second) {
      if (tick >= SUDDEN_AT) {
        sudden += 1;
        if (sudden === 1) emit('sd', tick);
        for (const u of units) if (alive(u)) hurt(u, Math.ceil(u.max * 0.04 * sudden), null, 'sd', false);
      }
      for (const u of units) {
        if (!alive(u)) continue;
        if (u.d.regen && u.hp < u.max) heal(u, u.d.regen * u.mul, 'regen');
        if (u.poison.length) {
          let dps = 0;
          for (const p of u.poison) dps += p.dps;
          hurt(u, Math.round(dps), null, 'poison', false);
        }
      }
    }
    const order = units.slice();
    for (const u of order) {
      if (!alive(u)) continue;
      if (u.aslowT > 0) u.aslowT -= 1;
      if (u.mslowT > 0) u.mslowT -= 1;
      if (u.weakT > 0) u.weakT -= 1;
      if (u.markT > 0) u.markT -= 1;
      if (u.hasteT > 0) u.hasteT -= 1;
      if (u.poison.length) {
        for (const p of u.poison) p.t -= 1;
        if (u.poison[0].t <= 0) u.poison = u.poison.filter((p) => p.t > 0);
      }
      if (u.stun > 0) {
        u.stun -= 1;
        continue;
      }
      if (u.cd > 0) u.cd -= 1;
      if (u.mv > 0) u.mv -= 1;
      if (u.abKind) {
        if (u.ab > 0) u.ab -= 1;
        if (u.ab <= 0) u.ab = ability(u) ? u.abT : 5;
      }
      if (u.mv > 0) continue; // 이동 중에는 공격하지 않는다
      const t = pickTarget(u);
      if (!t) continue;
      if (inRange(u, t)) {
        if (u.cd <= 0) attack(u, t);
      } else if (!step(u, t)) {
        // 길이 막혔으면 닿는 적을 대신 친다.
        if (u.cd <= 0) {
          const alt = nearest(u, foesOf(u).filter((o) => canHit(u, o) && inRange(u, o)));
          if (alt) attack(u, alt);
        }
      }
    }
    for (const u of units) {
      if (!u.dead && u.hp <= 0) {
        u.dead = true;
        if (occ[u.y * COLS + u.x] === u) occ[u.y * COLS + u.x] = null;
        emit('die', tick, u.id);
      }
    }
    const p = sideAlive(0);
    const e = sideAlive(1);
    if (!p) winner = 1;
    else if (!e) winner = 0;
  }
  if (winner === null) winner = 1;

  const sum = (side, f) => units.filter((u) => u.side === side && !u.parent).reduce((s, u) => s + f(u), 0);
  return {
    win: winner === 0,
    ticks: tick,
    seconds: tick / TPS,
    events,
    initial: initial.slice(0, startCount),
    survivors: units.filter(alive).map((u) => ({ id: u.id, u: u.key, side: u.side, hp: u.hp, max: u.max })),
    playerLeft: sum(0, (u) => Math.max(0, u.hp)) / Math.max(1, sum(0, (u) => u.max)),
    enemyLeft: sum(1, (u) => Math.max(0, u.hp)) / Math.max(1, sum(1, (u) => u.max)),
  };
}
