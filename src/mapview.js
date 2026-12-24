// 정복 지도. 책상을 위에서 본 그림 위에 25개 구역이 한 줄로 이어진다.
// 아직 되찾지 못한 구역은 잉크에 덮여 있고 되찾으면 잉크가 걷히고 깃발이 선다.
import { ROUNDS } from './rounds.js';
import { h } from './ui.js';

const VW = 680;
const VH = 560;

export function nodePos(n) {
  const i = n - 1;
  const row = Math.floor(i / 5);
  const c = i % 5;
  const col = row % 2 === 0 ? c : 4 - c;
  return { x: 76 + col * 132, y: 500 - row * 106 + (col % 2 ? -8 : 8) };
}

// 구역마다 작은 그림 하나. (0,0)이 그림의 가운데다.
const LANDMARKS = [
  // 1 필통
  '<rect x="-44" y="-16" width="88" height="32" rx="14" fill="#c96d5a"/><path d="M-36 0H36" stroke="#f3d9b0" stroke-width="3" stroke-dasharray="4 3"/>',
  // 2 메모지
  '<rect x="-22" y="-22" width="44" height="44" fill="#f1e08a" transform="rotate(-6)"/><rect x="-22" y="-22" width="44" height="44" fill="#f7eda8" transform="rotate(5)"/>',
  // 3 지우개 가루
  '<rect x="-26" y="-12" width="52" height="24" rx="5" fill="#f4f4f0"/><rect x="-8" y="-12" width="22" height="24" fill="#4f86c6"/><circle cx="-34" cy="16" r="3" fill="#e8e8e0"/><circle cx="30" cy="18" r="2.5" fill="#e8e8e0"/><circle cx="6" cy="20" r="2" fill="#e8e8e0"/>',
  // 4 연필꽂이
  '<circle r="24" fill="#5d7f99"/><circle r="17" fill="#3f5a70"/><circle cx="-6" cy="-4" r="4" fill="#f0c33c"/><circle cx="7" cy="2" r="4" fill="#e0524d"/><circle cx="-2" cy="8" r="4" fill="#4a9d5b"/>',
  // 5 스탠드
  '<circle r="34" fill="#ffe9a8" opacity="0.35"/><circle r="20" fill="#ffe9a8" opacity="0.5"/><circle r="9" fill="#d9a441"/>',
  // 6 공책
  '<rect x="-30" y="-22" width="60" height="44" rx="3" fill="#f4ecd8"/><path d="M-22 -10H22M-22 0H22M-22 10H22" stroke="#9fb7d6" stroke-width="2"/><path d="M-30 -22V22" stroke="#d9534f" stroke-width="4"/>',
  // 7 클립
  '<g fill="none" stroke="#c9d0da" stroke-width="3" stroke-linecap="round"><path d="M-22 8V-8a7 7 0 0 1 14 0V10a4 4 0 0 1-8 0V-6"/><path d="M6 12V-4a7 7 0 0 1 14 0V14a4 4 0 0 1-8 0V-2"/></g>',
  // 8 키보드
  '<rect x="-44" y="-18" width="88" height="36" rx="5" fill="#3d3a44"/><g fill="#8d8a99"><rect x="-38" y="-12" width="10" height="8" rx="2"/><rect x="-25" y="-12" width="10" height="8" rx="2"/><rect x="-12" y="-12" width="10" height="8" rx="2"/><rect x="1" y="-12" width="10" height="8" rx="2"/><rect x="14" y="-12" width="10" height="8" rx="2"/><rect x="27" y="-12" width="10" height="8" rx="2"/><rect x="-38" y="1" width="10" height="8" rx="2"/><rect x="-25" y="1" width="49" height="8" rx="2"/><rect x="27" y="1" width="10" height="8" rx="2"/></g>',
  // 9 마우스 패드
  '<rect x="-34" y="-24" width="68" height="48" rx="8" fill="#33414d"/><rect x="-9" y="-13" width="18" height="26" rx="9" fill="#e8e8ee"/><path d="M0 -13V-3" stroke="#8a8a96" stroke-width="2"/>',
  // 10 머그컵
  '<circle r="24" fill="#e7e2d6"/><circle r="17" fill="#6b4a33"/><path d="M22 -8a12 12 0 0 1 0 16" fill="none" stroke="#e7e2d6" stroke-width="6"/>',
  // 11 서류 더미
  '<rect x="-28" y="-20" width="52" height="38" fill="#e9e2cf" transform="rotate(-8)"/><rect x="-26" y="-18" width="52" height="38" fill="#f4eee0" transform="rotate(4)"/><path d="M-16 -8H16M-16 0H16M-16 8H6" stroke="#b5ab96" stroke-width="2" transform="rotate(4)"/>',
  // 12 달력
  '<rect x="-24" y="-22" width="48" height="44" rx="3" fill="#f4f4f0"/><rect x="-24" y="-22" width="48" height="13" rx="3" fill="#d9534f"/><g fill="#9aa3b2"><rect x="-17" y="-3" width="7" height="6"/><rect x="-4" y="-3" width="7" height="6"/><rect x="9" y="-3" width="7" height="6"/><rect x="-17" y="8" width="7" height="6"/><rect x="-4" y="8" width="7" height="6"/></g>',
  // 13 케이블
  '<path d="M-40 -6c14 -22 22 22 38 4s20 -22 40 2" fill="none" stroke="#2c2a33" stroke-width="6" stroke-linecap="round"/><rect x="34" y="-8" width="12" height="16" rx="2" fill="#5a5766"/>',
  // 14 서랍
  '<rect x="-34" y="-22" width="68" height="44" rx="4" fill="#5b4332"/><rect x="-28" y="-16" width="56" height="14" rx="2" fill="#7a5c43"/><rect x="-28" y="2" width="56" height="14" rx="2" fill="#7a5c43"/><circle cx="0" cy="-9" r="3" fill="#d9a441"/><circle cx="0" cy="9" r="3" fill="#d9a441"/>',
  // 15 책꽂이
  '<rect x="-36" y="-22" width="14" height="44" fill="#d9534f"/><rect x="-20" y="-18" width="12" height="40" fill="#4f86c6"/><rect x="-6" y="-24" width="16" height="46" fill="#4a9d5b"/><rect x="12" y="-16" width="11" height="38" fill="#c9a227"/><rect x="25" y="-20" width="12" height="42" fill="#8e63c9"/>',
  // 16 모니터 받침
  '<path d="M-40 14L-26 -12H26L40 14Z" fill="#b9bfc9"/><rect x="-10" y="-22" width="20" height="14" fill="#8d94a1"/>',
  // 17 스피커
  '<rect x="-20" y="-26" width="40" height="52" rx="5" fill="#2f2d36"/><circle cy="-10" r="7" fill="#6d6a78"/><circle cy="10" r="11" fill="#6d6a78"/><circle cy="10" r="4" fill="#2f2d36"/>',
  // 18 화분
  '<circle r="22" fill="#a9603d"/><circle r="15" fill="#5a3a26"/><ellipse cx="-12" cy="-12" rx="14" ry="7" fill="#4a9d5b" transform="rotate(-35 -12 -12)"/><ellipse cx="13" cy="-10" rx="14" ry="7" fill="#5fb56e" transform="rotate(30 13 -10)"/><ellipse cx="2" cy="12" rx="13" ry="6" fill="#4a9d5b" transform="rotate(80 2 12)"/>',
  // 19 먼지
  '<g fill="#b8ad9c"><circle cx="-24" cy="-6" r="7"/><circle cx="-10" cy="6" r="9"/><circle cx="8" cy="-8" r="8"/><circle cx="22" cy="6" r="6"/><circle cx="2" cy="14" r="5"/></g>',
  // 20 모니터 뒤
  '<rect x="-42" y="-20" width="84" height="40" rx="4" fill="#24222b"/><rect x="-30" y="-8" width="24" height="4" fill="#4b4857"/><rect x="-30" y="2" width="36" height="4" fill="#4b4857"/><circle cx="26" cy="0" r="5" fill="#4b4857"/>',
  // 21 잉크 웅덩이
  '<path d="M-34 0c0-16 16-22 30-18s34-8 38 10-12 24-30 22-38 6-38-14z" fill="#2c1f4a"/>',
  // 22 얼룩 강
  '<path d="M-46 -10c18-14 30 10 46 0s28-14 46 2v16c-18-14-30 10-46 0s-28 12-46-2z" fill="#2c1f4a"/>',
  // 23 구겨진 종이
  '<path d="M-26 6L-18-18 4-24 26-10 22 14 2 24-16 20Z" fill="#eeeae0"/><path d="M-18-18L0-2 26-10M0-2 2 24M-26 6 0-2" fill="none" stroke="#b8b2a4" stroke-width="2"/>',
  // 24 성문
  '<path d="M-30 24V-10h10v-10h10v10h20v-10h10v10h10V24h-18V8a12 12 0 0 0-24 0v16Z" fill="#3a2a5c"/>',
  // 25 잉크병
  '<rect x="-22" y="-10" width="44" height="36" rx="8" fill="#2c1f4a"/><rect x="-10" y="-24" width="20" height="16" rx="3" fill="#17101f"/><rect x="-14" y="2" width="28" height="12" fill="#eeeae0"/>',
];

export function buildMap(container, { round, selected, done, onpick }) {
  const pts = [...Array(ROUNDS.length)].map((_, i) => nodePos(i + 1));
  const line = (from, to) => pts.slice(from, to).map((p) => `${p.x},${p.y}`).join(' ');
  const cleared = done ? ROUNDS.length : round - 1;
  let svg = `<svg viewBox="0 0 ${VW} ${VH}" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">`;
  svg += `<rect width="${VW}" height="${VH}" rx="18" fill="#7a5c43"/>`;
  // 나뭇결
  svg += '<g stroke="#6c513b" stroke-width="2" fill="none" opacity="0.7">';
  for (let y = 30; y < VH; y += 44) svg += `<path d="M0 ${y}c120 ${y % 3 ? 10 : -8} 260 ${y % 2 ? -10 : 8} 420 0s180 6 260 -4"/>`;
  svg += '</g>';
  // 길: 지나온 길은 밝은 실선, 남은 길은 점선
  svg += `<polyline points="${line(0, ROUNDS.length)}" fill="none" stroke="#3a2a5c" stroke-width="5" stroke-dasharray="2 10" stroke-linecap="round" opacity="0.7"/>`;
  if (cleared > 0) svg += `<polyline points="${line(0, Math.min(ROUNDS.length, cleared + 1))}" fill="none" stroke="#f6e7b4" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`;
  pts.forEach((p, i) => {
    const n = i + 1;
    const won = n <= cleared;
    svg += `<g transform="translate(${p.x} ${p.y - 34})">${LANDMARKS[i]}`;
    // 되찾지 못한 구역을 덮은 잉크
    if (!won) svg += `<path d="M-44 4c-6-22 18-34 40-30s40-10 48 10-6 34-30 32-52 10-58-12z" fill="#2c1f4a" opacity="${n === round ? 0.55 : 0.88}"/>`;
    svg += '</g>';
    if (won) svg += `<g transform="translate(${p.x + 10} ${p.y - 6})"><path d="M0 0V-26" stroke="#3b2c22" stroke-width="3" stroke-linecap="round"/><path d="M1-26l18 6-18 7z" fill="#e0524d"/></g>`;
  });
  svg += '</svg>';
  container.innerHTML = svg;
  pts.forEach((p, i) => {
    const n = i + 1;
    const state = n <= cleared ? 'won' : n === round ? 'now' : 'ink';
    container.append(h('button', {
      type: 'button',
      class: `node node--${state}${n === selected ? ' is-selected' : ''}`,
      style: { left: `${(p.x / VW) * 100}%`, top: `${(p.y / VH) * 100}%` },
      'aria-label': `라운드 ${n} ${ROUNDS[i].name}, ${state === 'won' ? '되찾음' : state === 'now' ? '지금 갈 구역' : '잉크에 덮임'}`,
      'aria-pressed': n === selected ? 'true' : 'false',
      onclick: () => onpick(n),
    }, h('span', { class: 'node__n', text: n }), h('span', { class: 'node__name', text: ROUNDS[i].name })));
  });
}
