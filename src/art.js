// 유닛 그림을 한 번 그려 두고 다시 쓴다. 전장은 캔버스 조각으로, 카드는 data URL 이미지로 쓴다.
import { drawUnit } from './sprites.js';

const canvases = new Map();
const urls = new Map();

function paint(id, enemy, px) {
  const c = document.createElement('canvas');
  c.width = px;
  c.height = px;
  const ctx = c.getContext('2d');
  ctx.scale(px / 100, px / 100);
  drawUnit(ctx, id, { enemy });
  return c;
}

// 전장용. 크기는 16px 단위로 맞춰 캐시가 지나치게 늘지 않게 한다.
export function spriteCanvas(id, enemy, size) {
  const px = Math.max(32, Math.min(256, Math.ceil(size / 16) * 16));
  const key = `${id}|${enemy ? 1 : 0}|${px}`;
  let c = canvases.get(key);
  if (!c) {
    c = paint(id, enemy, px);
    canvases.set(key, c);
  }
  return c;
}

// 카드용. <img src> 나 CSS 배경으로 쓴다.
export function spriteURL(id, enemy = false) {
  const key = `${id}|${enemy ? 1 : 0}`;
  let url = urls.get(key);
  if (!url) {
    url = paint(id, enemy, 176).toDataURL('image/png');
    urls.set(key, url);
  }
  return url;
}
