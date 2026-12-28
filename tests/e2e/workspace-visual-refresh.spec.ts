import {test, expect, type Page} from '@playwright/test';

async function signIn(page: Page, research: boolean, phone: string) {
  await page.goto(research ? '/research' : '/?screen=login&lang=zh-HK');
  await page.getByLabel(research ? '手機號碼' : '公司已登記的手機號碼').fill(phone);
  await page.getByLabel('密碼', {exact:true}).fill(process.env.E2E_PASSWORD!);
  await page.getByRole('button', {name:'登入',exact:true}).click();
  if(!research) await page.locator('dialog.ct-sheet').getByText('跳過').click();
}

test('worker and office landing pages share readable controls and keep their navigation', async ({page, browser}) => {
  await page.setViewportSize({width:390,height:844});
  await signIn(page,false,'91234567');
  await expect(page.getByRole('heading',{name:'我的任務'})).toBeVisible();
  const add = page.getByRole('button',{name:/新增現場記錄/});
  await expect(add).toHaveCSS('border-radius','10px');
  await expect(add).toHaveCSS('background-color','rgb(0, 100, 207)');
  expect((await add.boundingBox())!.height).toBeGreaterThanOrEqual(48);

  const office = await browser.newPage({baseURL:process.env.E2E_BASE_URL});
  try {
    await signIn(office,false,'92345678');
    await expect(office.getByRole('heading',{name:'任務',exact:true})).toBeVisible();
    await expect(office.getByRole('navigation',{name:'主要導覽'})).toHaveCSS('background-color','rgb(233, 237, 243)');
    const taskList = office.getByRole('region',{name:'維修部任務列表'});
    await expect(taskList).toBeVisible();
    await expect.poll(() => taskList.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
    const queue = office.getByRole('group',{name:'工作隊列'}).getByRole('button').first();
    await expect(queue).toHaveCSS('border-radius','13px');
    if (process.env.WORKSPACE_PREVIEW_DIR) await office.screenshot({path:process.env.WORKSPACE_PREVIEW_DIR+'/office.png'});
    await queue.click();
    await expect(queue).toHaveAttribute('aria-pressed','true');
    await office.getByRole('navigation',{name:'主要導覽'}).getByRole('button',{name:/INDEX/}).click();
    await expect(office.getByRole('heading',{name:'INDEX',exact:true})).toBeVisible();
    await expect(office.locator('.compact-index thead th')).toHaveCount(13);
  } finally {
    await office.close();
  }
});

test('research navigation stays usable on a narrow screen', async ({page}) => {
  await page.setViewportSize({width:320,height:844});
  await signIn(page,true,'93456789');
  const nav = page.getByRole('navigation',{name:'研究工作台分頁'});
  await expect(nav.getByRole('button')).toHaveCount(3);
  await expect(nav.getByRole('button',{name:'行為觀察',exact:true})).toHaveAttribute('aria-current','page');
  await expect(nav.getByRole('button',{name:'行為觀察',exact:true})).toHaveCSS('color','rgb(9, 92, 193)');
  for (const tab of await nav.getByRole('button').all()) {
    await expect(tab).toBeInViewport();
    const bounds = (await tab.boundingBox())!;
    expect(Math.min(bounds.width,bounds.height)).toBeGreaterThanOrEqual(44);
  }
  if (process.env.WORKSPACE_PREVIEW_DIR) {
    await page.setViewportSize({width:1280,height:900});
    await page.getByTestId('research-overview-panel').waitFor();
    await page.screenshot({path:process.env.WORKSPACE_PREVIEW_DIR+'/research.png'});
    await page.setViewportSize({width:320,height:844});
  }
  await page.getByRole("button",{name:"近 7 天"}).click();
  await page.getByTestId("research-tab-analysis").click();
  await expect(page.getByRole("button",{name:"近 7 天"})).toHaveAttribute("aria-pressed","true");
  await expect(page.getByTestId("handoff-evidence")).toContainText("首次退回率");
  await page.screenshot({path:"tmp/narrow-12.png",fullPage:true});
  await page.setViewportSize({width:1366,height:900});
  await page.getByTestId("research-tab-reports").click();
  await expect(page.getByTestId("handoff-evidence")).toContainText("首次退回預測");
  await expect(page.getByText(/取樣設定|檢查設定|專項採集未啟用|管理快照/)).toHaveCount(0);
  await expect(page.getByText("讀取資料中…")).toHaveCount(0);
  await expect(page.getByText(/研究中心暫停開放|未能載入研究樣本/)).toHaveCount(0);
  await expect(page.locator("main select")).toHaveCount(0);
  const last = await nav.getByRole('button').last().boundingBox();
  expect(last!.x+last!.width).toBeGreaterThan((await nav.boundingBox())!.x+(await nav.boundingBox())!.width-12);
  await page.screenshot({path:"tmp/training-12.png"});
  await page.setViewportSize({width:320,height:844});
  await page.goto("/research?tab=processMap&view=flow");
  await expect(page).toHaveURL(/tab=processMap/);
  await page.getByTestId("research-parent").click();
  await expect(page).toHaveURL(/view=daily/);
  await expect(nav.getByRole('button',{name:'行為觀察',exact:true})).toHaveAttribute('aria-current','page');
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});
