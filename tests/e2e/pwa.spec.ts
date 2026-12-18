import {test, expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';

test('offline launch offers downloadable notes, then returns to the online login', async ({page, context}) => {
  await page.goto('/?screen=login&lang=zh-HK');
  await expect(page.getByRole('heading', {name:'員工登入'})).toBeVisible();
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await context.setOffline(true);
  await page.reload({waitUntil:'domcontentloaded'});
  await expect(page.getByRole('heading', {name:'目前離線'})).toBeVisible();
  await page.getByLabel('現場筆記').fill('Pump service note 123');
  const download = page.waitForEvent('download');
  await page.getByRole('button', {name:'下載筆記'}).click();
  expect(await readFile((await (await download).path())!, 'utf8')).toBe('Pump service note 123');
  await context.setOffline(false);
  await page.getByRole('link', {name:'返回工作台'}).click();
  await expect(page.getByRole('heading', {name:'員工登入'})).toBeVisible();
});

test('worker can queue field edits offline and recover them on the server after reconnection', async ({page, context}) => {
  await page.goto('/?screen=login&lang=zh-HK');
  await page.getByLabel('公司已登記的手機號碼').fill('91234567');
  await page.getByLabel('密碼',{exact:true}).fill(process.env.E2E_PASSWORD!);
  await page.getByRole('button',{name:'登入',exact:true}).click();
  await page.getByRole('dialog',{name:'維修人員使用指引'}).getByText('跳過').click();
  await page.getByRole('button',{name:/新增現場記錄/}).first().click();
  await context.setOffline(true);
  const customer = 'Offline PWA customer ' + Date.now();
  await page.getByLabel(/客戶名稱/).first().fill(customer);
  await expect(page.getByText(/修改已保存在本機草稿/).first()).toBeVisible();
  await expect.poll(() => page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('ct-emergency-drafts')).map(k=>localStorage.getItem(k)).join(''))).toContain(customer);
  await expect.poll(() => page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve,reject) => {
      const request = indexedDB.open('ChittatOfflineDb');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try { return await new Promise<number>((resolve,reject) => {
      const query = db.transaction('offlineOutbox').objectStore('offlineOutbox').count();
      query.onsuccess = () => resolve(query.result);
      query.onerror = () => reject(query.error);
    }); } finally { db.close(); }
  })).toBeGreaterThan(0);
  await context.setOffline(false);
  const token = await page.evaluate(() => sessionStorage.getItem('ct-tab-session-v1'));
  await expect.poll(async () => {
    const response = await page.request.get('/api/workspace', {headers:{Authorization:'Bearer ' + token}});
    expect(response.ok()).toBeTruthy();
    const data = await response.json();
    return data.records.map((record:{customer:string}) => record.customer);
  }, {timeout:15000}).toContain(customer);
});

test('online assets replace a stale service worker cache entry', async ({page, context}) => {
  await page.goto('/?screen=login&lang=zh-HK');
  await expect(page.getByRole('heading', {name:'員工登入'})).toBeVisible();
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  const path = '/manifest.webmanifest';
  await page.evaluate(async (path) => {
    const name = (await caches.keys()).find(key => key.startsWith('chittat-pwa-shell-'));
    await (await caches.open(name!)).put(path, new Response('old preview'));
  }, path);
  const manifest = await page.evaluate(async path => (await fetch(path)).json(), path);
  expect(manifest.display).toBe('standalone');
  await context.setOffline(true);
  const cached = await page.evaluate(async path => (await fetch(path)).json(), path);
  expect(cached.name).toBe(manifest.name);
});

test('launcher icons center the brand mark within the Android maskable safe area', async ({page}) => {
  await page.goto('/?screen=login&lang=zh-HK');
  const manifest = await (await page.request.get('/manifest.webmanifest')).json();
  expect(manifest.icons.map((icon: {purpose:string; sizes:string}) => [icon.purpose, icon.sizes])).toEqual([
    ['any', '192x192'], ['any', '512x512'], ['maskable', '512x512'],
  ]);
  for (const icon of manifest.icons) {
    const result = await page.evaluate(async src => {
      const image = new Image();
      image.src = src;
      await image.decode();
      const canvas = document.createElement('canvas');
      const size = canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const context = canvas.getContext('2d')!;
      context.drawImage(image, 0, 0);
      const pixels = context.getImageData(0, 0, size, size).data;
      const midpoint = (size - 1) / 2;
      let left = size, top = size, right = -1, bottom = -1, radius = 0;
      for (let y=0; y<size; y++) {
        for (let x=0; x<size; x++) {
          const index = 4 * (y * size + x);
          const red = pixels[index], green = pixels[index+1], blue = pixels[index+2];
          if (red < 130 || red < green + 45 || red < blue + 45) continue;
          left = Math.min(left, x);
          right = Math.max(right, x);
          top = Math.min(top, y);
          bottom = Math.max(bottom, y);
          radius = Math.max(radius, Math.hypot(x-midpoint, y-midpoint));
        }
      }
      return {size, height:canvas.height, widthRatio:(right-left+1)/size,
        horizontalOffset:Math.abs((left+right)/2-midpoint), verticalOffset:Math.abs((top+bottom)/2-midpoint),
        radiusRatio:radius/size, cornerAlpha:pixels[3]};
    }, icon.src);
    const expectedSize = parseInt(icon.sizes);
    expect([result.size,result.height]).toEqual([expectedSize,expectedSize]);
    expect(result.widthRatio).toBeGreaterThan(0.45);
    expect(result.horizontalOffset).toBeLessThan(result.size * 0.02);
    expect(result.verticalOffset).toBeLessThan(result.size * 0.02);
    if (icon.purpose === 'maskable') {
      expect(result.radiusRatio).toBeLessThan(0.4);
      expect(result.cornerAlpha).toBe(255);
    }
  }
});
