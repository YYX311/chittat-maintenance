import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium, expect } from '@playwright/test';

test('one HTML file runs all three UI workspaces without a server', { timeout: 60000 }, async () => {
  const directory = await mkdtemp(join(tmpdir(), 'chittat-html-'));
  let browser;
  let page;
  const errors = [], remote = [];
  try {
    const file = join(directory, 'three-workspaces.html');
    execFileSync(process.execPath, ['scripts/export-three-workspaces.mjs', file], { stdio: 'inherit' });
    browser = await chromium.launch({ channel: 'msedge' });
    const context = await browser.newContext({ offline: true, viewport: { width: 1440, height: 900 } });
    page = await context.newPage();
    page.on('pageerror', e => errors.push(e.message));
    page.on('request', req => { if (/^https?:/.test(req.url())) remote.push(req.url()); });
    await page.goto(pathToFileURL(file).href);
    const switcher = page.getByRole('navigation', { name: '切換預覽工作台' });
    await expect(page.getByRole('heading', { name: '我的任務', exact: true })).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    await page.getByRole('navigation', { name: '主要導覽' }).getByRole('button', { name: /^草稿/ }).click();
    await expect(page.getByRole('heading', { name: '我的草稿' })).toBeVisible();
    await page.getByRole('button', { name: /示例大廈 · 設備保養/ }).click();
    await page.getByRole('button', { name: /確認提交/ }).last().click();
    await page.getByRole('button', { name: '確認服務單並提交', exact: true }).click();
    await expect(page.getByRole('heading', { name: '已提交至維修部' })).toBeVisible();
    await page.setViewportSize({ width: 1440, height: 900 });
    await switcher.getByRole('button', { name: '維修部', exact: true }).click();
    await expect(page.getByRole('heading', { name: '任務', exact: true })).toBeVisible();
    await expect(page.getByRole('row', { name: /示例大廈 · 設備保養/ })).toBeVisible();
    await page.getByRole('navigation', { name: '主要導覽' }).getByRole('button', { name: /INDEX/ }).click();
    await expect(page.getByRole('cell', { name: '示例中心 · 定期保養', exact: true })).toBeVisible();
    await switcher.getByRole('button', { name: '研究工作台', exact: true }).click();
    await expect(page.getByRole('heading', { name: '期間交接量' })).toBeVisible();
    const researchNav = page.getByRole('navigation', { name: '研究工作台', exact: true });
    await researchNav.getByRole('button', { name: '圖表分析', exact: true }).click();
    await page.getByRole('navigation', { name: '分析圖表' }).getByRole('button', { name: '填單感受' }).click();
    await expect(page.getByRole('heading', { name: '操作受阻與退回率' })).toBeVisible();
    await researchNav.getByRole('button', { name: '資料記錄', exact: true }).click();
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: /匯出分析資料 CSV/ }).click();
    assert.match((await download).suggestedFilename(), /^episodes-.*\.csv$/);
    await researchNav.getByRole('button', { name: '報告', exact: true }).click();
    await page.getByRole('button', { name: '生成報告', exact: true }).click();
    const reportDownload = page.waitForEvent('download');
    await page.getByRole('button', { name: '下載 HTML 報告', exact: true }).click();
    assert.match(await readFile(await (await reportDownload).path(), 'utf8'), /離線示例資料 · 僅供介面預覽/);
    await page.reload();
    await switcher.getByRole('button', { name: '維修部', exact: true }).click();
    await expect(page.getByRole('heading', { name: '任務', exact: true })).toBeVisible();
    await expect(page.getByRole('row', { name: /示例大廈 · 設備保養/ })).toHaveCount(0);
    assert.deepEqual(errors, []);
    assert.deepEqual(remote, []);
  } catch (error) {
    if (page) console.error({ errors, remote, url: page.url(), body: (await page.locator('body').innerText()).slice(0, 1500) });
    throw error;
  } finally {
    await browser?.close();
    // Only the known generated file and its temporary folder are removed.
    await rm(join(directory, 'three-workspaces.html'), { force: true });
    await rmdir(directory);
  }
});
