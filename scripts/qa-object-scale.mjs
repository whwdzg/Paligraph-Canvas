import { chromium } from 'playwright-core';
import { existsSync } from 'node:fs';

const candidates = [
  process.env.CHROME_PATH,
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  '/usr/bin/google-chrome',
].filter(Boolean);
const executablePath = candidates.find((candidate) => existsSync(candidate));
if (!executablePath) throw new Error('No browser found.');

const browser = await chromium.launch({ executablePath, headless: true });

async function newPage() {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'zh-CN' });
  await context.addInitScript(() => {
    localStorage.setItem('paligraph-settings', JSON.stringify({ state: { theme: 'light', language: 'zh-CN' }, version: 1 }));
  });
  const page = await context.newPage();
  await page.goto('http://localhost:4173/', { waitUntil: 'networkidle' });
  await page.waitForSelector('.app-shell:not(.app-skeleton)');
  await page.locator('.sidebar .new-note-button').click();
  await page.waitForTimeout(400);
  await page.locator('.hint-dismiss').click();
  return { context, page };
}

async function latestNote(page) {
  return page.evaluate(() => new Promise((resolve, reject) => {
    const request = indexedDB.open('paligraph-canvas');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const all = request.result.transaction('notes', 'readonly').objectStore('notes').getAll();
      all.onerror = () => reject(all.error);
      all.onsuccess = () => resolve(all.result.sort((a, b) => b.updatedAt - a.updatedAt)[0]);
    };
  }));
}

async function dragCorner(page, x, y) {
  const box = await page.locator('.drawing-surface').boundingBox();
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  await page.mouse.move(cx + x / 2, cy + y / 2);
  await page.mouse.down();
  await page.mouse.move(cx + x / 2 + 60, cy + y / 2 + 60, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(1000);
}

const textRun = await newPage();
await textRun.page.getByRole('button', { name: '插入文字' }).click();
await textRun.page.waitForSelector('.text-modal');
await textRun.page.locator('.text-input').fill('缩放文字测试');
await textRun.page.getByRole('button', { name: '插入', exact: true }).click();
await textRun.page.waitForTimeout(700);
let note = await latestNote(textRun.page);
const textBefore = { width: note.images[0].width, font: note.images[0].text.fontSize };
await dragCorner(textRun.page, textBefore.width, note.images[0].height);
note = await latestNote(textRun.page);
const textAfter = { width: note.images[0].width, font: note.images[0].text.fontSize };
await textRun.context.close();

const shapeRun = await newPage();
await shapeRun.page.getByRole('button', { name: '插入图形' }).click();
await shapeRun.page.waitForTimeout(200);
await shapeRun.page.getByRole('button', { name: '矩形' }).click();
await shapeRun.page.waitForTimeout(1200);
note = await latestNote(shapeRun.page);
let stroke = note.strokes[note.strokes.length - 1];
let xs = stroke.points.map((point) => point.x);
let ys = stroke.points.map((point) => point.y);
const shapeBefore = {
  width: Math.max(...xs) - Math.min(...xs),
  height: Math.max(...ys) - Math.min(...ys),
  size: stroke.size,
};
await dragCorner(shapeRun.page, shapeBefore.width, shapeBefore.height);
note = await latestNote(shapeRun.page);
stroke = note.strokes[note.strokes.length - 1];
xs = stroke.points.map((point) => point.x);
ys = stroke.points.map((point) => point.y);
const shapeAfter = {
  width: Math.max(...xs) - Math.min(...xs),
  height: Math.max(...ys) - Math.min(...ys),
  size: stroke.size,
};
await shapeRun.context.close();

console.log(JSON.stringify({
  textBefore,
  textAfter,
  shapeBefore,
  shapeAfter,
  pass: textAfter.width > textBefore.width * 1.15
    && textAfter.font > textBefore.font * 1.15
    && shapeAfter.width > shapeBefore.width * 1.15
    && shapeAfter.height > shapeBefore.height * 1.15
    && shapeAfter.size > shapeBefore.size * 1.15,
  errors: [],
}, null, 2));
await browser.close();
