// 필통 원정대: 화면 흐름(대기 → 지도 → 덱 편성 → 뽑기 → 배치 → 전투 → 보상)과 저장, 바깥 페이지와의 메시지.
import { UNITS, UNIT_IDS, ROLES, START_DECK } from './units.js';
import { simulate, COLS, ROWS, PLAYER_COLS } from './engine.js';
import { roundSetup, TOTAL_ROUNDS } from './rounds.js';
import { chooseDeck, autoPlay } from './ai.js';
import { drawHand, battleSeed, offerRewards, ownedAt, DECK_SIZE } from './rules.js';
import { parseSeed } from './rng.js';
import { loadSave, writeSave, clearSave, canSave } from './store.js';
import { createBoard } from './board.js';
import { spriteURL } from './art.js';
import { $, h, cardEl, detailEl, formationEl, enemySummary, unitLabel } from './ui.js';
import { buildMap } from './mapview.js';

const CHANNEL = 'pencil-case-expedition';
const stage = $('#stage');
const params = new URLSearchParams(window.location.search);
const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
const reduced = () => motion.matches;
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const ROLE_ORDER = Object.keys(ROLES);
// 받침이 있으면 '을', 없으면 '를'
const eul = (word) => {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  return `${word}${code >= 0 && code < 11172 && code % 28 === 0 ? '를' : '을'}`;
};
// 자식을 갈아 끼운다. 조건에 따라 빠진 자리(null, false)는 건너뛴다.
const fill = (el, ...kids) => el.replaceChildren(...kids.flat().filter((k) => k != null && k !== false));
const byRole = (a, b) => ROLE_ORDER.indexOf(UNITS[a].role) - ROLE_ORDER.indexOf(UNITS[b].role) || UNIT_IDS.indexOf(a) - UNIT_IDS.indexOf(b);

// ───── 상태
const urlSeed = parseSeed(params.get('seed'));
const urlRound = params.has('round') ? clamp(Math.floor(Number(params.get('round')) || 1), 1, TOTAL_ROUNDS) : null;
// 주소 옵션으로 연 경우는 확인용이므로 저장을 읽지도 쓰지도 않는다.
const testMode = urlSeed != null || urlRound != null;
const newSeed = () => (Math.floor(Math.random() * 0xffffffff) ^ Date.now()) >>> 0;

const S = {
  seed: 1, round: 1, owned: [], deck: [], attempt: 0, total: 0, pending: false, done: false,
  phase: 'title', view: 1, hand: [], placed: new Map(), selected: null, inspect: null,
  result: null, speed: 1, draft: null, filter: 'all', pick: null, offers: [], fresh: [],
};

function freshGame(seed, round = 1) {
  S.seed = seed;
  S.round = round;
  S.owned = ownedAt(round, seed);
  S.deck = round === 1 ? [...START_DECK] : chooseDeck(S.owned, roundSetup(round).enemy, DECK_SIZE);
  S.attempt = 0;
  S.total = 0;
  S.pending = false;
  S.done = false;
  S.fresh = [];
}

function restore() {
  const save = testMode ? null : loadSave();
  if (!save) {
    freshGame(urlSeed ?? newSeed(), urlRound ?? 1);
    return;
  }
  const known = (id) => UNIT_IDS.includes(id);
  S.seed = save.seed >>> 0;
  S.round = clamp(save.round | 0, 1, TOTAL_ROUNDS);
  S.owned = [...new Set(save.owned.filter(known))];
  for (const id of START_DECK) if (!S.owned.includes(id)) S.owned.push(id);
  S.deck = [...new Set(save.deck.filter((id) => S.owned.includes(id)))].slice(0, DECK_SIZE);
  for (const id of S.owned) if (S.deck.length < DECK_SIZE && !S.deck.includes(id)) S.deck.push(id);
  S.attempt = save.attempt | 0;
  S.total = save.total | 0;
  S.pending = !!save.pending;
  S.done = !!save.done;
  S.fresh = Array.isArray(save.fresh) ? save.fresh.filter(known) : [];
}

function save() {
  if (testMode) return;
  writeSave({ seed: S.seed, round: S.round, owned: S.owned, deck: S.deck, attempt: S.attempt, total: S.total, pending: S.pending, done: S.done, fresh: S.fresh });
}

// ───── 바깥 페이지에 알리기
function post(type, value) {
  const message = { type: `${CHANNEL}:${type}`, value };
  try {
    if (window.parent && window.parent !== window) window.parent.postMessage(message, '*');
  } catch {
    // 바깥 창에 닿지 못해도 게임은 이어진다.
  }
  stage.dispatchEvent(new CustomEvent(message.type, { detail: { value } }));
}

const live = $('#live');
let sayTimer = 0;
function say(text, show = true) {
  live.textContent = '';
  window.setTimeout(() => { live.textContent = text; }, 30);
  if (!show) return;
  const hint = $('#hint');
  hint.textContent = text;
  hint.classList.add('is-warn');
  window.clearTimeout(sayTimer);
  sayTimer = window.setTimeout(() => { hint.classList.remove('is-warn'); updateHint(); }, 2600);
}

// ───── 화면 전환
const screens = ['title', 'map', 'deck', 'fight', 'reward', 'done'];
const SCREEN_OF = { title: 'title', map: 'map', deck: 'deck', draw: 'fight', deploy: 'fight', battle: 'fight', result: 'fight', reward: 'reward', done: 'done' };

function setPhase(phase) {
  S.phase = phase;
  stage.dataset.phase = phase;
  const show = SCREEN_OF[phase];
  for (const name of screens) $(`#screen-${name}`).hidden = name !== show;
  const setup = roundSetup(S.round);
  $('#top-round').textContent = S.done ? '완료' : `라운드 ${S.round}/${TOTAL_ROUNDS}`;
  $('#top-name').textContent = S.done ? '' : setup.name;
  $('#btn-map').hidden = !(phase === 'deck' || phase === 'deploy' || phase === 'result');
  layout();
}

// ───── 크기 맞추기
let board = null;
let boardVertical = null;

function layout() {
  const W = stage.clientWidth;
  const H = stage.clientHeight;
  if (!W || !H) return;
  const wide = W / H >= 1.15;
  const u = wide ? clamp(Math.min(W / 112, H / 63), 2.6, 15) : clamp(Math.min(W / 37.5, H / 81), 2.6, 15);
  stage.style.setProperty('--u', `${u}px`);
  stage.dataset.layout = wide ? 'wide' : 'tall';
  const tiny = W < 300 || H < 250 || (W < 430 && H < 430);
  stage.toggleAttribute('data-tiny', tiny);
  $('#title-small').hidden = !tiny;
  if (SCREEN_OF[S.phase] === 'fight' && board) {
    const el = $('#board');
    const vertical = !wide;
    if (vertical !== boardVertical) buildCells(vertical);
    board.resize(el.clientWidth, el.clientHeight, vertical);
  }
}

// ───── 대기 화면
function spriteRow(el, left, right) {
  fill(el, 
    ...left.map((id, i) => h('img', { class: 'bob', src: spriteURL(id), alt: '', style: { animationDelay: `${i * -0.37}s` } })),
    h('span', { class: 'title__vs', text: '' }),
    ...right.map((id, i) => h('img', { class: 'bob', src: spriteURL(id, true), alt: '', style: { animationDelay: `${i * -0.41 - 0.2}s` } })),
  );
}

function enterTitle() {
  spriteRow($('#title-row'), ['eraser', 'pencil', 'crane', 'scissors'], ['ink', 'stapler', 'plane']);
  const resume = S.round > 1 || S.attempt > 0 || S.done;
  $('#btn-start').textContent = S.done ? '결과 보기' : resume ? `이어 하기 · 라운드 ${S.round}` : '시작';
  setPhase('title');
}

function start() {
  if (S.done) enterDone();
  else if (S.pending) enterReward();
  else enterMap();
}

// ───── 지도
function enterMap() {
  S.view = S.round;
  setPhase('map');
  renderMap();
}

function renderMap() {
  buildMap($('#map-canvas'), { round: S.round, selected: S.view, done: S.done, onpick: (n) => { S.view = n; S.inspect = null; renderMap(); $(`.node.is-selected`)?.focus(); } });
  const n = S.view;
  const setup = roundSetup(n);
  const panel = $('#map-panel');
  const detail = h('div', { class: 'panel__detail' });
  const showEnemy = (e) => {
    fill(detail, detailEl(e.u, { enemy: true, level: setup.level, boss: e.boss }));
  };
  const current = n === S.round && !S.done;
  fill(panel, 
    h('p', { class: 'panel__eyebrow', text: `라운드 ${n}/${TOTAL_ROUNDS}` }),
    h('h2', { class: 'panel__title', text: setup.name }),
    h('p', { class: 'panel__text', text: setup.hint }),
    h('p', { class: 'panel__meta' }, h('span', { text: `뽑기 ${setup.draw}장` }), h('span', { text: `배치 ${setup.deploy}개까지` }), h('span', { text: `적 ${setup.enemy.length}` })),
    h('div', { class: 'panel__row' },
      formationEl(setup, showEnemy),
      h('p', { class: 'panel__small' }, enemySummary(setup), h('br'), '적을 누르면 능력을 볼 수 있습니다.'),
    ),
    detail,
    current && S.round === 1 && S.attempt === 0
      ? h('ol', { class: 'panel__steps' },
        h('li', { text: `출전하면 덱 ${DECK_SIZE}장을 섞어 ${setup.draw}장을 뽑습니다.` }),
        h('li', { text: `뽑은 카드 가운데 ${setup.deploy}장을 전장 왼쪽 세 열에 놓습니다.` }),
        h('li', { text: '전투는 저절로 진행됩니다. 이기면 새 카드를 얻고, 지면 다시 섞어 뽑습니다.' }),
      )
      : null,
    current
      ? h('div', { class: 'actions' },
        h('button', { type: 'button', class: 'btn', id: 'btn-deck', onclick: enterDeck },
          S.owned.length > DECK_SIZE ? `덱 편성 · 보유 ${S.owned.length}장` : '덱 보기',
          S.fresh.length ? h('span', { class: 'badge', text: `새 카드 ${S.fresh.length}` }) : null),
        h('button', { type: 'button', class: 'btn btn--primary', id: 'btn-go', onclick: startAttempt }, S.attempt > 0 ? `다시 출전 · ${S.attempt + 1}번째` : '출전'),
      )
      : h('p', { class: 'panel__small', text: S.done || n < S.round ? '되찾은 구역입니다.' : '아직 갈 수 없는 구역입니다. 적 구성은 미리 볼 수 있습니다.' }),
  );
}

// ───── 덱 편성
function enterDeck() {
  S.draft = new Set(S.deck);
  S.filter = 'all';
  S.inspect = null;
  setPhase('deck');
  const filter = $('#deck-filter');
  fill(filter, 
    ...[['all', '전체'], ...ROLE_ORDER.map((r) => [r, ROLES[r].name])].map(([key, name]) => h('button', {
      type: 'button', class: 'chip', dataset: { key }, 'aria-pressed': key === 'all' ? 'true' : 'false',
      onclick: () => { S.filter = key; renderDeck(); },
    }, name)),
  );
  renderDeck();
}

function renderDeck() {
  const setup = roundSetup(S.round);
  const locked = S.owned.length <= DECK_SIZE;
  const grid = $('#deck-grid');
  const focusId = document.activeElement?.dataset?.id;
  for (const chip of $('#deck-filter').children) chip.setAttribute('aria-pressed', chip.dataset.key === S.filter ? 'true' : 'false');
  const ids = [...S.owned].sort(byRole).filter((id) => S.filter === 'all' || UNITS[id].role === S.filter);
  fill(grid, ...ids.map((id) => {
    const el = cardEl(id, { size: 'm', onclick: () => toggleDraft(id) });
    const inDeck = S.draft.has(id);
    el.classList.toggle('is-in', inDeck);
    el.classList.toggle('is-out', !inDeck);
    el.setAttribute('aria-pressed', inDeck ? 'true' : 'false');
    if (S.fresh.includes(id)) el.append(h('span', { class: 'card__new', text: '새 카드' }));
    return el;
  }));
  if (focusId) grid.querySelector(`[data-id="${focusId}"]`)?.focus();
  $('#deck-count').textContent = `${S.draft.size}/${DECK_SIZE}`;
  $('#deck-count').classList.toggle('is-bad', S.draft.size !== DECK_SIZE);
  const panel = $('#deck-panel');
  const detail = h('div', { class: 'panel__detail' });
  if (S.inspect?.enemy) detail.append(detailEl(S.inspect.enemy.u, { enemy: true, level: setup.level, boss: S.inspect.enemy.boss }));
  else if (S.inspect?.id) detail.append(detailEl(S.inspect.id));
  fill(panel, 
    h('p', { class: 'panel__eyebrow', text: `라운드 ${S.round} · ${setup.name}` }),
    h('div', { class: 'panel__row' },
      formationEl(setup, (e) => { S.inspect = { enemy: e }; renderDeck(); }),
      h('p', { class: 'panel__small' }, setup.hint, h('br'), `뽑기 ${setup.draw}장 · 배치 ${setup.deploy}개`),
    ),
    detail,
    h('p', { class: 'panel__small', id: 'deck-msg', text: locked
      ? `가진 카드가 ${DECK_SIZE}장이라 모두 덱에 들어갑니다. 라운드를 이겨 카드가 늘면 넣고 뺄 수 있습니다.`
      : `카드를 눌러 넣거나 뺍니다. 정확히 ${DECK_SIZE}장이어야 합니다.` }),
    h('div', { class: 'actions' },
      !locked && h('button', { type: 'button', class: 'btn', onclick: () => { S.draft = new Set(chooseDeck(S.owned, setup.enemy, DECK_SIZE)); renderDeck(); } }, '추천 덱'),
      h('button', { type: 'button', class: 'btn btn--primary', id: 'btn-deck-ok', disabled: S.draft.size !== DECK_SIZE, onclick: confirmDeck }, '확인'),
    ),
  );
}

function toggleDraft(id) {
  S.inspect = { id };
  if (S.owned.length > DECK_SIZE) {
    if (S.draft.has(id)) S.draft.delete(id);
    else if (S.draft.size >= DECK_SIZE) {
      renderDeck();
      $('#deck-msg').textContent = `${DECK_SIZE}장이 찼습니다. 다른 카드를 먼저 빼 주세요.`;
      $('#deck-msg').classList.add('is-warn');
      say(`${DECK_SIZE}장이 찼습니다.`, false);
      return;
    } else S.draft.add(id);
  }
  renderDeck();
}

function confirmDeck() {
  if (S.draft.size !== DECK_SIZE) return;
  S.deck = [...S.draft].sort(byRole);
  S.fresh = [];
  save();
  enterMap();
}

// ───── 뽑기와 배치
const cells = $('#cells');

function buildCells(vertical) {
  boardVertical = vertical;
  const list = [];
  if (vertical) {
    for (let x = COLS - 1; x >= 0; x -= 1) for (let y = 0; y < ROWS; y += 1) list.push([x, y]);
  } else {
    for (let y = 0; y < ROWS; y += 1) for (let x = 0; x < COLS; x += 1) list.push([x, y]);
  }
  cells.style.gridTemplateColumns = `repeat(${vertical ? ROWS : COLS}, 1fr)`;
  cells.dataset.cols = vertical ? ROWS : COLS;
  cells.setAttribute('aria-label', vertical ? '전장. 아래쪽 세 줄이 아군 배치 구역' : '전장. 왼쪽 세 열이 아군 배치 구역');
  fill(cells, ...list.map(([x, y]) => h('button', {
    type: 'button', class: 'cell', dataset: { x, y }, onclick: () => handleCell(x, y),
  })));
  updateCells();
}

const occupantAt = (x, y) => [...S.placed].find(([, p]) => p.x === x && p.y === y)?.[0] ?? null;

function updateCells() {
  if (SCREEN_OF[S.phase] !== 'fight') return;
  const setup = roundSetup(S.round);
  const deploy = S.phase === 'deploy';
  for (const el of cells.children) {
    const x = Number(el.dataset.x);
    const y = Number(el.dataset.y);
    const enemy = setup.enemy.find((e) => e.x === x && e.y === y);
    const mine = occupantAt(x, y);
    const zone = PLAYER_COLS.includes(x);
    let label = `${x + 1}열 ${y + 1}줄`;
    if (enemy) label += `, 적 ${unitLabel(enemy.u, { level: setup.level, boss: enemy.boss })}`;
    else if (mine) label += `, 아군 ${UNITS[mine].name}`;
    else if (zone) label += ', 빈칸, 아군 배치 구역';
    else label += ', 빈칸';
    el.setAttribute('aria-label', label);
    el.disabled = !deploy;
    el.tabIndex = deploy && (enemy || zone) ? 0 : -1;
  }
}

function boardUnits() {
  const setup = roundSetup(S.round);
  const list = setup.enemy.map((e, i) => ({ id: `e${i}`, u: e.u, side: 1, x: e.x, y: e.y, boss: e.boss, max: 1 }));
  for (const [id, p] of S.placed) list.push({ id, u: id, side: 0, x: p.x, y: p.y, max: 1 });
  return list;
}

function refreshBoard() {
  board.setUnits(boardUnits());
  const free = [];
  let selected = null;
  if (S.phase === 'deploy' && S.selected) {
    // 배치 수가 찼으면 새 유닛은 이미 놓인 유닛의 자리에만 들어갈 수 있다.
    const full = !S.placed.has(S.selected) && S.placed.size >= roundSetup(S.round).deploy;
    for (const x of PLAYER_COLS) {
      for (let y = 0; y < ROWS; y += 1) {
        const who = occupantAt(x, y);
        if (who !== S.selected && (!full || who)) free.push([x, y]);
      }
    }
    const p = S.placed.get(S.selected);
    if (p) selected = [p.x, p.y];
  } else if (S.phase === 'deploy' && S.inspect?.enemy) selected = [S.inspect.enemy.x, S.inspect.enemy.y];
  board.setHighlight({ cells: free, selected });
}

function renderHand() {
  const hand = $('#hand');
  const focusId = document.activeElement?.closest?.('.hand') ? document.activeElement.dataset.id : null;
  fill(hand, ...S.hand.map((id, i) => {
    const el = cardEl(id, { size: 's', onclick: () => handleCard(id) });
    el.style.setProperty('--i', i);
    el.classList.toggle('is-placed', S.placed.has(id));
    el.classList.toggle('is-selected', S.selected === id);
    el.setAttribute('aria-pressed', S.selected === id ? 'true' : 'false');
    el.disabled = S.phase !== 'deploy';
    if (S.placed.has(id)) {
      el.append(h('span', { class: 'card__flag', text: '배치됨' }));
      el.setAttribute('aria-label', `${el.getAttribute('aria-label')} 배치됨`);
    }
    return el;
  }));
  if (focusId) hand.querySelector(`[data-id="${focusId}"]`)?.focus();
}

function updateHint() {
  if (SCREEN_OF[S.phase] !== 'fight') return;
  const setup = roundSetup(S.round);
  const hint = $('#hint');
  if (hint.classList.contains('is-warn')) return;
  if (S.phase === 'draw') hint.textContent = `덱 ${DECK_SIZE}장을 섞어 ${setup.draw}장을 뽑는 중입니다. 누르면 건너뜁니다.`;
  else if (S.phase === 'deploy') {
    const full = S.selected && !S.placed.has(S.selected) && S.placed.size >= setup.deploy;
    hint.textContent = full
      ? `배치 수가 찼습니다. ${eul(UNITS[S.selected].name)} 놓으려면 바꿀 유닛의 칸을 누르세요. (${S.placed.size}/${setup.deploy})`
      : S.selected
      ? `${eul(UNITS[S.selected].name)} 놓을 칸을 고르세요. 표시된 칸에 놓을 수 있습니다. (${S.placed.size}/${setup.deploy})`
      : `카드를 누른 뒤 ${board?.vertical ? '아래쪽 세 줄' : '왼쪽 세 열'}의 칸을 눌러 배치합니다. (${S.placed.size}/${setup.deploy})`;
  } else if (S.phase === 'battle') hint.textContent = '전투는 저절로 진행됩니다. 30초가 지나면 모두가 지쳐 체력이 줄어듭니다.';
  else if (S.phase === 'result') hint.textContent = S.result?.win ? '이겼습니다. 보상 카드를 고르러 갑니다.' : '졌습니다. 다시 출전하면 덱을 새로 섞어 뽑습니다.';
}

function renderInfo() {
  const setup = roundSetup(S.round);
  const info = $('#fight-info');
  if (S.phase === 'battle' || S.phase === 'result') {
    fill(info, 
      h('p', { class: 'panel__eyebrow', text: `라운드 ${S.round} · ${setup.name}` }),
      h('p', { class: 'panel__title', id: 'battle-status', text: '전투 중' }),
      h('ul', { class: 'legend', 'aria-label': '상태 표시 색' },
        ...[['#ffd84a', '기절'], ['#6fd3ff', '느려짐'], ['#b06cf0', '얼룩'], ['#d7ff4a', '표시'], ['#b9b9b9', '약화'], ['#ff9d3c', '빨라짐'], ['#e6d3a8', '막기 남은 횟수'], ['#fff3a6', '보호막(체력 막대)']]
          .map(([color, name]) => h('li', {}, h('i', { style: { background: color } }), name)),
      ),
    );
    return;
  }
  if (S.inspect?.enemy) {
    fill(info, detailEl(S.inspect.enemy.u, { enemy: true, level: setup.level, boss: S.inspect.enemy.boss }));
    return;
  }
  const id = S.selected ?? S.inspect?.id;
  if (id) {
    const placed = S.placed.has(id);
    fill(info, 
      detailEl(id),
      placed && S.phase === 'deploy' ? h('button', { type: 'button', class: 'btn btn--small', onclick: () => { S.placed.delete(id); S.selected = null; S.inspect = { id }; refreshFight(); } }, '전장에서 빼기') : null,
    );
    return;
  }
  fill(info, 
    h('p', { class: 'panel__eyebrow', text: `라운드 ${S.round} · ${S.attempt}번째 도전` }),
    h('h2', { class: 'panel__title', text: setup.name }),
    h('p', { class: 'panel__text', text: setup.hint }),
    h('p', { class: 'panel__small', text: '카드나 적을 누르면 여기에 능력이 나옵니다. 근접 유닛은 앞에, 원거리와 지원 유닛은 뒤에 두는 것이 기본입니다.' }),
  );
}

function renderActions() {
  const setup = roundSetup(S.round);
  const box = $('#fight-actions');
  if (S.phase === 'deploy') {
    fill(box, 
      h('button', { type: 'button', class: 'btn', onclick: autoDeploy }, '자동 배치'),
      h('button', { type: 'button', class: 'btn', disabled: S.placed.size === 0, onclick: () => { S.placed.clear(); S.selected = null; refreshFight(); } }, '모두 빼기'),
      h('button', { type: 'button', class: 'btn btn--primary', id: 'btn-fight', disabled: S.placed.size === 0, onclick: fight }, `전투 시작 (${S.placed.size}/${setup.deploy})`),
    );
  } else if (S.phase === 'result') {
    if (S.result.win) fill(box, h('button', { type: 'button', class: 'btn btn--primary', id: 'btn-reward', onclick: enterReward }, S.round === TOTAL_ROUNDS ? '마무리' : '보상 받기'));
    else {
      fill(box, 
        h('button', { type: 'button', class: 'btn', onclick: enterDeck }, S.owned.length > DECK_SIZE ? '덱 편성' : '덱 보기'),
        h('button', { type: 'button', class: 'btn btn--primary', id: 'btn-retry', onclick: startAttempt }, '다시 출전'),
      );
    }
  } else fill(box, );
}

function refreshFight() {
  refreshBoard();
  renderHand();
  renderInfo();
  renderActions();
  updateCells();
  updateHint();
}

function handleCard(id) {
  if (S.phase !== 'deploy') return;
  S.selected = S.selected === id ? null : id;
  S.inspect = { id };
  refreshFight();
}

function handleCell(x, y) {
  if (S.phase !== 'deploy') return;
  const setup = roundSetup(S.round);
  const enemy = setup.enemy.find((e) => e.x === x && e.y === y);
  if (enemy) {
    S.inspect = { enemy };
    S.selected = null;
    refreshFight();
    return;
  }
  if (!PLAYER_COLS.includes(x)) {
    if (S.selected) say(`아군은 ${board.vertical ? '아래쪽 세 줄' : '왼쪽 세 열'}에만 놓을 수 있습니다.`);
    return;
  }
  const occupant = occupantAt(x, y);
  if (S.selected) {
    const id = S.selected;
    if (occupant === id) {
      S.selected = null;
    } else {
      const was = S.placed.get(id);
      if (!was && !occupant && S.placed.size >= setup.deploy) {
        say(`배치는 ${setup.deploy}개까지입니다. 놓인 유닛을 빼거나 그 자리를 눌러 바꾸세요.`);
        return;
      }
      if (occupant) {
        if (was) S.placed.set(occupant, was);
        else S.placed.delete(occupant);
      }
      S.placed.set(id, { x, y });
      S.selected = null;
      S.inspect = { id };
      say(`${UNITS[id].name} 배치`, false);
    }
  } else if (occupant) {
    S.selected = occupant;
    S.inspect = { id: occupant };
  } else {
    say('먼저 아래의 카드를 고르세요.');
    return;
  }
  refreshFight();
  cells.querySelector(`[data-x="${x}"][data-y="${y}"]`)?.focus();
}

function autoDeploy() {
  if (S.phase !== 'deploy') return;
  const setup = roundSetup(S.round);
  S.placed = new Map(autoPlay(S.hand, setup.deploy, setup.enemy).map((p) => [p.u, { x: p.x, y: p.y }]));
  S.selected = null;
  S.inspect = null;
  refreshFight();
}

let dealTimers = [];
let dealFinish = null;
function clearDeal() {
  for (const t of dealTimers) window.clearTimeout(t);
  dealTimers = [];
}

function startAttempt() {
  if (S.done) return;
  clearDeal();
  S.attempt += 1;
  S.total += 1;
  save();
  S.hand = drawHand(S.deck, S.seed, S.round, S.attempt).hand;
  S.placed = new Map();
  S.selected = null;
  S.inspect = null;
  S.result = null;
  $('#banner').hidden = true;
  $('#controls').hidden = true;
  setPhase('draw');
  refreshFight();
  deal();
}

// 섞고 뽑는 연출. 덱 더미가 섞인 뒤 카드가 한 장씩 손으로 온다.
function deal() {
  const shuffleEl = $('#shuffle');
  const hand = $('#hand');
  const finish = () => {
    dealFinish = null;
    clearDeal();
    shuffleEl.hidden = true;
    shuffleEl.classList.remove('is-out');
    hand.classList.remove('is-waiting', 'is-dealing');
    stage.removeEventListener('pointerdown', finish, true);
    stage.removeEventListener('keydown', finish, true);
    if (S.phase !== 'draw') return;
    setPhase('deploy');
    refreshFight();
    hand.querySelector('.card')?.focus({ preventScroll: true });
  };
  if (reduced()) {
    finish();
    return;
  }
  dealFinish = finish;
  fill(shuffleEl, ...[...Array(8)].map((_, i) => h('span', { class: 'shuffle__card', style: { '--i': i } })), h('span', { class: 'shuffle__label', text: `덱 ${DECK_SIZE}장` }));
  shuffleEl.hidden = false;
  hand.classList.add('is-waiting');
  // 카드가 덱 더미에서 날아오는 것처럼 보이게 출발 위치를 넣어 준다.
  const from = shuffleEl.getBoundingClientRect();
  for (const el of hand.children) {
    const r = el.getBoundingClientRect();
    el.style.setProperty('--dx', `${from.left + from.width / 2 - (r.left + r.width / 2)}px`);
    el.style.setProperty('--dy', `${from.top + from.height / 2 - (r.top + r.height / 2)}px`);
  }
  dealTimers.push(window.setTimeout(() => {
    hand.classList.remove('is-waiting');
    hand.classList.add('is-dealing');
    shuffleEl.classList.add('is-out');
  }, 1250));
  dealTimers.push(window.setTimeout(finish, 1250 + S.hand.length * 110 + 420));
  window.setTimeout(() => {
    stage.addEventListener('pointerdown', finish, true);
    stage.addEventListener('keydown', finish, true);
  }, 0);
}

// ───── 전투
let raf = 0;
let last = 0;
let inView = true;
const visible = () => inView && !document.hidden;

function loop(now) {
  raf = 0;
  if (S.phase !== 'battle' || !visible()) return;
  const dt = Math.min(0.25, (now - last) / 1000);
  last = now;
  board.step(dt);
  if (S.phase === 'battle') raf = window.requestAnimationFrame(loop);
}

function kick() {
  stage.classList.toggle('is-idle', !visible());
  if (S.phase === 'battle' && visible() && !raf) {
    last = performance.now();
    raf = window.requestAnimationFrame(loop);
  }
}

function renderControls() {
  const box = $('#controls');
  const speedBtn = (s) => h('button', {
    type: 'button', class: 'chip', 'aria-pressed': S.speed === s ? 'true' : 'false',
    onclick: () => { S.speed = s; board.setSpeed(s); renderControls(); },
  }, `${s}배`);
  const focusKey = document.activeElement?.dataset?.key;
  fill(box, 
    h('button', { type: 'button', class: 'btn btn--small', dataset: { key: 'pause' }, onclick: () => { board.setPlaying(!board.playing); renderControls(); } }, board.playing ? '멈춤' : '계속'),
    h('span', { class: 'controls__speed', role: 'group', 'aria-label': '전투 속도' }, speedBtn(1), speedBtn(2), speedBtn(4)),
    h('button', { type: 'button', class: 'btn btn--small', dataset: { key: 'skip' }, onclick: () => board.skip() }, '건너뛰기'),
  );
  if (focusKey) box.querySelector(`[data-key="${focusKey}"]`)?.focus();
}

function fight() {
  if (S.phase !== 'deploy' || S.placed.size === 0) return null;
  const setup = roundSetup(S.round);
  const player = [...S.placed].map(([u, p]) => ({ u, x: p.x, y: p.y }));
  S.result = simulate({ player, enemy: setup.enemy, level: setup.level, seed: battleSeed(S.seed, S.round, S.attempt) });
  S.selected = null;
  S.inspect = null;
  setPhase('battle');
  $('#controls').hidden = false;
  renderHand();
  board.setHighlight({});
  board.setSpeed(S.speed);
  board.load(S.result, {
    onTick: ({ seconds, counts, sudden }) => {
      const el = $('#battle-status');
      if (el) el.textContent = `${seconds.toFixed(1)}초 · 아군 ${counts[0]} · 적 ${counts[1]}${sudden ? ' · 지침' : ''}`;
    },
    onEnd: endBattle,
  });
  renderInfo();
  renderActions();
  renderControls();
  updateCells();
  updateHint();
  say('전투 시작', false);
  kick();
  return S.result;
}

function endBattle(result) {
  if (S.phase !== 'battle') return;
  const win = result.win;
  if (win) {
    S.pending = true;
    save();
  }
  setPhase('result');
  $('#controls').hidden = true;
  const mine = result.survivors.filter((u) => u.side === 0).length;
  const theirs = result.survivors.filter((u) => u.side === 1).length;
  const banner = $('#banner');
  banner.dataset.win = win ? '1' : '0';
  fill(banner, 
    h('p', { class: 'banner__title', text: win ? '승리' : '패배' }),
    h('p', { class: 'banner__sub', text: `${result.seconds.toFixed(1)}초 · 남은 아군 ${mine} · 남은 적 ${theirs}` }),
  );
  banner.hidden = false;
  renderHand();
  renderActions();
  updateHint();
  say(win ? '승리' : '패배', false);
  $(win ? '#btn-reward' : '#btn-retry')?.focus({ preventScroll: true });
}

// ───── 보상
function enterReward() {
  if (S.round === TOTAL_ROUNDS) {
    // 마지막 구역을 되찾으면 남은 카드를 모두 받고 끝난다.
    for (const id of UNIT_IDS) if (!S.owned.includes(id)) S.owned.push(id);
    S.pending = false;
    S.done = true;
    save();
    post('done', TOTAL_ROUNDS);
    enterDone();
    return;
  }
  S.offers = offerRewards(S.owned, S.seed, S.round);
  S.pick = null;
  setPhase('reward');
  const next = roundSetup(S.round + 1);
  $('#reward-title').textContent = `${eul(roundSetup(S.round).name)} 되찾았습니다`;
  $('#reward-lead').textContent = `새 카드 ${S.offers.length}장 가운데 한 장을 고르세요. 덱에는 덱 편성에서 넣습니다.`;
  $('#reward-next').textContent = `다음 구역: ${next.name}. ${next.hint}`;
  renderReward();
  $('#reward-cards .card')?.focus({ preventScroll: true });
}

function renderReward() {
  const box = $('#reward-cards');
  const focusId = document.activeElement?.dataset?.id;
  fill(box, ...S.offers.map((id) => {
    const el = cardEl(id, { size: 'l', onclick: () => { S.pick = id; renderReward(); } });
    el.classList.toggle('is-selected', S.pick === id);
    el.setAttribute('aria-pressed', S.pick === id ? 'true' : 'false');
    return el;
  }));
  if (focusId) box.querySelector(`[data-id="${focusId}"]`)?.focus();
  $('#btn-claim').disabled = !S.pick;
}

function claim(id = S.pick) {
  if (S.phase !== 'reward' || !S.offers.includes(id)) return;
  S.owned.push(id);
  S.fresh.push(id);
  S.pending = false;
  S.round += 1;
  S.attempt = 0;
  save();
  post('change', S.round);
  enterMap();
  $('#btn-deck')?.focus({ preventScroll: true });
}

// ───── 완료
function enterDone() {
  spriteRow($('#done-row'), ['eraser', 'pencil', 'crane', 'scissors', 'lamp', 'plane', 'ball'], []);
  $('#done-sub').textContent = `25개 구역을 ${S.total}번의 도전으로 되찾았습니다. 카드 ${S.owned.length}/${UNIT_IDS.length}장.`;
  setPhase('done');
}

// ───── 도움말과 처음부터
const modal = $('#modal');
let modalReturn = null;

function openModal(title, body, actions) {
  modalReturn = document.activeElement;
  $('#modal-title').textContent = title;
  fill($('#modal-body'), ...body);
  fill($('#modal-actions'), ...actions);
  modal.hidden = false;
  $('#modal-actions button:last-child')?.focus({ preventScroll: true });
}

function closeModal() {
  modal.hidden = true;
  modalReturn?.focus?.({ preventScroll: true });
}

function openHelp() {
  openModal('하는 법', [
    h('ul', { class: 'help' },
      h('li', { text: `덱은 ${DECK_SIZE}장입니다. 라운드마다 덱을 섞어 정해진 수만큼 뽑고, 뽑은 카드의 유닛만 내보낼 수 있습니다.` }),
      h('li', { text: '카드를 누른 뒤 아군 구역의 칸을 누르면 배치됩니다. 놓인 유닛을 누르면 옮기거나 뺄 수 있습니다.' }),
      h('li', { text: '전투는 저절로 진행됩니다. 유닛은 가까운 적에게 다가가 사거리 안에 들어오면 공격합니다.' }),
      h('li', { text: '사거리 1인 유닛은 비행 유닛을 공격하지 못합니다. 방어력은 맞을 때마다 그만큼 피해를 줄입니다.' }),
      h('li', { text: '30초가 지나면 모두가 지쳐 체력이 줄고 회복이 멈춥니다. 양쪽이 함께 쓰러지면 진 것으로 봅니다.' }),
      h('li', { text: `이기면 새 카드 세 장 가운데 한 장을 얻습니다. 카드가 ${DECK_SIZE}장을 넘으면 덱 편성에서 넣고 뺄 카드를 고릅니다.` }),
      h('li', { text: '지면 같은 라운드에 다시 출전합니다. 덱을 새로 섞어 뽑으므로 패가 달라집니다. 횟수 제한은 없습니다.' }),
      h('li', { text: canSave && !testMode ? '진행은 이 브라우저에 저장됩니다.' : '지금은 진행이 저장되지 않습니다.' }),
    ),
  ], [h('button', { type: 'button', class: 'btn btn--primary', onclick: closeModal }, '닫기')]);
}

function resetGame() {
  clearDeal();
  if (!testMode) clearSave();
  freshGame(urlSeed ?? newSeed(), 1);
  save();
  post('change', 1);
  enterMap();
}

function askReset() {
  openModal('처음부터 다시 시작할까요?', [h('p', { text: '모은 카드와 라운드 진행이 지워집니다.' })], [
    h('button', { type: 'button', class: 'btn', onclick: () => { closeModal(); resetGame(); } }, '지우고 다시 시작'),
    h('button', { type: 'button', class: 'btn btn--primary', onclick: closeModal }, '취소'),
  ]);
}

// ───── 입력
$('#btn-start').addEventListener('click', start);
$('#title-open').href = window.location.href;
$('#btn-help').addEventListener('click', openHelp);
$('#btn-reset').addEventListener('click', askReset);
$('#btn-map').addEventListener('click', () => { clearDeal(); enterMap(); });
$('#btn-claim').addEventListener('click', () => claim());
$('#btn-again').addEventListener('click', resetGame);
modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });

// 방향키로 같은 묶음 안의 단추를 오간다. 방향키와 스페이스가 바깥 페이지를 스크롤하지 않게 한다.
const GROUPS = '.hand, .cells, .deck__grid, .reward__cards, .chips, .formation, .map__canvas, .controls__speed';
stage.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !modal.hidden) {
    closeModal();
    return;
  }
  const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  if (e.key === ' ' && e.target.tagName !== 'BUTTON') e.preventDefault();
  if (['PageUp', 'PageDown', 'Home', 'End'].includes(e.key)) e.preventDefault();
  const dir = arrows[e.key];
  if (!dir) return;
  e.preventDefault();
  const group = e.target.closest?.(GROUPS);
  if (!group) return;
  const items = [...group.querySelectorAll('button:not([disabled])')].filter((el) => el.tabIndex !== -1);
  const cur = e.target.getBoundingClientRect();
  const cx = cur.left + cur.width / 2;
  const cy = cur.top + cur.height / 2;
  let best = null;
  for (const el of items) {
    if (el === e.target) continue;
    const r = el.getBoundingClientRect();
    const dx = r.left + r.width / 2 - cx;
    const dy = r.top + r.height / 2 - cy;
    const along = dx * dir[0] + dy * dir[1];
    const across = Math.abs(dx * dir[1]) + Math.abs(dy * dir[0]);
    if (along < 4) continue;
    const score = along + across * 3;
    if (!best || score < best.score) best = { el, score };
  }
  best?.el.focus();
});

// 화면에 보이지 않으면 전투 재생과 움직이는 장식을 멈춘다.
document.addEventListener('visibilitychange', kick);
if ('IntersectionObserver' in window) {
  new IntersectionObserver((entries) => {
    inView = entries[entries.length - 1].isIntersecting;
    kick();
  }).observe(stage);
}
if ('ResizeObserver' in window) new ResizeObserver(layout).observe(stage);
else window.addEventListener('resize', layout);

// ───── 시작
board = createBoard($('#board-canvas'), { reducedMotion: reduced });
restore();
enterTitle();
post('ready', S.round);

// 확인과 시연에 쓰는 작은 API
window.pencilCaseExpedition = {
  get round() { return S.round; },
  get state() { return S.phase; },
  get seed() { return S.seed; },
  get deck() { return [...S.deck]; },
  get owned() { return [...S.owned]; },
  get hand() { return [...S.hand]; },
  get placed() { return [...S.placed].map(([u, p]) => ({ u, x: p.x, y: p.y })); },
  get attempt() { return S.attempt; },
  get attempts() { return S.total; },
  get result() { return S.result ? { win: S.result.win, seconds: S.result.seconds, survivors: S.result.survivors } : null; },
  get rewards() { return [...S.offers]; },
  units: UNITS,
  start,
  // 그 라운드로 옮긴다. 가진 카드는 규칙대로 보상을 골랐다고 보고 만든다.
  goto(round) {
    clearDeal();
    freshGame(S.seed, clamp(Math.floor(round), 1, TOTAL_ROUNDS));
    save();
    post('change', S.round);
    enterMap();
    return S.round;
  },
  openDeck: enterDeck,
  setDeck(ids) {
    const deck = [...new Set(ids)].filter((id) => S.owned.includes(id));
    if (deck.length !== DECK_SIZE) return false;
    S.deck = deck;
    save();
    if (S.phase === 'deck') enterDeck();
    return true;
  },
  draw() {
    startAttempt();
    return [...S.hand];
  },
  skipDraw() {
    dealFinish?.();
    return S.phase;
  },
  place(id, x, y) {
    if (S.phase === 'draw') this.skipDraw();
    if (S.phase !== 'deploy' || !S.hand.includes(id)) return false;
    S.selected = id;
    handleCell(x, y);
    return S.placed.has(id);
  },
  autoDeploy() {
    if (S.phase === 'draw') this.skipDraw();
    autoDeploy();
    return this.placed;
  },
  fight() {
    if (S.phase === 'draw') this.skipDraw();
    return fight() ? true : false;
  },
  // 전투를 바로 끝내고 결과를 돌려준다. 배치 단계에서 부르면 전투를 시작한 뒤 끝낸다.
  finishBattle() {
    if (S.phase === 'draw' || S.phase === 'deploy') this.fight();
    if (S.phase === 'battle') board.skip();
    return this.result;
  },
  speed(s) {
    S.speed = s;
    board.setSpeed(s);
    if (S.phase === 'battle') renderControls();
  },
  claim(index = 0) {
    if (S.phase === 'result' && S.result?.win) enterReward();
    if (S.phase === 'reward') claim(S.offers[index]);
    return S.round;
  },
  reset: resetGame,
};
