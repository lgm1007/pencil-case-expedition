// 화면 조각을 만드는 도우미: 요소 만들기, 카드, 유닛 설명, 적 구성 미리보기.
import { UNITS, ROLES } from './units.js';
import { BOSS } from './engine.js';
import { spriteURL } from './art.js';

export const $ = (sel, root = document) => root.querySelector(sel);

export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k === 'style') Object.assign(el.style, v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  for (const c of children.flat()) {
    if (c == null || c === false) continue;
    el.append(c.nodeType ? c : document.createTextNode(String(c)));
  }
  return el;
}

// 적은 라운드의 세기(level)와 대장 여부에 따라 수치가 달라진다.
export function statsOf(id, { level, boss } = {}) {
  const d = UNITS[id];
  const hpMul = level ? level.hp * (boss ? BOSS.hp : 1) : 1;
  const atkMul = level ? level.atk * (boss ? BOSS.atk : 1) : 1;
  return {
    hp: Math.round(d.hp * hpMul),
    atk: Math.round(d.atk * atkMul * 10) / 10,
    range: d.range >= 99 ? '전체' : String(d.range),
    cd: d.cd,
    move: d.move,
    armor: d.armor,
  };
}

const fmt = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

export function unitLabel(id, opts = {}) {
  const d = UNITS[id];
  const s = statsOf(id, opts);
  return `${opts.boss ? '대장 ' : ''}${d.name}, ${ROLES[d.role].name}, 체력 ${s.hp}, 공격력 ${fmt(s.atk)}, 사거리 ${s.range}. ${d.kw}: ${d.desc}`;
}

// 카드. size: 's' 손패, 'm' 덱 목록, 'l' 보상
export function cardEl(id, { size = 's', enemy = false, level, boss, onclick, tag = 'button' } = {}) {
  const d = UNITS[id];
  const s = statsOf(id, { level, boss });
  const el = h(tag, {
    class: `card card--${size}`,
    type: tag === 'button' ? 'button' : null,
    dataset: { id, role: d.role },
    'aria-label': unitLabel(id, { level, boss }),
    onclick,
  },
    h('span', { class: 'card__role', text: ROLES[d.role].name }),
    h('span', { class: 'card__art' }, h('img', { src: spriteURL(id, enemy), alt: '', draggable: 'false' })),
    h('span', { class: 'card__name', text: d.name }),
    h('span', { class: 'card__stats' },
      h('span', { class: 'stat', title: '체력' }, h('i', { text: '체' }), s.hp),
      h('span', { class: 'stat', title: '공격력' }, h('i', { text: '공' }), fmt(s.atk)),
      h('span', { class: 'stat', title: '사거리' }, h('i', { text: '거' }), s.range),
    ),
    h('span', { class: 'card__kw', text: d.kw }),
    size !== 's' && h('span', { class: 'card__desc', text: d.desc }),
  );
  el.style.setProperty('--role', ROLES[d.role].color);
  return el;
}

// 유닛 하나의 자세한 설명. 옆 패널에 넣는다.
export function detailEl(id, { enemy = false, level, boss, note } = {}) {
  const d = UNITS[id];
  const s = statsOf(id, { level, boss });
  const el = h('div', { class: 'detail' },
    h('div', { class: 'detail__head' },
      h('span', { class: 'detail__art' }, h('img', { src: spriteURL(id, enemy), alt: '' })),
      h('div', { class: 'detail__names' },
        h('p', { class: 'detail__name' }, boss ? h('span', { class: 'tag tag--boss', text: '대장' }) : null, d.name),
        h('p', { class: 'detail__role' },
          h('span', { class: 'tag', style: { background: ROLES[d.role].color }, text: ROLES[d.role].name }),
          enemy ? h('span', { class: 'tag tag--enemy', text: '적' }) : null,
        ),
      ),
    ),
    h('dl', { class: 'detail__stats' },
      h('div', {}, h('dt', { text: '체력' }), h('dd', { text: s.hp })),
      h('div', {}, h('dt', { text: '공격력' }), h('dd', { text: fmt(s.atk) })),
      h('div', {}, h('dt', { text: '사거리' }), h('dd', { text: s.range })),
      h('div', {}, h('dt', { text: '공격 간격' }), h('dd', { text: `${s.cd}초` })),
      h('div', {}, h('dt', { text: '이동' }), h('dd', { text: `칸당 ${s.move}초` })),
      h('div', {}, h('dt', { text: '방어력' }), h('dd', { text: s.armor })),
    ),
    h('p', { class: 'detail__desc' }, h('b', { text: d.kw }), ` ${d.desc}`),
    note ? h('p', { class: 'detail__note', text: note }) : null,
  );
  return el;
}

// 적 구성을 전장 모양(3열 × 4줄) 그대로 작게 보여 준다. 누르면 onpick(적 정보)이 불린다.
export function formationEl(setup, onpick) {
  const grid = h('div', { class: 'formation', role: 'group', 'aria-label': '적 구성' });
  for (let y = 0; y < 4; y += 1) {
    for (let x = 5; x <= 7; x += 1) {
      const e = setup.enemy.find((o) => o.x === x && o.y === y);
      if (!e) {
        grid.append(h('span', { class: 'formation__cell' }));
        continue;
      }
      grid.append(h('button', {
        type: 'button',
        class: `formation__cell formation__cell--unit${e.boss ? ' is-boss' : ''}`,
        'aria-label': `적 ${unitLabel(e.u, { level: setup.level, boss: e.boss })}`,
        onclick: () => onpick?.(e),
      }, h('img', { src: spriteURL(e.u, true), alt: '' })));
    }
  }
  return grid;
}

// "지우개 ×2, 분필" 같은 한 줄 요약
export function enemySummary(setup) {
  const count = new Map();
  for (const e of setup.enemy) {
    const name = (e.boss ? '대장 ' : '') + UNITS[e.u].name;
    count.set(name, (count.get(name) ?? 0) + 1);
  }
  return [...count].map(([name, n]) => (n > 1 ? `${name} ×${n}` : name)).join(', ');
}
