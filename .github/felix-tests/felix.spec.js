const { readFile } = require('node:fs/promises');
const { expect, test } = require('@playwright/test');
const { PNG } = require('pngjs');

async function openFelix(page, route) {
  // The query forces a fresh document even when only the Felix route changes.
  await page.goto(`/?test-page=${route}#${route}`);
}

test.beforeEach(async ({ page, baseURL }) => {
  const origin = new URL(baseURL).origin;
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === '/live.json') return route.fulfill({ status: 404 });
    return route.continue();
  });

  // Every test starts with a new browser context and dismisses the welcome dialog.
  await openFelix(page, 'home');
  await page.locator('#lovex').click();
});

test('profit includes freight, domestic postage, packing and the marketplace fee', async ({ page }) => {
  await openFelix(page, 'calc');
  const fields = {
    cost: '40',
    rate: '25',
    kg: '500',
    price: '3500',
    domestic: '160',
    pack: '20',
    fee: '5',
    target: '1000',
  };
  for (const [id, value] of Object.entries(fields)) {
    await page.locator(`#${id}`).fill(value);
  }
  await page.locator('#size').selectOption('200');

  const result = page.locator('#result');
  await expect(result.locator('.big')).toHaveText('2,045円');
  await expect(result).toContainText('推定海外送料 100円');
  await expect(result).toContainText('仕入れ原価 1,100円');
  await expect(result).toContainText('販売手数料 175円');
  await expect(result).toContainText('希望利益を確保する販売価格：2,400円');

  await page.locator('#mode').selectOption('set');
  await page.locator('#cost').fill('123');
  await page.locator('#count').fill('4');
  await expect(page.locator('#unitAmount')).toHaveText('30.75元');
  await page.locator('#allocation').selectOption('round');
  await expect(page.locator('#unitAmount')).toHaveText('35元');
  await page.locator('#fee').fill('100');
  await expect(result).toContainText('希望利益を確保する販売価格：計算不可');
});

test('foreign freight is converted and can be used after reload', async ({ page }) => {
  await openFelix(page, 'ship');
  await page.locator('#shipname').fill('テスト送料');
  await page.locator('#shipweight').fill('20');
  await page.locator('#shipcost').fill('800');
  await page.locator('#shiprate').fill('25');
  await expect(page.locator('#shipyen')).toHaveText('20,000円（40元/kg）');
  await page.getByRole('button', { name: '荷物を保存', exact: true }).click();
  await expect(page.getByText('テスト送料', { exact: true })).toBeVisible();

  await openFelix(page, 'calc');
  const shipment = page.locator('#shipment');
  const savedOption = shipment.locator('option').filter({ hasText: 'テスト送料' });
  await expect(savedOption).toHaveCount(1);
  await shipment.selectOption(await savedOption.getAttribute('value'));
  await page.locator('#size').selectOption('200');
  await expect(page.locator('#result')).toContainText('推定海外送料 200円');
});

test('Panda links the packet and its purchase to the same international box', async ({ page }) => {
  const domestic = '123456789012';
  const unrelated = '987654321012';
  const invoice = 'TEST123456CN';
  const purchase = { id: 'test-purchase', name: 'テスト商品', shop: 'テスト店', track: domestic, state: '購入済み' };
  const packet = {
    id: 'test-packet',
    track: domestic,
    intl: '',
    items: [{ lensId: purchase.id, name: purchase.name, qty: '1' }],
    shots: [],
  };
  await openFelix(page, 'setup');
  await page.locator('#rsText').fill(JSON.stringify({
    felix: 2,
    lens: [purchase],
    pkgs: [packet, { id: 'test-unrelated', track: unrelated, intl: '', items: [], shots: [] }],
  }));
  await page.getByRole('button', { name: '貼り付けた内容を読み込む' }).click();
  await page.getByRole('button', { name: '追加する', exact: true }).click();
  await expect(page.getByText('読み込みました ♡', { exact: true })).toBeVisible();

  await openFelix(page, 'pkg');
  const form = page.locator('#pandaBox');
  await form.locator('summary').click();
  await form.locator('[name="orders"]').fill(`Order: ${domestic}\nOrder: 111222333444`);
  await form.locator('[name="invoice"]').fill(invoice);
  await form.getByRole('button', { name: '照合する', exact: true }).click();
  const review = page.locator('#pandaReview');
  await expect(review).toContainText('まとめる荷物 1件 ／ 明細 2件');
  await expect(review).toContainText('Felixに未登録');
  await review.getByRole('button', { name: '一致した荷物に反映' }).click();
  await expect(review).toContainText(`1件を箱 ${invoice} に反映しました。`);

  await page.reload();
  await expect(page.locator('#cloud-international')).toHaveText('1件');
  await page.getByRole('button', { name: /国際輸送中.*1件/ }).click();
  await expect(page.locator('#plist')).toContainText(invoice);

  // Read the test database after reloading so both sides of the persisted link are checked.
  const saved = await page.evaluate(() => new Promise((resolve, reject) => {
    const request = indexedDB.open('FelixApp', 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction('kv');
      const store = tx.objectStore('kv');
      const packages = store.get('pkgs');
      const purchases = store.get('lens');
      tx.oncomplete = () => {
        db.close();
        resolve({ packages: packages.result, purchases: purchases.result });
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error);
      };
    };
  }));
  expect(saved.packages).toEqual(expect.arrayContaining([
    expect.objectContaining({ track: domestic, intl: invoice }),
    expect.objectContaining({ track: unrelated, intl: '' }),
  ]));
  expect(saved.purchases).toContainEqual(expect.objectContaining({ id: purchase.id, intl: invoice }));
});

async function exportPhoto(page) {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('#pSave').click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^felix-photo-\d+\.png$/);
  return PNG.sync.read(await readFile(await download.path()));
}

test('a placed emoji appears in the downloaded Photo Atelier image', async ({ page }) => {
  // A flat generated photo makes the stamp detectable without a brittle screenshot comparison.
  const sample = new PNG({ width: 64, height: 64 });
  for (let pixel = 0; pixel < sample.data.length; pixel += 4) {
    sample.data.set([92, 138, 180, 255], pixel);
  }
  await openFelix(page, 'photo');
  await page.locator('#pfiles').setInputFiles({
    name: 'test-photo.png', mimeType: 'image/png', buffer: PNG.sync.write(sample),
  });
  await expect(page.getByText(/写真 1\/1枠/)).toBeVisible();
  await page.getByRole('button', { name: 'デザイン', exact: true }).click();
  await page.locator('#p_size').selectOption('800');
  await page.locator('#p_fmt').selectOption('image/png');

  const plain = await exportPhoto(page);
  await page.getByRole('button', { name: 'スタンプ', exact: true }).click();
  await page.locator('#stampGroup').getByRole('button', { name: '絵文字', exact: true }).click();
  await page.getByRole('button', { name: '絵文字 1', exact: true }).click();
  const stamped = await exportPhoto(page);

  expect([plain.width, plain.height]).toEqual([800, 800]);
  expect([stamped.width, stamped.height]).toEqual([800, 800]);
  let centerChanges = 0;
  let outsideChanges = 0;
  for (let y = 0; y < stamped.height; y++) {
    for (let x = 0; x < stamped.width; x++) {
      const index = (y * stamped.width + x) * 4;
      const change = Math.abs(plain.data[index] - stamped.data[index])
        + Math.abs(plain.data[index + 1] - stamped.data[index + 1])
        + Math.abs(plain.data[index + 2] - stamped.data[index + 2]);
      if (change <= 30) continue;
      if (x >= 280 && x < 520 && y >= 280 && y < 520) centerChanges++;
      else outsideChanges++;
    }
  }
  expect(centerChanges).toBeGreaterThan(1_000);
  expect(outsideChanges).toBe(0);
});
