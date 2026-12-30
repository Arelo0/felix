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

  // Every test starts with a new browser context.
  await openFelix(page, 'home');
  await expect(page.locator('#hero')).toBeVisible();
});

test('Home is available only in the bottom menu', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const home = page.locator('#nav').getByRole('button', { name: 'ホーム', exact: true });
  const pages = {
    home: '#hero',
    lens: '#lq',
    calc: '.paper-head .paper-title',
    ship: '.paper-head .paper-title',
    fx: '.paper-head .paper-title',
    stats: '.paper-head .paper-title',
    photo: '#cv',
    tpl: '.letterTabs',
    stock: '#ttl',
    setup: '.fs-hero',
    pkg: '.panda-delivery',
  };
  for (const [route, visibleContent] of Object.entries(pages)) {
    await openFelix(page, route);
    await expect(page.locator(visibleContent)).toBeVisible();
    await expect(page.locator('[data-go="home"]')).toHaveCount(1);
    await expect(home).toBeVisible();
    await home.click();
    await expect(page.locator('#hero')).toBeVisible();
    await expect(home).toHaveClass('on');
  }
});

test('typing in the home search keeps the illustrated frame and submits the query', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const search = page.locator('#hq');
  await search.click();
  await expect(search).toBeFocused();
  await expect(search).toHaveCSS('outline-style', 'none');
  await search.fill('テスト商品');
  await search.press('Enter');
  await expect(page.locator('#lq')).toHaveValue('テスト商品');
});

test('the update button opens the new build on the current page', async ({ page }) => {
  const nextBuild = '9999999999';
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route(/[?&]chk=/, route => route.fulfill({
    contentType: 'text/html',
    body: `const BUILD='${nextBuild}';`,
  }), { times: 1 });
  await openFelix(page, 'lens');
  await page.locator('#updb').click();
  await expect(page).toHaveURL(new RegExp(`[?]v=${nextBuild}#lens$`));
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
  await page.locator('.fs-details summary').filter({hasText: 'Backup Journal'}).click();await page.getByText('圧縮・コピー・貼り付け',{exact:true}).click();
  const backup = JSON.stringify({
    felix: 2,
    lens: [purchase],
    pkgs: [packet, { id: 'test-unrelated', track: unrelated, intl: '', items: [], shots: [] }],
  });
  await page.evaluate(text => {
    Object.defineProperty(navigator.clipboard, 'readText', { value: async () => text });
  }, backup);
  await page.getByRole('button', { name: 'クリップボードから貼り付け' }).click();
  await expect(page.locator('#rsText')).toHaveValue(backup);
  await page.getByRole('button', { name: '貼り付けた内容を読み込む' }).click();
  await page.locator('[data-plan=merge]').click();
  await page.getByRole('button',{name:'統合する',exact:true}).click();
  await expect.poll(async()=> (await refundFixture(page)).packages?.length).toBe(2);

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

async function preparePhotoExport(page, count) {
  // A flat photo lets the test measure just the changes introduced by the decoration.
  const sample = new PNG({ width: 64, height: 64 });
  for (let pixel = 0; pixel < sample.data.length; pixel += 4) {
    sample.data.set([92, 138, 180, 255], pixel);
  }
  const file = { name: 'test-photo.png', mimeType: 'image/png', buffer: PNG.sync.write(sample) };
  await openFelix(page, 'photo');
  await page.locator('#pfiles').setInputFiles(Array(count).fill(file));
  await expect(page.locator('#pstat')).toContainText(`写真 ${count}/${count}枠`);
  await page.getByRole('button', { name: 'デザイン', exact: true }).click();
  await page.locator('#p_size').selectOption('800');
  await page.locator('#p_fmt').selectOption('image/png');
}

test('dropping an image on the preview adds it to Photo Atelier', async ({ page }) => {
  await openFelix(page, 'photo');
  const sample = new PNG({ width: 8, height: 8 });
  sample.data.fill(255);
  const buffer = [...PNG.sync.write(sample)];
  const canvas = page.locator('#cv');
  const accepted = await canvas.evaluate((el, bytes) => {
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(new File([new Uint8Array(bytes)], 'photo.png', { type: 'image/png' }));
    const dragover = new DragEvent('dragover', { dataTransfer, bubbles: true, cancelable: true });
    el.dispatchEvent(dragover);
    el.dispatchEvent(new DragEvent('drop', { dataTransfer, bubbles: true, cancelable: true }));
    return dragover.defaultPrevented;
  }, buffer);
  expect(accepted).toBe(true);
  await expect(page.locator('#pstat')).toContainText('写真 1/1枠');
  await expect(page.locator('#pSave')).toBeEnabled();
});

test('stamp sliders follow the selection and apply size and angle changes', async ({ page }) => {
  await preparePhotoExport(page, 1);
  await page.getByRole('button', { name: 'スタンプ', exact: true }).click();
  const size = page.locator('#stampSize');
  const angle = page.locator('#stampAngle');
  await expect(size).toBeHidden();
  await page.locator('#stampGroup').getByRole('button', { name: '絵文字', exact: true }).click();
  await page.getByRole('button', { name: '絵文字 1', exact: true }).click();
  await expect(size).toHaveValue('23');
  await expect(angle).toHaveValue('0');
  const sliderBounds = await size.boundingBox();
  const listBounds = await page.locator('#stampGrid').boundingBox();
  expect(sliderBounds.width).toBeCloseTo(listBounds.width, 0);
  await size.click({ position: { x: sliderBounds.width * 0.7, y: sliderBounds.height / 2 } });
  expect(Number(await size.inputValue())).toBeGreaterThan(60);
  await size.fill('42');
  await angle.fill('-30');
  await expect(page.locator('output[for="stampSize"]')).toHaveText('42%');
  await expect(page.locator('output[for="stampAngle"]')).toHaveText('-30°');

  const canvas = page.locator('#cv');
  await canvas.click({ position: { x: 10, y: 10 } });
  await expect(size).toBeHidden();
  await canvas.click();
  await expect(size).toHaveValue('42');
  await expect(angle).toHaveValue('-30');
});

test('stamp selection preserves the preview height on a short phone viewport', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 650 });
  await openFelix(page, 'photo');
  const canvas = page.locator('#cv');
  await expect(page.locator('#topbar')).toBeHidden();
  await expect(canvas).toHaveCSS('max-height', '330px');
  await page.getByRole('button', { name: 'スタンプ', exact: true }).click();
  await page.locator('#stampGrid button').last().click();
  await expect(canvas).toHaveCSS('max-height', '330px');
  await expect(page.locator('#stampSize')).toBeInViewport({ ratio: 1 });
  await expect(page.locator('#stampAngle')).toBeInViewport({ ratio: 1 });
  await expect(page.locator('#photoSettings')).toHaveJSProperty('scrollTop', 0);
  await page.getByRole('button', { name: '設定欄を戻す' }).click();
  await page.locator('.ptabs [data-id=ph]').click();
  await expect(canvas).toHaveCSS('max-height', '330px');
});

test('clear canvas blanks the current work in one tap and can be undone', async ({ page }) => {
  await preparePhotoExport(page, 1);
  await page.getByRole('button', { name: '文字', exact: true }).click();
  await page.locator('#xtext').fill('テスト');
  const canvas = page.locator('#cv');
  await page.getByRole('button', { name: 'キャンバスを全消去' }).click();
  await expect(page.locator('#pstat')).toContainText('写真 0/1枠');
  await expect(page.locator('#xtext')).toHaveValue('');
  expect(await canvas.evaluate(el => el.getContext('2d').getImageData(0, 0, el.width, el.height).data.every(v => v === 255))).toBe(true);
  await page.locator('#pUndo').click();
  await expect(page.locator('#pstat')).toContainText('写真 1/1枠');
  await canvas.click();
  await expect(page.locator('#xtext')).toHaveValue('テスト');
});

test('a placed emoji appears in the downloaded Photo Atelier image', async ({ page }) => {
  await preparePhotoExport(page, 1);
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

test('Photo Atelier numbers have matching top and left insets in every collage tile', async ({ page }) => {
  await preparePhotoExport(page, 4);
  await page.getByRole('button', { name: 'レイアウト', exact: true }).click();
  await page.getByRole('button', { name: 'レイアウト r:2,2', exact: true }).click();
  await page.getByRole('button', { name: '番号', exact: true }).click();
  const numbers = page.getByLabel('左上に番号をつける');
  await numbers.uncheck();
  const plain = await exportPhoto(page);
  await numbers.check();
  const numbered = await exportPhoto(page);

  // At 800 px, the default 2% outer margin and 1.5% gap place the tile origins at 16 and 406.
  for (const [x, y] of [[16, 16], [406, 16], [16, 406], [406, 406]]) {
    let top = Infinity;
    let left = Infinity;
    for (let dy = 0; dy < 90; dy++) {
      for (let dx = 0; dx < 90; dx++) {
        const i = ((y + dy) * numbered.width + x + dx) * 4;
        const difference = Math.abs(plain.data[i] - numbered.data[i])
          + Math.abs(plain.data[i + 1] - numbered.data[i + 1])
          + Math.abs(plain.data[i + 2] - numbered.data[i + 2]);
        if (difference <= 40) continue;
        top = Math.min(top, dy);
        left = Math.min(left, dx);
      }
    }
    expect(top).toBeGreaterThanOrEqual(14);
    expect(top).toBeLessThanOrEqual(22);
    expect(Math.abs(top - left)).toBeLessThanOrEqual(3);
  }
});

test('Photo Atelier renders Japanese IME text in the preview and downloaded image', async ({ page }) => {
  await preparePhotoExport(page, 1);
  const plain = await exportPhoto(page);
  await page.locator('[data-act="pTab"][data-id="tx"]').click();
  expect(await page.locator('#xgrid button').evaluateAll(buttons => buttons.map(b => Number(b.dataset.id))))
    .toEqual([38, 39, 40, 41, 42, 48, 47, 43, 45, 50, 49, 51, 44, 46, 56, 52, 57, 53, 58, 59, 54, 55, 60]);

  const text = page.locator('#xtext');
  const canvas = page.locator('#cv');
  const before = await canvas.evaluate(el => el.toDataURL());
  await text.focus();
  await text.evaluate(el => {
    el.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
    el.value = 'もちもち';
    el.dispatchEvent(new InputEvent('input', { bubbles: true, isComposing: true }));
  });
  expect(await canvas.evaluate(el => el.toDataURL())).not.toBe(before);
  expect(await text.evaluate(el => el === document.activeElement)).toBe(true);

  await text.evaluate(el => {
    el.value = '餅餅捏捏';
    el.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: el.value }));
  });
  await expect(text).toHaveValue('餅餅捏捏');
  const exported = await exportPhoto(page);
  for (const [left, right] of [[207, 303], [303, 399], [399, 495], [495, 591]]) {
    let brownPixels = 0;
    for (let y = 345; y < 455; y++) {
      for (let x = left; x < right; x++) {
        const i = (y * exported.width + x) * 4;
        if (exported.data[i + 1] < plain.data[i + 1] - 45 && exported.data[i + 2] < plain.data[i + 2] - 70) brownPixels++;
      }
    }
    expect(brownPixels).toBeGreaterThan(120);
  }
});

test('Photo Atelier offers the plain fonts and saves the chosen text color', async ({ page }) => {
  const fontSheets = ['original.css', 'latin.css', 'japanese.css', 'chinese.css', 'fangsong/zhuque-fangsong.css'];
  const fontRequest = Promise.all([
    ...fontSheets.map(sheet => page.waitForResponse(response => response.url().endsWith('/atelier-fonts/' + sheet) && response.ok())),
  ]);
  await preparePhotoExport(page, 1);
  await page.evaluate(() => {
    const load = document.fonts.load.bind(document.fonts);
    window.previewFontLoads = [];
    document.fonts.load = (font, text) => {
      window.previewFontLoads.push([font, text]);
      return load(font, text);
    };
  });
  for (const sheet of fontSheets) await expect(page.locator(`link[href$="/atelier-fonts/${sheet}"]`)).toHaveCount(0);
  await page.locator('[data-act="pTab"][data-id="tx"]').click();
  await fontRequest;
  await expect(page.locator('#xtext')).toHaveValue('');
  await expect.poll(() => page.evaluate(() => window.previewFontLoads)).toEqual(expect.arrayContaining([
    ['400 40px "Great Vibes","Zen Maru Gothic","Hiragino Sans","PingFang TC",sans-serif', 'Soft'],
    [expect.stringContaining('Zhuque Fangsong'), '捏捏上新'],
    [expect.stringContaining('Yomogi'), 'ふわもち'],
  ]));
  await expect(page.locator('#userFace, #uploadFace')).toHaveCount(0);

  const styles = page.locator('#xgrid');
  const text = page.locator('#xtext');
  await text.fill('餅餅捏捏');
  for (const name of ['Yomogi', 'Klee One', 'Yusei Magic', 'Poppins', 'Playfair Display', 'Fredoka', 'Allura', 'Zen Old Mincho', 'M PLUS Rounded 1c', 'DynaPuff', 'Baloo 2', 'Lilita One', 'Oleo Script', 'Noto Sans SC Black', 'Ma Shan Zheng', 'ZCOOL XiaoWei', 'Great Vibes', 'Lobster', '站酷快乐体', '幼圆', '仿宋', 'Kiwi Maru']) {
    const style = styles.getByRole('button', { name, exact: true });
    await expect(style).toHaveText('');
    await style.click();
    await expect(style).toHaveAttribute('aria-pressed', 'true');
  }

  const preview = styles.getByRole('button', { name: 'Kiwi Maru', exact: true }).locator('canvas');
  const tile = await preview.evaluate(el => el.toDataURL());
  const countBlack = await preview.evaluate(el => {
    const pixels = el.getContext('2d').getImageData(0, 0, el.width, el.height).data;
    let black = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i] === 0 && pixels[i + 1] === 0 && pixels[i + 2] === 0) black++;
    }
    return black;
  });
  expect(countBlack).toBeGreaterThan(30);

  const canvas = page.locator('#cv');
  const before = await canvas.evaluate(el => el.toDataURL());
  await page.getByLabel('文字色').fill('#16bc38');
  await expect.poll(() => canvas.evaluate(el => el.toDataURL())).not.toBe(before);

  expect(await preview.evaluate(el => el.toDataURL())).toBe(tile);
  const green = await exportPhoto(page);
  const greenPixels = png => {
    let count = 0;
    for (let i = 0; i < png.data.length; i += 4) {
      if (png.data[i] < 40 && png.data[i + 1] > 176 && png.data[i + 2] < 70) count++;
    }
    return count;
  };
  expect(greenPixels(green)).toBeGreaterThan(200);
  await expect.poll(() => page.evaluate(() => new Promise((resolve, reject) => {
    const request = indexedDB.open('FelixApp', 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const read = db.transaction('kv').objectStore('kv').get('ptext');
      read.onsuccess = () => { db.close(); resolve(read.result); };
      read.onerror = () => { db.close(); reject(read.error); };
    };
  }))).toEqual([
    expect.objectContaining({ st: 42, color: '#16bc38', text: '餅餅捏捏' }),
  ]);
  await page.getByRole('button', { name: '元の色に戻す' }).click();
  const reset = await exportPhoto(page);
  expect(greenPixels(reset)).toBe(0);
});

test('Photo Atelier uses actual local font faces and distinct Sold out previews with external requests blocked', async ({ page }) => {
  await preparePhotoExport(page, 1);
  await page.setViewportSize({width:390,height:844});
  const requests=[];
  page.on('request', r=>requests.push(r.url()));
  await page.locator('[data-act="pTab"][data-id="tx"]').click();
  await page.locator('#xtext').fill('Sold out');
  const families = ['Poppins','Playfair Display','Fredoka','Allura','DynaPuff','Baloo 2','Lilita One','Oleo Script','Great Vibes','Lobster'];
  await expect.poll(async()=>page.evaluate(async families=>{
    const loaded=await Promise.all(families.map(async f => {
      const face=Array.from(document.fonts).find(face=>face.family.replace(/["']/g,'')===f);
      if(!face)return false;
      const result=await document.fonts.load(face.weight+' 40px "'+f+'"','Sold out');
      return result.length>0&&result.some(a=>a.status==='loaded'&&a.family.replace(/["']/g,'')===f);
    }));
    return loaded.every(Boolean);
  },families),{timeout:30000}).toBe(true);
  await expect.poll(async()=>new Set(await page.locator('#xgrid canvas').evaluateAll((els, families)=>els.filter(e=>families.includes(e.parentElement.getAttribute('aria-label'))).map(e=>e.toDataURL()),families)).size,{timeout:30000}).toBe(families.length);
  // Japanese and Chinese remain available, rather than the OS's fallback alone.
  const checks=await page.evaluate(async()=>{
    const pairs=[['400 40px "Yomogi"','もち'],['600 40px "Klee One"','もち'],['400 40px "Yusei Magic"','もち'],['500 40px "Kiwi Maru"','もち'],['500 40px "Zen Old Mincho"','もち'],['500 40px "M PLUS Rounded 1c"','もち'],['900 40px "Noto Sans SC"','捏捏上新'],['400 40px "Ma Shan Zheng"','捏捏上新'],['400 40px "ZCOOL XiaoWei"','捏捏上新'],['400 40px "ZCOOL KuaiLe"','捏捏上新'],['400 40px "Chiron GoRound TC"','捏捏上新'],['400 40px "Zhuque Fangsong"','捏捏上新']];
    return Promise.all(pairs.map(async ([font,sample])=>(await document.fonts.load(font,sample)).some(f=>f.status==='loaded')));
  });
  expect(checks).toEqual(Array(checks.length).fill(true));
  expect(requests.filter(url=>/fonts\.googleapis\.com|fonts\.gstatic\.com|cdn\.jsdelivr\.net.*zhuque/i.test(url))).toEqual([]);
});
test('Photo Atelier exports independent outline, shadow and glow settings', async ({ page }) => {
  await preparePhotoExport(page, 1);
  await page.locator('[data-act="pTab"][data-id="tx"]').click();
  await page.locator('#xtext').fill('Soft');
  await page.getByRole('button', { name: 'Klee One', exact: true }).click();
  await page.locator('#textEffects summary').click();
  const drawer = page.locator('#photoDrawerToggle');
  await expect(drawer).toHaveAttribute('aria-expanded', 'true');

  const countColor = (png, matches) => {
    let count = 0;
    for (let i = 0; i < png.data.length; i += 4) {
      if (matches(png.data[i], png.data[i + 1], png.data[i + 2])) count++;
    }
    return count;
  };
  const effects = [
    ['縁取り', '#ff2000', (r, g, b) => r > 190 && g < 100 && b < 70],
    ['影', '#27ff32', (r, g, b) => r < 100 && g > 170 && b < 135],
    ['外光', '#ff00e8', (r, g, b) => r > 145 && g < 110 && b > 160],
  ];
  for (const [name, color, matches] of effects) {
    const tab = page.locator('#textEffects').getByRole('button', { name, exact: true });
    await tab.click();
    await expect(tab).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#textEffects [data-effect]:visible')).toHaveCount(1);
    const toggle = page.getByRole('switch', { name: name + 'を使う', exact: true });
    await toggle.check();
    await expect(tab).toHaveAttribute('data-enabled', 'true');
    await page.getByLabel(name + 'の色', { exact: true }).fill(color);
    // Real Klee One has thinner strokes than the fallback; a soft default
    // shadow may not contain fully saturated pixels. Explicitly set stronger
    // controls for the color-based export assertion.
    if(name==='影'||name==='外光'){
      await page.getByLabel(name+'の濃さ',{exact:true}).fill('100');
      await page.getByLabel(name+'のぼかし',{exact:true}).fill('0');
      if(name==='影')await page.getByLabel(name+'の距離',{exact:true}).fill('40');
      else await page.getByLabel(name+'の広がり',{exact:true}).fill('20');
    }
    if (await drawer.getAttribute('aria-expanded') === 'true') await drawer.click();
    expect(countColor(await exportPhoto(page), matches), name).toBeGreaterThan(25);
    await toggle.uncheck();
    expect(countColor(await exportPhoto(page), matches), name).toBe(0);
  }
});

test('My Settings keeps its frames and storage status visible across open and closed panels', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openFelix(page, 'setup');
  const panels = page.locator('.fs-details');
  await expect(panels).toHaveCount(5);
  const hero = await page.locator('.fs-hero').boundingBox();
  expect(hero.x).toBe(0);
  expect(hero.width).toBe(390);
  expect(hero.height).toBeCloseTo(390 * 397 / 900, 1);
  await expect(page.locator('#stInfo')).toContainText('資料館');
  const initial = panels.nth(3);
  const frame = initial.locator('summary');
  const bounds = await frame.boundingBox();
  await frame.click();
  await expect(initial.locator('#sk')).toBeVisible();
  expect(await frame.boundingBox()).toEqual(bounds);
  await initial.locator('#sk').fill('512');
  await initial.locator('[data-act=saveSet]').click();
  const ai = panels.nth(4);
  await ai.locator('summary').click();
  await ai.locator('#akp').selectOption('custom');
  await expect(ai.locator('#akb')).toBeVisible();
  const backup = panels.nth(1);
  await backup.locator(':scope > summary').click();
  await page.getByText('圧縮・コピー・貼り付け',{exact:true}).click();await expect(backup.locator('[data-act=bkSave]')).toBeVisible();
  await expect(backup.locator('#rsText')).toBeVisible();
  await backup.locator('#rsText').fill('draft');
  await backup.locator(':scope > summary').click();
  await expect(backup.locator('#rsText')).toBeHidden();
  await backup.locator(':scope > summary').click();
  await expect(backup.locator('#rsText')).toHaveValue('draft');
  await expect(page.locator('#stInfo')).toBeVisible();
  expect(await page.locator('.fs-footer').evaluate(el => Math.round(el.getBoundingClientRect().width))).toBe(390);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect.poll(async () => page.evaluate(() => Math.abs(
    document.querySelector('.fs-footer').getBoundingClientRect().bottom -
    document.querySelector('#nav').getBoundingClientRect().top
  ))).toBeLessThan(1);
  await page.reload();
  await page.locator('.fs-details > summary').nth(3).click();
  await expect(page.locator('#sk')).toHaveValue('512');
  await openFelix(page, 'pkg');
  await expect(page.locator('html')).not.toHaveClass(/fs-settings-page/);
  await expect(page.locator('.fs-study')).toHaveCount(0);
});

function refundFixture(page, values){
  return page.evaluate(values=>new Promise((resolve,reject)=>{
    const request=indexedDB.open('FelixApp',1);
    request.onerror=()=>reject(request.error);
    request.onsuccess=()=>{
      const db=request.result;
      const tx=db.transaction('kv',values?'readwrite':'readonly'),store=tx.objectStore('kv');
      const purchases=store.get('lens'),packages=store.get('pkgs'),studio=store.get('studio');
      if(values)for(const [key,value] of Object.entries(values))store.put(value,key);
      tx.oncomplete=()=>{db.close();resolve({purchases:purchases.result,packages:packages.result,studio:studio.result})};
      tx.onabort=()=>{db.close();reject(tx.error)};
    };
  }),values);
}

test('scan keeps refund requests and cancelled refunds separate from completed refunds and cancelled orders', async ({ page }) => {
  await openFelix(page, 'add');
  const cases = [
    [{}, '購入済み'],
    ...['退款关闭','退款取消','已撤销','撤销退款','退款中','退款','申请退款'].map(refund=>[{refund,state:'返金済み'},'購入済み']),
    ...['退款成功','已退款','退款完成'].map(refund=>[{refund,state:'購入済み'},'返金済み']),
    [{orderStatus:'订单已取消'},'返金待ち'],
    [{refund:'撤销退款',orderStatus:'订单已取消'},'返金待ち'],
    [{state:'キャンセル',original:'撤销退款'},'購入済み'],
  ];
  const scanned = cases.map(([raw], i)=>({shop:'試験店',name:'試験商品 '+i,qty:'2',...raw}));
  const paste = page.locator('#bjson');
  await paste.locator('xpath=..').locator('summary').click();
  await paste.fill(JSON.stringify(scanned));
  await page.locator('[data-act=bPrep]').click();
  await expect(page.locator('#drafts select')).toHaveCount(cases.length);
  expect(await page.locator('#drafts select').evaluateAll(nodes=>nodes.map(n=>n.value))).toEqual(cases.map(([,state])=>state));
  await page.locator('#bpkid').fill('TESTDOM123456');
  await page.locator('[data-act=bSave]').click();
  await expect(page.getByText(/件保存しました/).first()).toBeVisible();
  const saved=await refundFixture(page);
  expect(saved.purchases.filter(r=>r.state==='返金済み')).toHaveLength(3);
  expect(saved.packages[0].items).toHaveLength(9);
});

test('Panda excludes quantities once and allocates freight only to shippable and unregistered items', async ({ page }) => {
  await openFelix(page, 'pkg');
  const track='TESTDOM123456', invoice='TESTBOX123CN';
  const purchase=(id,state,qty,extra={})=>({id,name:id,shop:'試験店',state,qty,track,...extra});
  await refundFixture(page,{lens:[
      purchase('active','購入済み','4'),
      purchase('old-refund','返金済み','2'),
      purchase('new-refund','返金済み','３'),
      purchase('order-cancel','キャンセル','4',{track:'',intl:invoice}),
      purchase('unknown','返金済み','8',{track:''}),
      purchase('ambiguous','返金済み','7',{track:'AMBIG123'}),
    ],pkgs:[
      {id:'test-packet',track,items:[{lensId:'active',qty:'1'},{lensId:'old-refund',qty:'1'},{lensId:'old-refund',qty:'1'}],shots:[]},
      {id:'ambig-a',track:'AMBIG123',intl:invoice,items:[],shots:[]},
      {id:'ambig-b',track:'AMBIG123',items:[],shots:[]},
    ]});
  await page.reload();
  const form=page.locator('#pandaBox');
  await form.locator('summary').click();
  await form.locator('[name=orders]').fill('Order: TESTDOM123456');
  await form.locator('[name=invoice]').fill('TESTBOX123CN');
  await form.locator('[name=extra]').fill('2');
  await form.locator('[name=amount]').fill('60');
  await form.locator('[name=weight]').fill('1');
  await form.getByRole('button',{name:'照合する',exact:true}).click();
  const review=page.locator('#pandaReview');
  await expect(review).toContainText('合計6点 · 1点 10元');
  await review.getByRole('button',{name:'一致した荷物に反映'}).click();
  await expect(page.locator('#plist')).toContainText('中身 4点');
  await expect(page.locator('#plist')).toContainText('返金済み・返金待ち 9点は除外');
  expect((await refundFixture(page)).studio.boxExtras.TESTBOX123CN).toBe(2);
  await page.locator('.grp [data-act=boxStage][data-stage=arrived]').click();
  await expect(page.locator('.grp')).toContainText('開封済み 0点／4点');
});

test('Squishy File keeps its compact search and filters available while scrolling', async ({page})=>{
  await page.setViewportSize({width:390,height:844});
  await refundFixture(page,{lens:Array.from({length:150},(_,i)=>({
    id:'journal-'+i, shop:i===0?'すみれ工房':'桜工房', name:'試験商品 '+i,
    qty:'1',price:'30',state:'購入済み',
  }))});
  await openFelix(page,'lens');
  await expect(page.locator('#lcount')).toHaveText('150 / 150');
  const toolbar=page.locator('.lens-sticky');
  const fixedPaper=toolbar.locator('.paper-top');
  const initial=await fixedPaper.boundingBox();
  const title=toolbar.getByRole('heading',{name:'Squishy File'});
  await expect(title).toBeVisible();
  await expect(title).toHaveCSS('font-family',/Felix Caveat/);
  const titleBox=await title.boundingBox();
  await expect(page.locator('#nav button')).toHaveText(['Home','Items','Library','Edit','Notes','Setup']);
  await page.locator('#nav [data-go="home"]').click();
  await expect(page.locator('.home-shortcuts button')).toHaveText(['利益計算','海外送料','為替換算','売上・利益']);
  await page.locator('.home-shortcuts [data-go="stats"]').click();
  const salesPaper=page.locator('.paper-chapter > .paper-top');
  await expect(salesPaper).toBeAttached();
  expect((await salesPaper.boundingBox()).y).toBe(initial.y);
  const salesTitle=page.locator('.paper-head .paper-title');
  await salesTitle.evaluate(image=>image.decode());
  await page.locator('#nav [data-go="tpl"]').click();
  const templates=page.getByRole('heading',{name:'Templates',exact:true});
  await expect(templates).toBeVisible();
  const templatesBox=await templates.boundingBox();
  expect(titleBox.width).toBeCloseTo(templatesBox.width);
  expect(titleBox.height).toBeCloseTo(templatesBox.height);
  await expect(templates).toHaveCSS('font-family',/Felix Caveat/);
  await page.locator('#nav [data-go="lens"]').click();
  const scroll=page.locator('.lens-scroll');
  const initialScrollBox=await scroll.boundingBox();
  const filters=toolbar.getByText('絞り込み',{exact:true});
  await expect(page.locator('#lshop')).toBeHidden();
  await filters.click();
  await expect(page.locator('#lst')).toBeVisible();
  expect(await scroll.boundingBox()).toEqual(initialScrollBox);
  await filters.click();
  await expect(page.locator('#lshop')).toBeHidden();
  await filters.click();
  await expect(page.locator('#lst')).toBeVisible();
  await page.mouse.move(initialScrollBox.x+initialScrollBox.width/2,initialScrollBox.y+120);
  await page.mouse.wheel(0,260);
  await expect.poll(()=>scroll.evaluate(el=>el.scrollTop)).toBeGreaterThan(0);
  await expect(page.locator('#lshop')).toBeHidden();
  await filters.click();
  await expect(page.locator('#lshop')).toBeVisible();
  await filters.press('Escape');
  await expect(page.locator('#lshop')).toBeHidden();
  await scroll.evaluate(el=>{el.scrollTop=el.scrollHeight});
  await expect(scroll.locator('.lens-tile').last()).toBeInViewport();
  await expect(scroll.locator('.paper-bottom')).toHaveCount(0);
  await scroll.evaluate(el=>{el.scrollTop=2400});
  await expect.poll(()=>scroll.evaluate(el=>el.scrollTop)).toBe(2400);
  expect(await fixedPaper.boundingBox()).toEqual(initial);
  expect(await page.evaluate(()=>window.scrollY)).toBe(0);
  expect((await toolbar.boundingBox()).height).toBeLessThan(182);
  expect((await toolbar.boundingBox()).width).toBe((await scroll.boundingBox()).width);
  const tileIndex=await page.locator('.lens-tile').evaluateAll(tiles=>tiles.findIndex(t=>t.getBoundingClientRect().y>innerHeight/2 && t.getBoundingClientRect().bottom<innerHeight-75));
  expect(tileIndex).toBeGreaterThanOrEqual(0);
  const card = page.locator('.lens-tile').nth(tileIndex);
  await card.click();
  await expect(toolbar).toHaveCount(0);
  await page.locator('.lens-back').click();
  await expect.poll(()=>scroll.evaluate(el=>el.scrollTop)).toBeGreaterThan(1500);
  expect(await fixedPaper.boundingBox()).toEqual(initial);
  await page.locator('#lq').fill('すみれ');
  await expect(page.locator('#lcount')).toHaveText('1 / 150');
  await expect(page.locator('.lens-tile')).toHaveCount(1);
  await page.locator('.lens-tile').click();
  await expect(toolbar).toHaveCount(0);
  await page.locator('.lens-back').click();
  await expect(page.locator('#lq')).toHaveValue('すみれ');
  await page.locator('#lq').fill('');
  await filters.click();
  await page.locator('#lshop').selectOption('すみれ工房');
  await expect(page.locator('#lcount')).toHaveText('1 / 150');
  await expect.poll(()=>scroll.evaluate(el=>el.scrollHeight-el.clientHeight)).toBe(0);
  const shortList=await scroll.boundingBox();
  await scroll.click({position:{x:20,y:Math.floor(shortList.height)-25}});
  await expect(page.locator('#lshop')).toBeHidden();
  await page.locator('[data-act=lensMode]').click();
  await expect(page.locator('#lshop')).toHaveValue('すみれ工房');
  await expect(page.locator('#lcount')).toHaveText('1 / 150');
});

// Keep Blob bodies in the browser: Chromium network interception can omit them.
async function mockDriveUpload(page, folderId) {
  const session = 'https://www.googleapis.com/upload/drive/v3/files?upload_id=fixture';
  const upload = { starts: 0 };
  await page.addInitScript(session => {
    const original = window.fetch;
    const chunks = [];
    window.inspectUpload = async () => {
      const zip = new Blob(chunks, {type:'application/zip'});
      const {data, images} = await FelixZip.unpack(zip, () => {});
      return {
        version: data.felix, hasKey: Object.hasOwn(data, 'aikey'),
        sizes: chunks.map(c => c.size), count: images.length,
        photoHash: images[data.lens[0]?.photo?.felixImage]?.h
      };
    };
    window.fetch = async (url, options) => {
      if (url !== session) return original(url, options);
      const {method, body} = options;
      const headers = new Headers(options.headers);
      const start = chunks.reduce((sum, c) => sum + c.size, 0);
      const end = start + body.size;
      const {size, parents, name} = window.driveFixture;
      if (method !== 'PUT' || headers.get('Authorization') !== 'Bearer fake-test-token' ||
          headers.get('Content-Type') !== 'application/zip' || !body.size || end > size ||
          headers.get('Content-Range') !== 'bytes '+start+'-'+(end-1)+'/'+size)
        return new Response(null, {status:400});
      chunks.push(body);
      if (end < size) return new Response(null, {status:308, headers:{Range:'bytes=0-'+(end-1)}});
      return Response.json({id:'test-file', name, size:String(size), parents});
    };
  }, session);
  await page.route('https://www.googleapis.com/upload/drive/v3/files?**', async route => {
    const req = route.request(), headers = req.headers();
    upload.starts++;
    expect(req.method()).toBe('POST');
    expect(new URL(req.url()).searchParams.get('uploadType')).toBe('resumable');
    expect(headers.authorization).toBe('Bearer fake-test-token');
    expect(headers['x-upload-content-type']).toBe('application/zip');
    const size = Number(headers['x-upload-content-length']);
    expect(size).toBeGreaterThan(0);
    const meta = req.postDataJSON();
    expect(meta.name).toMatch(/^Felix_\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}\.zip$/);
    expect(meta.mimeType).toBe('application/zip');
    expect(meta.appProperties.felixBackup).toBe('1');
    expect(meta.parents).toEqual(folderId ? [folderId] : undefined);
    upload.file = {id:'test-file', name:meta.name, size:String(size)};
    await page.evaluate(value => { window.driveFixture = value; }, {...meta, size});
    await route.fulfill({status:200, headers:{Location:session, 'Access-Control-Expose-Headers':'Location'}});
  });
  return upload;
}

test('Cloud Journal scoped OAuth and explicit backup', async ({page})=>{
  await refundFixture(page,{studio:{templates:[{name:'Fixture',text:'Only record'}]}});
  await page.route('https://accounts.google.com/gsi/client',route=>route.fulfill({contentType:'application/javascript',body:`window.google={accounts:{oauth2:{initTokenClient(o){window.cloudScope=o.scope;return {requestAccessToken(args){window.cloudPrompt=args.prompt;o.callback({access_token:'fake-test-token',expires_in:3600})}}},revoke(t,cb){cb()}}}};`}));
  const upload = await mockDriveUpload(page);
  await page.route('https://www.googleapis.com/drive/v3/files?**',route=>route.fulfill({json:{files:[upload.file]}}));
  await page.route('https://www.googleapis.com/drive/v3/files/test-file?**',route=>route.fulfill({body:Buffer.from('bad'),contentType:'application/octet-stream'}));
  await openFelix(page,'setup');await page.locator('.fs-details summary').filter({hasText:'Cloud Journal'}).click();
  await page.locator('#drivePanel summary').filter({hasText:'保存先・Googleアカウント'}).click();await page.locator('#drivePanel summary').filter({hasText:'完全ZIPの保存'}).click();
  await page.locator('[data-act=cloudSave]').click();await expect(page.locator('#cloudStatus')).toContainText('接続し直');expect(upload.starts).toBe(0);
  await page.locator('[data-act=cloudConnect]').click();await expect(page.locator('#cloudStatus')).toContainText('準備完了');
  await page.locator('[data-act=cloudConnect]').click();await expect(page.locator('#cloudStatus')).toContainText('接続済み');
  expect(await page.evaluate(()=>window.cloudScope)).toBe('https://www.googleapis.com/auth/drive.file');
  expect(await page.evaluate(()=>window.cloudPrompt)).toBe('');
  await expect(page.locator('#cloudExpiry')).toContainText('認証期限');
  await expect(page.locator('[data-act=cloudConnect]')).toBeHidden();
  await expect(page.locator('[data-act=cloudSwitch]')).toBeVisible();
  await page.locator('[data-act=cloudSave]').click();await expect(page.locator('#cloudStatus')).toContainText('保存完了');expect(upload.starts).toBe(1);
  const result = await page.evaluate(() => window.inspectUpload());
  expect(result).toMatchObject({version:3,hasKey:false,count:0,sizes:[Number(upload.file.size)]});
  await page.locator('[data-act=cloudHistory]').click();await expect(page.locator('#cloudList')).toContainText(upload.file.name);
  await page.locator('[data-act=cloudRestore]').click();await expect(page.locator('#cloudStatus')).toContainText('サイズが一致しません');
  await page.evaluate(()=>{const original=Date.now;Date.now=()=>original()+3601000;window.dispatchEvent(new Event('focus'))});
  await expect(page.locator('#cloudExpiry')).toContainText('再接続');
  await expect(page.locator('[data-act=cloudConnect]')).toBeVisible();
  await page.locator('[data-act=cloudSave]').click();await expect(page.locator('#cloudStatus')).toContainText('接続し直');expect(upload.starts).toBe(1);
  await page.locator('[data-act=cloudConnect]').click();await expect(page.locator('#cloudStatus')).toContainText('接続済み');
  await page.locator('[data-act=cloudSwitch]').click();expect(await page.evaluate(()=>window.cloudPrompt)).toBe('select_account');
  await page.locator('[data-act=cloudDisconnect]').click();await expect(page.locator('#cloudStatus')).toContainText('未接続');
  await page.reload();await expect(page.locator('#cloudLast')).toContainText('前回のクラウド保存');
});

test('desktop settings artwork stays aligned with the settings column', async ({page})=>{
  await page.setViewportSize({width:1920,height:1080});
  await openFelix(page,'setup');
  const panel=page.locator('.fs-study');
  await expect(panel).toBeVisible();
  for(const selector of ['.fs-hero','.fs-footer']){
    const art=page.locator(selector);
    const column=await panel.boundingBox(), image=await art.boundingBox();
    expect(image.width).toBeLessThanOrEqual(540);
    expect(image.width).toBeCloseTo(column.width,0);
    expect(image.x).toBeCloseTo(column.x,0);
  }
});

test.describe('wide touch Photo Atelier',()=>{
  test.use({hasTouch:true,isMobile:true,viewport:{width:760,height:900}});
  test('uses available width and retains a visible canvas, controls and navigation',async({page})=>{
    await openFelix(page,'photo');
    await expect(page.locator('#cv')).toBeVisible();
    const main=await page.locator('main').boundingBox(),view=await page.locator('#view').boundingBox(),canvas=await page.locator('#cv').boundingBox(),drawer=await page.locator('#drawerSlot').boundingBox(),nav=await page.locator('#nav').boundingBox();
    expect(main.width).toBeGreaterThan(740);
    expect(drawer.x).toBeGreaterThan(canvas.x+canvas.width-1);
    expect(drawer.y+drawer.height).toBeLessThanOrEqual(nav.y+1);
    expect(view.width).toBeGreaterThan(720);
    expect(nav.width).toBeGreaterThan(740);
    expect(canvas.width).toBeGreaterThan(100);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(760);
    await page.setViewportSize({width:390,height:844});
    await expect.poll(()=>page.locator('#view').evaluate(e=>getComputedStyle(e).display)).toBe('flex');
    await expect(page.locator('#cv')).toBeVisible();
  });
});

test.describe('compact bottom navigation on broad touch screens',()=>{
  test.use({hasTouch:true,isMobile:true,viewport:{width:420,height:740}});
  test('navigation remains consistent across pages and preserves phone layout',async({page})=>{
    for(const route of ['home','photo','lens','setup']){
      await openFelix(page,route);
      const nav=page.locator('#nav');
      await expect(nav).toBeVisible();
      expect(await nav.evaluate(e=>parseFloat(getComputedStyle(e).paddingBottom))).toBeLessThanOrEqual(18);
      expect(await nav.locator('button').first().evaluate(e=>e.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
      expect(await nav.evaluate(e=>e.getBoundingClientRect().bottom)).toBeLessThanOrEqual(741);
    }
    await page.setViewportSize({width:390,height:844});
    await openFelix(page,'photo');
    await expect(page.locator('#cv')).toBeVisible();
    await expect(page.locator('#nav')).toBeVisible();
  });
});

test('box rename preserves all linked records, freight identity, opening progress and history',async({page})=>{
  await openFelix(page,'pkg');
  const old='OLD123456CN', next='NEW123456CN', other='OTHER123456CN';
  const initial=await refundFixture(page);
  const freight={id:'fee-1',name:old,weight:12,cur:'CNY',orig:600,rate:24,cost:14400};
  const item={lensId:'p1',name:'試験商品',qty:'4',receivedQty:2,openingHold:true};
  await refundFixture(page,{studio:{...initial.studio,items:[{id:'sale-1',shipment:'fee-1',cost:100}],shipments:[freight],boxExtras:{[old]:2}},lens:[
    {id:'p1',shop:'試験店',name:'試験商品',qty:'4',track:'DOM123456',intl:old,state:'購入済み'},
    {id:'p2',shop:'試験店',name:'返金品',qty:'3',track:'DOM123456',intl:old,state:'返金済み'}
  ],pkgs:[{id:'pk1',track:'DOM123456',intl:old,status:'到着済み',items:[item],shots:[]},{id:'pk2',track:'DOM234567',intl:old,status:'到着済み',items:[],shots:[]},{id:'pk3',track:'DOM345678',intl:other,items:[],shots:[]}]});
  await page.reload();
  const rename=()=>page.locator('.grp').filter({hasText:old}).locator('[data-act=renameBox]').click();
  await rename();await page.locator('#mf_number').fill(other);await page.locator('#mf button.pri').click();
  await expect.poll(async()=>(await refundFixture(page)).packages[0].intl).toBe(old);
  await rename();await page.locator('#mf_number').fill(next);await page.locator('#mf button.pri').click();
  await page.locator('#m [data-v="1"]').click();
  await expect(page.locator('.grp').filter({hasText:next})).toContainText('開封済み 2点／4点');
  const saved=await refundFixture(page);
  expect(saved.packages.map(p=>p.intl)).toEqual([next,next,other]);
  expect(saved.packages[0].items[0]).toEqual(item);
  expect(saved.purchases.map(p=>p.intl)).toEqual([next,next]);
  expect(saved.studio.shipments).toEqual([{...freight,name:next}]);
  expect(saved.studio.boxExtras).toEqual({[next]:2});
  expect(saved.studio.items[0].shipment).toBe('fee-1');
  expect(saved.studio.boxNumberHistory[next][0]).toMatchObject({from:old,to:next});
  await page.reload();
  await expect(page.locator('.grp').filter({hasText:next})).toContainText('追跡番号の変更履歴');
});

test('Lens temporarily uses the original image picker without drag and drop',async({page})=>{
  await openFelix(page,'add');
  const input=page.locator('#bsrc');
  await expect(input).toBeAttached();
  await expect(page.locator('label:has(#bsrc)')).not.toHaveClass(/image-drop-zone/);
  const sample=new PNG({width:8,height:8});sample.data.fill(255);
  const buffer=PNG.sync.write(sample);
  await input.setInputFiles({name:'order.png',mimeType:'image/png',buffer});
  await expect(page.locator('.pthumbs .pt')).toHaveCount(1);
  await expect(page.locator('[data-act=bDelPic]')).toHaveCount(0);
});
test('other scan screens expose file drop targets',async({page})=>{
  for(const [route,selector] of [['pkg','.manifest-scan'],['pkgadd','label:has(#pbf)'],['photoSale','label:has(#receiptFile)']]){
    await openFelix(page,route);
    await expect(page.locator(selector)).toHaveClass(/image-drop-zone/);
  }
});


test('box weight falls back to packet sum only without a registered total',async({page})=>{
  await openFelix(page,'pkg');
  const initial=await refundFixture(page);
  const shipment={id:'fee-test',name:'TEST-BOX01',weight:'16.50',cur:'CNY',orig:400,rate:20,cost:8000};
  const pkgs=['2.30','3.40','1.50'].map((kg,i)=>({id:'pk-'+i,track:'DOM12345'+i,intl:i===2?'TESTBOX01':'TESTBOX02',status:i===2?'到着済み':'国際輸送中',kg,items:[],shots:[]}));
  await refundFixture(page,{studio:{...initial.studio,shipments:[shipment]},pkgs});
  await page.reload();
  const arrived=page.locator('.grp').filter({hasText:'TESTBOX01'});
  await expect(arrived).toContainText('開封チェック');
  await expect(arrived).toContainText('確定重量 16.50 kg');
  await expect(page.locator('.grp').filter({hasText:'TESTBOX02'})).toContainText('暫定重量 5.70 kg');
  const saved=await refundFixture(page);
  expect(saved.studio.shipments).toEqual([shipment]);
  expect(saved.packages.map(k=>k.kg)).toEqual(pkgs.map(k=>k.kg));
});
test('freight edit preserves ID and duplicate resolution preserves booked costs',async({page})=>{
  await openFelix(page,'pkg');
  const name='FREIGHT123CN';
  const initial=await refundFixture(page);
  const a={id:'fee-a',name,cur:'CNY',orig:600,weight:12,rate:24,cost:14400};
  const b={...a,id:'fee-b',weight:15,orig:700,cost:16800};
  await refundFixture(page,{studio:{...initial.studio,shipments:[a,b],items:[{id:'sold-a',shipment:'fee-b',sold:true,cost:500,profit:1000}]},pkgs:[{id:'pk-fee',track:'DOM123456',intl:name,items:[],shots:[]}]});
  await page.reload();
  await expect(page.locator('.grp')).toContainText('確定重量 要確認');
  await page.locator('[data-act=boxFreight]').click();
  await page.locator('[data-keep="fee-a"]').click();
  await page.locator('#m [data-v="1"]').click();
  await page.locator('[data-profit=keep]').click();
  await expect(page.locator('[data-act=boxFreight]')).toHaveText('送料を編集');
  let saved=await refundFixture(page);
  expect(saved.studio.shipments).toEqual([a]);
  expect(saved.studio.items[0]).toMatchObject({shipment:'fee-a',cost:500,profit:1000});
  await page.locator('[data-act=boxFreight]').click();
  await expect(page.locator('.grp')).toContainText('確定重量 12.00 kg');
  await page.locator('#mf_weight').fill('19');
  await page.locator('#mf_orig').fill('650');
  await page.locator('#mf button.pri').click();
  await page.locator('#m [data-v="1"]').click();
  await page.locator('[data-profit=keep]').click();
  await expect(page.locator('.box-freight-summary')).toContainText('650元');
  await expect(page.locator('.grp')).toContainText('確定重量 19.00 kg');
  saved=await refundFixture(page);
  expect(saved.studio.shipments).toEqual([{...a,weight:19,orig:650,cost:15600}]);
  expect(saved.studio.items[0]).toMatchObject({shipment:'fee-a',cost:500,profit:1000});
  await openFelix(page,'ship');
  await page.locator('#shipname').fill(name);
  await page.locator('#shipcost').fill('680');
  await page.locator('[data-act=addShip]').click();
  await page.locator('#m [data-v="0"]').click();
  expect((await refundFixture(page)).studio.shipments).toEqual([{...a,weight:19,orig:650,cost:15600}]);
});

test('freight profit preview corrects only affected lines after approval',async({page})=>{
  await openFelix(page,'pkg');
  const name='FREIGHT456CN',initial=await refundFixture(page);
  const a={id:'fee-a',name,cur:'CNY',orig:600,weight:12,rate:24,cost:14400};
  const b={...a,id:'fee-b',orig:700,cost:16800};
  const affected={id:'sale1',name:'販売済み商品',sold:true,price:4000,cost:700,profit:3000,freight:200,lines:[{shipment:'fee-b',qty:1,boxPieces:84,freight:200}]};
  const unrelated={id:'sale2',name:'別の販売',sold:true,cost:500,profit:1000};
  await refundFixture(page,{studio:{...initial.studio,shipments:[a,b],items:[affected,unrelated]},pkgs:[{id:'pk-fee',track:'DOM123456',intl:name,items:[],shots:[]}]});
  await page.reload();
  await page.locator('[data-act=boxFreight]').click();
  await page.locator('[data-keep="fee-a"]').click();
  await page.locator('#m [data-v="1"]').click();
  await expect(page.locator('#mbox')).toContainText('3,029');
  await page.locator('[data-profit=apply]').click();
  await expect(page.locator('[data-act=boxFreight]')).toHaveText('送料を編集');
  const saved=await refundFixture(page);
  expect(saved.studio.items[0]).toMatchObject({cost:671,profit:3029,freight:171,lines:[{shipment:'fee-a',freight:14400/84}]});
  expect(saved.studio.items[1]).toEqual(unrelated);
});

test('Cloud Journal saves in a verified folder, retains history and blocks inaccessible destinations',async({page})=>{
  await page.route('https://accounts.google.com/gsi/client',route=>route.fulfill({contentType:'application/javascript',body:`window.google={accounts:{oauth2:{initTokenClient(o){window.cloudScope=o.scope;return {requestAccessToken(){o.callback({access_token:'fake-test-token',expires_in:3600})}}}}}};`}));
  let allowed=true;
  const png = PNG.sync.write({width:1600,height:1400,data:require('node:crypto').randomBytes(1600*1400*4)});
  const hash = require('node:crypto').createHash('sha256').update(png).digest('hex');
  await refundFixture(page,{lens:[{id:'zip-test',name:'test',photo:'data:image/png;base64,'+png.toString('base64')}]});
  const id='TEST_FOLDER_123';
  await page.route('https://www.googleapis.com/drive/v3/files/'+id+'?**',route=>allowed?route.fulfill({json:{id,name:'Felix test folder',mimeType:'application/vnd.google-apps.folder',trashed:false,capabilities:{canAddChildren:true}}}):route.fulfill({status:404}));
  const upload = await mockDriveUpload(page, id);
  await page.route('https://www.googleapis.com/drive/v3/files?**', route => {
    const params = new URL(route.request().url()).searchParams;
    if (params.get('pageSize') === '30') {
      expect(params.get('pageSize')).toBe('30');
      return route.fulfill({json:{files:[]}});
    }
    if (params.get('pageToken') === 'older')
      return route.fulfill({json:{files:[{id:'backup-old',name:'old.json.gz',size:'12'}]}});
    expect(params.get('pageSize')).toBe('1');
    return route.fulfill({json:{files:[upload.file],nextPageToken:'older'}});
  });
  await openFelix(page,'setup');await page.locator('.fs-details summary').filter({hasText:'Cloud Journal'}).click();
  await page.locator('#drivePanel summary').filter({hasText:'保存先・Googleアカウント'}).click();await page.locator('#drivePanel summary').filter({hasText:'完全ZIPの保存'}).click();
  await page.locator('[data-act=cloudConnect]').click();await expect(page.locator('#cloudStatus')).toContainText('準備完了');
  await page.locator('[data-act=cloudConnect]').click();await expect(page.locator('#cloudStatus')).toContainText('接続済み');
  await page.locator('[data-act=cloudFolder]').click();await page.locator('#cloudFolderInput').fill('https://drive.google.com/drive/folders/'+id);await page.locator('#cloudFolderUse').click();
  await expect(page.locator('#cloudFolderName')).toContainText('Felix test folder');
  await page.locator('[data-act=cloudSave]').click();await expect(page.locator('#cloudStatus')).toContainText('保存完了');expect(upload.starts).toBe(1);
  const result = await page.evaluate(() => window.inspectUpload());
  const chunk = 8 * 1024 * 1024;
  expect(result).toMatchObject({count:1,photoHash:hash,sizes:[chunk,Number(upload.file.size)-chunk]});
  await page.locator('[data-act=cloudHistory]').click();
  await expect(page.locator('#cloudList')).toContainText(upload.file.name);
  await page.locator('[data-act=cloudHistoryMore]').click();
  await expect(page.locator('#olderBackupList')).toContainText('old.json.gz');
  await page.locator('#olderBackupClose').click();
  allowed=false;await page.locator('[data-act=cloudSave]').click();await expect(page.locator('#cloudStatus')).toContainText('404');expect(upload.starts).toBe(1);
  await page.reload();await expect(page.locator('#cloudFolderName')).toContainText('Felix test folder');
});

function receiptImage(n){
  const png=new PNG({width:220,height:320});
  for(let i=0;i<png.data.length;i+=4)png.data.set(((i/4)%220<52?[n*60,40,60,255]:[252,230,200,255]),i);
  return {name:'demo-'+n+'.png',mimeType:'image/png',buffer:PNG.sync.write(png)};
}
async function receiptSnapshot(page){
  return page.evaluate(()=>new Promise((resolve,reject)=>{
    const req=indexedDB.open('FelixApp',1);
    req.onsuccess=()=>{
      const db=req.result,tx=db.transaction('kv'),kv=tx.objectStore('kv');
      const draft=kv.get('receiptDraftV1'),files=kv.get('receiptFilesV1');
      tx.oncomplete=()=>{db.close();resolve({draft:draft.result,files:files.result?.length})};
      tx.onabort=()=>reject(tx.error);
    };
  }));
}
async function receiptDemo(page,reply){
  await refundFixture(page,{aikey:{prov:'gemini',key:'fake-demo',model:'test'}});
  const calls=[];
  await page.route('https://generativelanguage.googleapis.com/**',async route=>{
    const image=route.request().postDataJSON().contents[0].parts[1].inline_data;
    expect(image.mime_type).toMatch(/^image\//);
    calls.push(image.data);
    const rows=await reply(calls.length);
    if(rows===null)return route.abort();
    await route.fulfill({json:{candidates:[{content:{parts:[{text:JSON.stringify(rows)}]}}]}});
  });
  await openFelix(page,'add');
  await page.fill('#bpkid','DEMO123456789');
  return calls;
}
const fakeRow=name=>({name,shop:'架空工房',price:12,qty:2,box:[0,0,500,500]});
test('receipt recovery preserves completed cards and retries only unfinished originals',async({page})=>{
  let release;
  const gate=new Promise(resolve=>release=resolve);
  const calls=await receiptDemo(page,async n=>{
    if(n===1)return [fakeRow('A'),fakeRow('B')];
    if(n===2){await gate;return null}
    return [fakeRow(n===3?'C':'D')];
  });
  await page.setInputFiles('#bsrc',[1,2,3].map(receiptImage));
  await expect.poll(()=>calls.length).toBe(2);
  await page.reload();
  release();
  await expect(page.locator('.draft')).toHaveCount(2);
  await expect(page.locator('#bpkid')).toHaveValue('DEMO123456789');
  await expect(page.locator('.pthumbs img')).toHaveCount(3);
  expect(calls).toHaveLength(2);
  await page.locator('.draft textarea').first().fill('ふわふわ');
  await page.click('[data-act=retryScans]');
  await expect(page.locator('.draft')).toHaveCount(4);
  expect(calls).toHaveLength(4);
  expect(calls[1]).toBe(calls[2]);
  expect(new Set(calls).size).toBe(3);
  await page.reload();
  await expect(page.locator('.draft textarea').first()).toHaveValue('ふわふわ');
  await page.click('[data-act=bSave]');
  await expect(page.getByText(/件保存しました/).first()).toBeVisible();
  const {purchases,packages}=await refundFixture(page);
  expect(purchases.map(r=>r.name)).toEqual(['A','B','C','D']);
  expect(purchases[0].source.felixSharedImage).toBeTruthy();
  expect(purchases[0].photo.felixSharedImage).toBeTruthy();
  expect(packages[0].items).toHaveLength(4);
  expect(await receiptSnapshot(page)).toEqual({draft:undefined,files:undefined});
});
test('receipt recovery keeps failed input, discard and expiry clear originals',async({page})=>{
  await receiptDemo(page,n=>n===1?[]:[fakeRow('再試行')]);
  await page.setInputFiles('#bsrc',receiptImage(1));
  await page.waitForSelector('[data-act=retryScans]');
  await page.reload();
  await page.click('[data-act=retryScans]');
  await page.waitForSelector('.draft');
  await page.click('[data-act=discardReceipt]');
  await page.click('#m [data-v="1"]');
  await expect(page.locator('.draft')).toHaveCount(0);
  expect((await receiptSnapshot(page)).files).toBeUndefined();
  await page.setInputFiles('#bsrc',receiptImage(2));
  await page.waitForSelector('.draft');
  const {draft}=await receiptSnapshot(page);
  await refundFixture(page,{receiptDraftV1:{...draft,updated:Date.now()-86401000}});
  await page.reload();await page.waitForSelector('label:has(#bsrc)');
  expect(await receiptSnapshot(page)).toEqual({draft:undefined,files:undefined});
});
test('receipt recovery registration rolls back and rejects stale tabs',async({page,baseURL})=>{
  await receiptDemo(page,()=>[fakeRow('架空')]);
  await page.setInputFiles('#bsrc',receiptImage(1));
  await page.waitForSelector('.draft');
  const other=await page.context().newPage();
  await other.route('**/*',r=>new URL(r.request().url()).origin===new URL(baseURL).origin?r.continue():r.abort());
  await openFelix(other,'add');await other.waitForSelector('.draft');
  await page.evaluate(()=>{
    const del=IDBObjectStore.prototype.delete;
    IDBObjectStore.prototype.delete=function(key){
      const req=del.call(this,key);
      if(key==='receiptDraftV1'){
        IDBObjectStore.prototype.delete=del;
        req.onsuccess=()=>this.transaction.abort();
      }
      return req;
    };
  });
  await page.click('[data-act=bSave]');
  await expect(page.locator('#toast')).toContainText('保存できません');
  expect((await receiptSnapshot(page)).files).toBe(1);
  const before=await refundFixture(page);
  expect(before.purchases||[]).toHaveLength(0);
  expect(before.packages||[]).toHaveLength(0);
  await page.click('[data-act=bSave]');await expect(page.getByText(/件保存しました/).first()).toBeVisible();
  await other.fill('#bintl','DIFFERENT');
  await expect(other.locator('[role=alert]').first()).toContainText('別の画面');
  expect((await refundFixture(page)).purchases).toHaveLength(1);
  expect((await receiptSnapshot(page)).files).toBeUndefined();
});

test('receipt recovery concurrent registration and replay do not duplicate package items',async({page,baseURL})=>{
  await receiptDemo(page,()=>[fakeRow('同時登録')]);
  await page.setInputFiles('#bsrc',receiptImage(1));
  await page.waitForSelector('.draft');
  const other=await page.context().newPage();
  await other.route('**/*',r=>new URL(r.request().url()).origin===new URL(baseURL).origin?r.continue():r.abort());
  await openFelix(other,'add');await other.waitForSelector('.draft');
  await Promise.all([page,other].map(tab=>tab.evaluate(()=>{
    const save=document.querySelector('[data-act=bSave]');
    save.click();save.click();
  })));
  await expect.poll(async()=> (await receiptSnapshot(page)).files).toBeUndefined();
  await page.goto('/?test-page=replay#add');
  await page.fill('#bpkid','DEMO123456789');
  await page.setInputFiles('#bsrc',receiptImage(1));
  await page.click('[data-act=bSave]');
  await expect(page.locator('#toast')).toContainText('新しい商品はありません');
  const {purchases,packages}=await refundFixture(page);
  expect(purchases).toHaveLength(1);
  expect(packages[0].items).toHaveLength(1);
});

test('Drive remembers the local login hint and suggests a verified parent without uploading',async({page})=>{
  await page.route('https://accounts.google.com/gsi/client',r=>r.fulfill({contentType:'application/javascript',body:`window.google={accounts:{oauth2:{initTokenClient(o){window.testHint=o.login_hint||'';return {requestAccessToken(){o.callback({access_token:'fake-session-123',expires_in:3600})}}}}}}`}));
  await page.route('https://www.googleapis.com/drive/v3/about?**',r=>r.fulfill({json:{user:{emailAddress:'fixture@example.test'}}}));
  await page.route('https://www.googleapis.com/drive/v3/files?**',r=>r.fulfill({json:{files:[{parents:['test-parent']}]}}));
  await page.route('https://www.googleapis.com/drive/v3/files/test-parent?**',r=>r.fulfill({json:{id:'test-parent',name:'Backup fixture',mimeType:'application/vnd.google-apps.folder',capabilities:{canAddChildren:true}}}));
  const connect=async()=>{
    await openFelix(page,'setup');
    await page.locator('.fs-details summary').filter({hasText:'Cloud Journal'}).click();
  await page.locator('#drivePanel summary').filter({hasText:'保存先・Googleアカウント'}).click();await page.locator('#drivePanel summary').filter({hasText:'完全ZIPの保存'}).click();
    await page.locator('[data-act=cloudConnect]').click();
    await expect(page.locator('#cloudStatus')).toContainText('準備完了');
    await page.locator('[data-act=cloudConnect]').click();
    await expect(page.locator('#cloudHintLabel')).toContainText('保存済み');
  };
  await connect();
  await expect(page.locator('#cloudUseSuggestion')).toContainText('Backup fixture');
  await expect(page.locator('#cloudFolderName')).toContainText('マイドライブ');
  await page.locator('#cloudUseSuggestion').click();
  await page.locator('#m [data-v="1"]').click();
  await expect(page.locator('#cloudFolderName')).toContainText('Backup fixture');
  expect(await page.evaluate(()=>JSON.stringify(localStorage))).not.toContain('fake-session-123');
  await openFelix(page,'home');
  await connect();
  expect(await page.evaluate(()=>window.testHint)).toBe('fixture@example.test');
  await page.locator('[data-act=cloudSwitch]').click();
  expect(await page.evaluate(()=>window.testHint)).toBe('');
  await page.locator('#cloudHintToggle').click();
  expect(await page.evaluate(()=>localStorage.getItem('felixDriveHintV1'))).toBe('off');
});

test('Drive retries primary settings, uses a mirror and logs only the failure type',async({page})=>{
  await refundFixture(page,{cloudBackupFolderV1:{name:'Fixture folder',id:'test-folder'}});
  await openFelix(page,'setup');
  await expect(page.locator('#cloudFolderName')).toContainText('Fixture folder');
  await page.addInitScript(()=>{
    const original=IDBObjectStore.prototype.get;
    window.retries=0;
    IDBObjectStore.prototype.get=function(key){
      if(key==='cloudBackupFolderV1'){window.retries++;throw Error('test-private-value')}
      return original.call(this,key);
    };
  });
  await page.reload();
  await expect(page.locator('#cloudFolderName')).toContainText('Fixture folder');
  expect(await page.evaluate(()=>window.retries)).toBe(3);
  await expect(page.locator('#storageEvents')).toContainText('副本を使用');
  await expect(page.locator('#storageEvents')).not.toContainText('test-private-value');
  await page.evaluate(()=>localStorage.removeItem('felixDriveFolderMirrorV1'));
  await page.reload();
  await expect(page.locator('#cloudFolderName')).toContainText('読み込めません');
});

test('Empty installation cannot export or send backups through any route', async ({page})=>{
  let downloaded=0,uploaded=0;
  page.on('download',()=>downloaded++);
  await page.route('https://www.googleapis.com/upload/**',r=>{uploaded++;return r.abort()});
  await page.route('https://accounts.google.com/gsi/client',r=>r.fulfill({contentType:'application/javascript',body:`window.google={accounts:{oauth2:{initTokenClient(o){return {requestAccessToken(){o.callback({access_token:'fake',expires_in:600})}}}}}}`}));
  await openFelix(page,'setup');
  const summary=name=>page.locator('.fs-details summary').filter({hasText:name});
  await summary('Backup Journal').click();await page.getByText('圧縮・コピー・貼り付け',{exact:true}).click();
  for(const op of ['bkSave','bkZip','bkGzip','bkCopy']){
    const button=page.locator('[data-act='+op+']');
    await page.locator('#backupProtection').evaluate(el=>{el.hidden=true});
    await button.click();await expect(button).toBeEnabled();
    await expect(page.locator('#backupProtection')).toBeVisible();
    await expect(page.locator('#backupProtection')).toContainText('0件');
  }
  await summary('Backup Journal').click();await summary('Cloud Journal').click();
  await page.locator('#drivePanel summary').filter({hasText:'保存先・Googleアカウント'}).click();await page.locator('#drivePanel summary').filter({hasText:'完全ZIPの保存'}).click();
  const connect=page.locator('[data-act=cloudConnect]');
  await connect.click();await expect(page.locator('#cloudStatus')).toContainText('準備完了');await connect.click();
  await page.locator('[data-act=cloudSave]').click();
  await expect(page.locator('#cloudStatus')).toContainText('0件');
  expect(uploaded).toBe(0);expect(downloaded).toBe(0);
  await expect(page.locator('[data-act=cloudHistory]')).toBeEnabled();
});

test('Published configuration keeps diagnostics local even with old consent',async({page})=>{
  const posts=[];
  page.on('request',req=>{if(req.method()==='POST')posts.push(req.url())});
  await page.evaluate(()=>localStorage.setItem('felixJournalEnabledV1','yes'));
  await openFelix(page,'setup');
  await page.getByText('保存先の診断履歴',{exact:true}).click();
  await page.locator('#journalToggle').click();
  await expect(page.locator('#journalState')).toContainText('オフ');
  await expect(page.locator('#m [data-v="1"]')).toHaveCount(0);
  await page.reload();
  expect(posts).toEqual([]);
});

test('Diagnostics stay opt-in, coalesce writes, retry offline and exclude content',async({page})=>{
  await page.route('http://127.0.0.1:4173/?test-page=setup',async route=>{
    const res=await route.fetch();
    const html=await res.text();
    expect(html).toContain("createStorageJournal('')");
    await route.fulfill({response:res,body:html.replace("createStorageJournal('')","createStorageJournal('/mock-events')")
      // The live build has no remote diagnostics startup. Exercise the dormant API only in this local fixture.
      .replace("ready=true;renderRoute();","ready=true;renderRoute();journal.start();")});
  });
  const sent=[];
  await page.route('http://127.0.0.1:4173/mock-events',r=>{
    sent.push(r.request().postData());
    return r.fulfill({body:'felix-received-v1',headers:{'Access-Control-Allow-Origin':'*'}});
  });
  await refundFixture(page,{studio:{templates:[{name:'Do not transmit',text:'Secret body'},{name:'Second',text:'Secret body'}]}});
  await openFelix(page,'setup');
  await page.getByText('保存先の診断履歴',{exact:true}).click();
  expect(sent).toHaveLength(0);
  await page.locator('#journalToggle').click();await page.locator('#m [data-v="1"]').click();
  await expect.poll(()=>sent.length).toBe(1);
  await expect(page.locator('#journalState')).toContainText('未送信 0件');
  await page.evaluate(()=>{
    Object.defineProperty(navigator,'onLine',{configurable:true,value:false});
    Object.defineProperty(document,'hidden',{configurable:true,value:true});
  });
  await page.getByRole('button',{name:'定型文',exact:true}).click();
  await page.locator('.letterBody').first().fill('Do not send this');await page.locator('.letterBody').first().blur();
  await expect.poll(()=>page.evaluate(()=>JSON.parse(localStorage.felixJournalV1).queue.length)).toBeGreaterThan(0);
  await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
  expect(sent).toHaveLength(1);
  await page.evaluate(()=>{
    Object.defineProperty(document,'hidden',{configurable:true,value:false});
    Object.defineProperty(navigator,'onLine',{configurable:true,value:true});
    window.dispatchEvent(new Event('online'));
  });
  await expect.poll(()=>sent.length).toBe(2);
  expect(sent.join('')).not.toMatch(/Secret|Do not|token|@/);
  expect(JSON.parse(sent[1]).at(-1)[4]).toBe('save');
  expect(sent.every(body=>body.length<3072)).toBe(true);
  const first=JSON.parse(sent[0])[0];
  expect(first.slice(5,7)).toEqual([0,1]);
  expect(first[7]).toMatch(/^[a-f0-9]{24}$/);
  expect(JSON.parse(sent[1])[0][7]).toBe(first[7]);
  await expect.poll(()=>page.evaluate(()=>JSON.parse(localStorage.felixJournalV1).queue.length)).toBe(0);
  // Hash-only changes are in-app navigation, not a new launch.
  await page.getByRole('button',{name:'設定',exact:true}).click();
  await expect(page.getByText('保存先の診断履歴',{exact:true})).toBeVisible();
  expect(sent).toHaveLength(2);
  await page.reload();
  await expect.poll(()=>sent.length).toBe(3);
  expect(JSON.parse(sent[2])[0][7]).not.toBe(first[7]);
  await page.getByText('保存先の診断履歴',{exact:true}).click();
  await page.locator('#journalToggle').click();
  await expect(page.locator('#journalState')).toContainText('オフ');
  await page.reload();
  await expect(page.locator('#storageEvents')).toContainText('起動完了');
  expect(sent.length).toBe(3);
});

test('Panda warehouse requires full unique scanned intake and a matching purchase',async({page})=>{
 const lens=Array.from({length:8},(_,i)=>({id:'r'+i,name:'item'+i,shop:'Test'+i,track:'JT00000000000'+i,qty:'1',price:'12',state:'購入済み'}));
 const pkgs=lens.map((r,i)=>({id:'p'+i,track:r.track,status:i===0?'':i===1?'配達済み':'入庫済み',intl:i===7?'TESTBOX000001':'',items:[{lensId:r.id,name:r.name,qty:'1'}],shots:[]}));
 const scan=i=>({no:lens[i].track,state:1,kg:'1.1'});
 const w=[scan(2),{...scan(3),state:3},{...scan(4),statusCarried:true},scan(5),scan(5),{...scan(6),kg:0},{...scan(0),no:'XX'+lens[0].track}];
 const privateScan={o:[],s:[],w,ems:[],links:{},owners:{},rev:0};
 await refundFixture(page,{lens,pkgs,privateScan});
 await openFelix(page,'pkg');
 const pending=page.locator('.warehouse-panel[data-stage=pending]');
 const stock=page.locator('.warehouse-panel[data-stage=warehouse]');
 await expect(pending).toContainText('入庫待ち');
 await expect(pending.locator('.packet-summary')).toHaveCount(6);
 await expect(page.locator('#cloud-warehouse')).toHaveText('1件');
 await expect(page.locator('#cloud-international')).toHaveText('1件');
 await expect(stock.locator('.packet-summary')).toHaveCount(1);
 await expect(stock).toContainText(lens[2].track);
 await page.locator('#pq').fill(lens[0].track);
 await expect(pending).toContainText(lens[0].track);
 await page.locator('[data-act=cloudFilter][data-id=warehouse]').click();
 await expect(page.locator('#plist')).not.toContainText(lens[0].track);
 await openFelix(page,'orders');
 await expect(page.locator('#p1Cards')).toContainText(lens[0].track);
 await expect(page.locator('#p1Cards')).toContainText(lens[1].track);
 for(const i of [0,1,2])await expect(page.locator('#p1Cards .feedCard').filter({hasText:lens[i].track}).locator('.feedBadge')).toHaveText(i===2?'入庫済み':'中台へ配送中');
 const stored=await refundFixture(page);
 expect(stored.packages).toEqual(pkgs);
 expect(stored.purchases).toEqual(lens);
 const matched=await page.evaluate(({lens,pkgs})=>{
  const items=[0,2].map(i=>({no:lens[i].track,state:i===0?2:1,kg:i===0?'2.26':'0.42',time:''}));
  return FelixImport.apply({lens,pkgs,gloss:[]},[{kind:'W',v:12,items}],'2026-12-21');
 },{lens,pkgs});
 await refundFixture(page,{privateScan:matched.db,lens:matched.lens,pkgs:matched.pkgs});
 await openFelix(page,'pkg');
 await expect(page.locator('#cloud-warehouse')).toHaveText('2件');
 await expect(stock).toContainText(lens[0].track);
 await expect(stock).toContainText('2.26 kg');
 await expect(pending).not.toContainText(lens[0].track);
 await expect(pending.locator('.packet-summary')).toHaveCount(5);
});
test('Orders use Items registration order even for backdated and grouped purchases',async({page})=>{
 const lens=['Newest','Second','Oldest','Newest'].map((shop,i)=>({shop,name:'item'+i,id:'manual'+i,track:'FAKE00000'+(i%3),date:i===2?'2026-12-01':'2026-01-01',qty:'1',price:'10',state:'購入済み'}));
 await refundFixture(page,{lens});
 await openFelix(page,'orders');
 await expect(page.locator('#p1Sort')).toHaveValue('added');
 const cards=page.locator('#p1Cards .feedCard');
 await expect(cards).toHaveCount(3);
 await expect(cards).toHaveText([/Newest/,/Second/,/Oldest/]);
 expect((await refundFixture(page)).purchases).toEqual(lens);
});

test('Drive badge counts from first change and resets only for a matching receipt',async({page})=>{
  const badge=page.locator('#homeBackup'),label=badge.locator('span');
  const start=Date.now(),day=86400000;
  const at=async delta=>{
    await page.clock.setFixedTime(new Date(start+delta));
    await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  };
  await expect(badge).toBeVisible();
  await at(0);
  await page.evaluate(async()=>{
    const device={};
    const storage=createFelixStorage(device);
    device.idb=await storage.openDB();
    window.testStore=storage;
    window.testReceipt=async()=>storage.put('driveReceipt1',{revision:await storage.get('driveRevision1'),at:new Date().toISOString()});
    await storage.put('gloss',[]);
    await window.testReceipt();
  });
  await expect(label).toHaveText('保存済み');
  await page.evaluate(()=>window.testStore.put('pkgs',[]));
  await expect(label).toHaveText('更新あり');
  await at(day-1);
  await page.evaluate(()=>window.testStore.put('gloss',[]));
  expect(await page.evaluate(()=>window.testStore.get('driveDirtySince1'))).toBe(start);
  await at(day);
  await expect(label).toHaveText('未保存');
  await at(3*day-1);
  await expect(label).toHaveText('未保存');
  await at(3*day);
  await expect(label).toHaveText('(˘•̥⧿•̥˘ )');
  await expect(badge).toHaveAccessibleName(/要保存/);
  await page.evaluate(()=>window.testReceipt());
  await expect(label).toHaveText('保存済み');
  await at(7*day);
  await expect(label).toHaveText('保存済み');
  await page.evaluate(()=>window.testStore.put('gloss',[]));
  await expect(label).toHaveText('更新あり');
});

test('Direct checkout updates existing products, preserves IDs and reconciles the order after reload', async ({page})=>{
 const lines=[3400,3500,3500,3500,3500,3500,3600].map((u,i)=>['Test '+i,'',u,i?1:2,'',0]);
 const packet={v:12,kind:'O',shop:'Test Studio',id:'9876543210',no:'',goods:lines.map(l=>l.slice(0,4)),units:0,less:0,original:27900,lines};
 const old=await page.evaluate(p=>FelixImport.apply({lens:[],pkgs:[],gloss:[]},[p],'2026-01-01'),packet);
 old.lens[0].memo='keep this';
 await refundFixture(page,{privateScan:old.db,lens:old.lens,pkgs:[]});
 await openFelix(page,'orders');
 const prices=page.locator('.feedLines .stageItem .orderDiscount');
 await expect(prices.first()).toHaveText('34.00元 × 2 ＝ 68.00元');
 await expect(prices.nth(1)).toHaveText('35.00元');
 await expect(prices.first()).toHaveCSS('display','block');
 packet.checkout={paid:25110,off:2790,freight:0};
 for(let n=0;n<2;n++){
  await openFelix(page,'bridge');
  await page.locator('#directPaste').evaluate((el,packet)=>{
   el.value='FelixDirect1:'+JSON.stringify({at:Date.now(),packet,pictures:[]});
   el.dispatchEvent(new Event('input',{bubbles:true}));
  },packet);
  await page.getByRole('button',{name:'明細を保存',exact:true}).click({timeout:6000});
  await expect(page.locator('#scanReceipt')).toContainText('251.10元');
  const {purchases}=await refundFixture(page);
  expect(purchases.map(r=>r.id)).toEqual(old.lens.map(r=>r.id));
  expect(purchases[0].memo).toBe('keep this');
  expect(purchases.map(r=>Number(r.price))).toEqual([30.6,31.5,31.5,31.5,31.5,31.5,32.4]);
 }
 await openFelix(page,'orders');
 await expect(page.locator('.feedTotals').first()).toContainText('251.10元');
 await expect(page.locator('.feedLines').first()).toContainText('27.90元');
 await expect(prices.first()).toHaveText('割引前 68.00元 → 61.20元 1点あたり 30.60元（2点）');
 await expect(prices.first().locator('.unitRow')).toHaveCSS('display','block');
 await expect(prices.first().locator('.unitPrice')).toHaveCSS('color','rgb(163, 55, 97)');
 await expect(prices.nth(1)).toHaveText('割引前 35.00元 → 31.50元 （1点）');
 const checks=await page.evaluate(p=>{
  const run=(state,packet,edit)=>FelixImport.apply(state,packet?[packet]:[],'2026-01-01',{},edit);
  const saved=run({},p);
  const refund=run(saved,null,{action:'adjust',id:p.id,i:0,rev:saved.db.rev,refund:1,cancel:0,discount:50});
  const sum=x=>x.lens.reduce((a,r)=>a+Math.round(+r.price*+r.qty*100),0);
  const again=run(refund,p);
  const fixed=run({}, {...p,checkout:{paid:27999,off:501,freight:600}});
  const legacy={...p};delete legacy.checkout;
  let invalid=false;
  try{run(saved,{...p,checkout:{paid:25111,off:2790,freight:0}})}catch{invalid=true}
  return [sum(again),sum(fixed),sum(run(fixed,legacy)),invalid,again.db.o[0].lines[0][2]];
 },packet);
 expect(checks).toEqual([22000,27399,27399,true,3400]);
});

test('Direct missing-photo diagnostics survive reload; only empty rows take the original on retry',async({page})=>{
 const urls=['https://img.geilicdn.com/pcitem00001111.jpg','https://img.geilicdn.com/pcitem00002222.jpg'];
 const lines=urls.map((u,i)=>['Test '+i,'',3500,1,u,0]);
 const packet={v:12,kind:'O',shop:'Test Studio',id:'9876543212',no:'',goods:lines.map(l=>l.slice(0,4)),units:0,less:0,original:7000,lines,checkout:{paid:6300,off:700,freight:0}};
 const image=color=>{const data=new PNG({width:60,height:60});data.data.fill(color);return PNG.sync.write(data).toString('base64')};
 const a=image(128),b=image(234);
 async function scan(pictures,rows,same=false){
  if(same)await page.evaluate(()=>{location.hash='bridge'});
  else await openFelix(page,'bridge');
  await page.locator('#directPaste').evaluate((el,v)=>{
   el.value='FelixDirect1:'+JSON.stringify({...v,at:Date.now()});
   el.dispatchEvent(new Event('input',{bubbles:true}));
  },{packet,pictures,photoReport:{v:1,rows,remembered:true}});
 }
 await scan([[urls[0],a]],['ok','limitSize']);
 await expect(page.locator('#m')).toContainText('合計容量');
 await page.getByRole('button',{name:'明細を保存',exact:true}).click();
 await expect(page.locator('#scanReceipt .photoRecovery')).toContainText('Test 1');
 await openFelix(page,'orders');
 const retry=page.locator('.feedLines .photoRecovery');
 await expect(retry).toContainText('合計容量');
 const key=await page.evaluate(u=>LabFile.photoKey(u),urls[1]);
 await expect(retry.locator('a')).toHaveAttribute('href','scriptable:///run/FelixDirect?felixPhotos='+key);
 await scan([[urls[0],b],[urls[1],b]],['ok','ok']);
 await expect(page.locator('#scanReceipt')).toContainText('63.00元');
 await expect(page.locator('#scanReceipt .photoRecovery')).toHaveCount(0);
 await openFelix(page,'orders');
 await expect(page.locator('.feedTotals').first()).toContainText('63.00元');
 await expect(page.locator('.feedLines .photoRecovery')).toHaveCount(0);
 const photos=()=> page.evaluate(async()=>{
  const d={},store=createFelixStorage(d);d.idb=await store.openDB();
  const rows=await store.get('lens');
  const result=await store.materializeShared(rows);
  return result.map(r=>r.photo);
 });
 expect(await photos()).toEqual([a,b].map(s=>'data:image/png;base64,'+s));

 const card=page.locator('.feedCard').first();
 await card.evaluate(e=>e.open=true);
 await expect(card.locator('.orderDiscount').first()).toHaveCSS('display','block');
 await card.locator('[data-act=orderOptions]').first().click();
 await page.locator('[data-act=retakePhoto]').click();
 await expect(page.locator('#targetPhoto')).toHaveAttribute('href',/^scriptable:/);
 await page.locator('#targetPhoto').evaluate(el=>{el.addEventListener('click',e=>e.preventDefault(),{once:true});el.click()});
 await expect(page.locator('#m')).toBeHidden();
 await scan([[urls[0],b],[urls[1],a]],['ok','ok'],true);
 await page.locator('[data-accept=yes]').click();
 await expect(page.locator('#directState')).toContainText('指定した写真を差し替えました');
 expect(await photos()).toEqual([b,b].map(s=>'data:image/png;base64,'+s));
});

test('Discounted average marks fractional cents without changing the line total',async({page})=>{
 const lines=[['Test','',3500,3,'',0]];
 const packet={v:12,kind:'O',shop:'Test Studio',id:'9876543218',no:'',goods:lines.map(l=>l.slice(0,4)),units:0,less:0,original:10500,lines,checkout:{paid:9500,off:1000,freight:0}};
 const saved=await page.evaluate(p=>FelixImport.apply({lens:[],pkgs:[],gloss:[]},[p],'2026-01-01'),packet);
 await refundFixture(page,{privateScan:saved.db,lens:saved.lens,pkgs:[]});
 await openFelix(page,'orders');
 await expect(page.locator('.feedLines .stageItem .orderDiscount').first()).toHaveText('割引前 105.00元 → 95.00元 1点あたり 約31.67元（3点）');
 await expect(page.locator('.feedTotals').first()).toContainText('95.00元');
});

async function pasteReviewPacket(page,packet){
 await openFelix(page,'bridge');
 await page.locator('#directPaste').evaluate((el,packet)=>{
  el.value='FelixDirect1:'+JSON.stringify({at:Date.now(),packet,pictures:[]});
  el.dispatchEvent(new Event('input',{bubbles:true}));
 },packet);
}
test('Review checkout against linked sales and legacy stock, opt in once and keep manual edits',async({page})=>{
 const lines=[['Toy','',3500,3,'',0]];
 const packet={v:12,kind:'O',shop:'Test Studio',id:'9876543221',no:'',goods:lines.map(l=>l.slice(0,4)),units:0,less:0,original:10500,lines};
 const old=await page.evaluate(p=>FelixImport.apply({lens:[],pkgs:[],gloss:[]},[p],'2026-01-01'),packet);
 const productId=old.lens[0].id;
 const stock={id:1,name:'Toy',unit:35,base:700,freight:100,cost:800,price:2000,fee:100,feeRate:5,profit:920,pack:20,domestic:160,sold:false};
 const sale={...stock,id:2,sold:true,rate:20,base:900,cost:1000,profit:720,lines:[{productId,unit:17.5,setSize:2,qty:1},{productId:'other',qty:1,unit:27.5}]};
 const edited={...stock,id:3,rate:20,productId,manualCost:true};
 const linked={...stock,id:4,rate:20,productId,extra:10,cost:810,profit:910};
 const items=[stock,sale,edited,linked];
 await refundFixture(page,{privateScan:old.db,lens:old.lens,pkgs:[],studio:{items,shipments:[]}});
 packet.checkout={paid:9450,off:1050,freight:0};
 async function scan(){
  await pasteReviewPacket(page,packet);
  await page.getByRole('button',{name:'明細を保存',exact:true}).click({timeout:7000});
  await expect(page.locator('#skipReprice')).toBeVisible();
 }
 await scan();
 await page.locator('#skipReprice').click();
 await expect(page.locator('#scanReceipt')).toContainText('94.50元');
 expect((await refundFixture(page)).studio.items).toEqual(items);
 await scan();
 const m=page.locator('#mbox');
 await expect(m.locator('[data-reprice="2"]')).toContainText('対象外');
 await expect(m.locator('#applyReprice')).toBeDisabled();
 await m.locator('[data-reprice="1"] [data-include]').check();
 await m.locator('[data-reprice="3"] [data-include]').check();
 await m.locator('summary').click();
 await m.locator('[data-source]').selectOption('0');
 await m.locator('[data-old-rate]').fill('24');
 await expect(m.locator('[data-reprice="0"] [data-include]')).toBeDisabled();
 await m.locator('[data-old-rate]').fill('20');
 await m.locator('[data-reprice="0"] [data-include]').check();
 await m.locator('#applyReprice').click();
 await expect(page.locator('#directState')).toContainText('3件');
 const after=(await refundFixture(page)).studio.items;
 expect(after[0]).toMatchObject({productId,rate:20,unit:31.5,cost:730,profit:990});
 expect(after[1]).toMatchObject({rate:20,cost:965,profit:755,freight:100,lines:[{unit:15.75},sale.lines[1]]});
 expect(after[2]).toEqual(edited);
 expect(after[3]).toMatchObject({extra:10,cost:740,profit:980});
 await scan();
 await expect(m.locator('[data-include]')).toHaveCount(0);
 await page.locator('#skipReprice').click();
 await expect(page.locator('#scanReceipt')).toContainText('94.50元');
 expect((await refundFixture(page)).studio.items).toEqual(after);
});
test('Latest warehouse scan lists only packet IDs absent from purchases and packages',async({page})=>{
 const known='79171134246706',missing='79171134246707',box='79171134246708';
 await refundFixture(page,{lens:[{id:'manual',name:'Manual',track:known}],pkgs:[{id:'box',track:box,items:[]}]});
 const packet=nos=>({kind:'W',v:12,items:nos.map(no=>({no,state:1,kg:'1.50',time:''}))});
 await pasteReviewPacket(page,packet([known,box,missing]));
 await expect(page.locator('[data-act=openLost]')).toBeVisible();
 await pasteReviewPacket(page,packet([known]));
 await page.locator('[data-act=openLost]').click();
 const gaps=page.locator('.warehouse-panel[data-stage=lost]');
 await expect(gaps.locator('[data-act=lostPacket]')).toHaveCount(1);
 await expect(gaps.locator('[data-act=lostPacket]')).toHaveAttribute('data-id',missing);
 await expect(gaps.locator('button strong')).toHaveText('1.50 kg');
 await expect(gaps.locator('summary')).not.toContainText('kg');
 await expect(page.locator('#warehouseWeights b')).toHaveText(['0.00 kg','0.00 kg']);
 await page.locator('[data-act=cloudFilter][data-id=warehouse]').click();
 await expect(gaps).toHaveCount(0);
 await page.locator('[data-act=cloudFilter][data-id=warehouse]').click();
 await gaps.locator('summary').click();
 await gaps.locator('[data-act=lostPacket]').click();
 await page.locator('[data-act=lostNew]').click();
 await expect(page.locator('#e_track')).toHaveValue(missing);
 await page.locator('#e_shop').fill('Shop');
 await page.locator('#e_name').fill('Toy');
 await page.locator('#ef button.pri').click();
 await expect(page.locator('#plist')).toBeVisible();
 await expect(gaps).toHaveCount(0);
 const after=await refundFixture(page);
 const product=after.purchases.find(r=>r.track===missing);
 expect(after.packages.find(k=>k.track===missing).items[0].lensId).toBe(product.id);
 await openFelix(page,'pkg');
 await expect(gaps).toHaveCount(0);
});

test('Swipe only hides an orphan after confirmation, restore works after reload and hidden numbers still match',async({page})=>{
 page.setDefaultTimeout(7000);
 const no='79171134246709',packet={kind:'W',v:12,items:[{no,state:1,kg:'0.75',time:''}]};
 const row=page.locator('.lostSwipe [data-act=lostPacket]'),remove=page.locator('.lostSwipe [data-act=hideLost]');
 const archive=page.locator('.lostArchive');
 const scan=async()=>{
  await pasteReviewPacket(page,packet);
  await expect(page.locator('#directState')).toContainText('入庫履歴');
 };
 const swipe=async()=>{
  await row.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
  await row.hover();
  const b=await row.boundingBox();
  const x=b.x+b.width*0.72,y=b.y+b.height/2;
  await page.mouse.move(x,y);await page.mouse.down();
  await page.mouse.move(x-85,y,{steps:8});await page.mouse.up();
  await expect(page.locator('#m')).toBeHidden();
  await expect(remove).toBeVisible();
  await remove.click();
  await expect(page.locator('#mbox')).toContainText(no);
 };
 await scan();
 await page.locator('[data-act=openLost]').click();
 await swipe();
 await page.locator('#mbox [data-v="0"]').click();
 await expect(row).toBeVisible();
 await remove.click();
 await page.locator('#mbox [data-v="1"]').click();
 await expect(row).toHaveCount(0);
 await expect(archive).toContainText(no);
 await scan();
 await expect(page.locator('[data-act=openLost]')).toHaveCount(0);
 await openFelix(page,'pkg');
 await archive.locator('summary').click();
 await archive.locator('[data-act=restoreLost]').click();
 await expect(row).toContainText('0.75 kg');
 await expect(archive).toHaveCount(0);
 await page.reload();
 const lostPanel=page.locator('.warehouse-panel[data-stage=lost]');
 await expect(lostPanel).toBeVisible();
 if(!await lostPanel.evaluate(el=>el.open))await lostPanel.locator('summary').click();
 await expect(row).toBeVisible();
 await swipe();
 await page.locator('#mbox [data-v="1"]').click();
 await expect(archive).toContainText(no);
 const lines=[['Toy','',3500,1,'',0]];
 await pasteReviewPacket(page,{kind:'O',v:12,shop:'Test Studio',id:'9876543232',no,goods:lines.map(l=>l.slice(0,4)),units:0,less:0,original:3500,lines});
 await page.getByRole('button',{name:'明細を保存',exact:true}).click({timeout:7000});
 await expect(page.locator('#scanReceipt')).toContainText('Test Studio');
 await openFelix(page,'pkg');
 await expect(page.locator('#warehouseWeights b').first()).toHaveText('0.75 kg');
 await expect(archive).toHaveCount(0);
 await expect(row).toHaveCount(0);
});

test('Previously shipped Weidian scans appear in Panda without a new scan and move once on intake',async({page})=>{
 const no='JT79171134246707',id='9876543921',goods=[['Toy', '',3500,2],['Bread','',1000,1]];
 const order={v:12,kind:'O',id,shop:'Studio A',no:'',goods,units:0,less:0,original:8000,lines:goods.map(g=>[...g,'',0])};
 const shipping={v:12,kind:'S',id,no,goods,state:3};
 const stored=await page.evaluate(({order,shipping})=>FelixImport.apply({lens:[],pkgs:[],gloss:[]},[order,shipping],'2026-01-01'),{order,shipping});
 expect(stored.pkgs).toHaveLength(0);
 await refundFixture(page,{privateScan:stored.db,lens:stored.lens,pkgs:[]});
 const pending=page.locator('[data-stage=pending] .packet-summary'),stock=page.locator('[data-stage=warehouse] .packet-summary');
 await openFelix(page,'pkg');
 await expect(pending).toHaveCount(1);
 await expect(pending).toContainText(no);
 await expect(pending).toContainText('計3点');
 await expect(page.locator('#warehouseWeights b')).toHaveText(['0.00 kg','0.00 kg']);
 await expect(page.locator('#cloud-warehouse')).toHaveText('0件');
 expect((await refundFixture(page)).packages).toHaveLength(0);
 await page.locator('#pq').fill('Studio A');
 await pending.click();
 await expect(page.locator('.feedCard[open] .focusProduct')).toHaveCount(1);
 const scan=async track=>{
  await pasteReviewPacket(page,{kind:'W',v:12,items:[{no:track,state:1,kg:'1.25',time:''}]});
  await expect(page.locator('#directState')).toContainText('入庫履歴');
  await openFelix(page,'pkg');
 };
 await scan('XX'+no);
 await expect(pending).toHaveCount(1);
 await expect(page.locator('[data-stage=lost] [data-act=lostPacket]')).toHaveCount(1);
 for(let i=0;i<2;i++){
  await scan(no);
  await expect(pending).toHaveCount(0);
  await expect(stock).toHaveCount(1);
  await expect(stock).toContainText(no);
  await expect(page.locator('#warehouseWeights b')).toHaveText(['1.25 kg','0.00 kg']);
  expect((await refundFixture(page)).packages).toHaveLength(1);
 }
});

test('Panda waiting list skips inactive and assigned items and combines verified same-shop packets',async({page})=>{
 const saved=await page.evaluate(()=>{
  const orders=Array.from({length:8},(_,i)=>{
   const goods=[['Toy'+i,'',2500,1]];
   return {kind:'O',v:12,id:String(9876543900+i),shop:'Test Studio',no:i===2?'':'YT0000000000'+(i===1?0:i),goods,units:0,less:0,original:2500,lines:[[...goods[0],'',0]]};
  });
  const state=FelixImport.apply({lens:[],pkgs:[],gloss:[]},orders,'2026-01-01');
  const row=i=>state.lens.find(r=>r.orderId===orders[i].id);
  row(3).state='返金済み';row(4).state='返金待ち';row(5).state='到着済み';row(6).intl='EB123456789CN';
  row(7).track=orders[7].no;
  return {lens:state.lens,privateScan:state.db,pkgs:[{id:'manual',track:orders[7].no,items:[{lensId:row(7).id,qty:'1'}],shots:[]}]};
 });
 await refundFixture(page,saved);
 await openFelix(page,'pkg');
 const rows=page.locator('[data-stage=pending] .packet-summary');
 await expect(rows).toHaveCount(2);
 await expect(rows.filter({hasText:'YT00000000000'})).toContainText('計2点');
 await expect(rows.filter({hasText:'YT00000000007'})).toHaveCount(1);
 await expect(page.locator('#warehouseWeights b')).toHaveText(['0.00 kg','0.00 kg']);
});

test('Arrival Journal limits photos per studio and packet and counts all units',async({page})=>{
 await page.setViewportSize({width:320,height:568});
 const img='data:image/png;base64,'+PNG.sync.write(new PNG({width:64,height:64})).toString('base64');
 const tracks=['JT700000000121','JT700000000122','JT700000000123'];
 const lens=[],pkgs=tracks.map((track,i)=>{
  const items=[2+i,1,1,1].slice(0,2+i).map((qty,j)=>{
   const id='tile'+i+'-'+j,name='product '+id;
   lens.push({id,track,shop:'Same Studio',name,qty:String(qty),state:'購入済み',photo:i===1&&j===0?'':img});
   return {lensId:id,qty:String(qty),name};
  });
  return {id:'packet'+i,track,items,shots:[]};
 });
 await refundFixture(page,{lens,pkgs,privateScan:{o:[],s:[],w:[],ems:[],links:{},owners:{},rev:0}});
 await pasteReviewPacket(page,{kind:'W',v:12,items:tracks.map(no=>({no,state:1,kg:'0.75',time:''}))});
 const modal=page.locator('#intakeReceipt');
 await expect(modal).toContainText('3個口・15点');
 // On automatic opening the journal, not its illustrated close ribbon, receives
 // focus. Keyboard navigation still reveals the close button's focus cue.
 const close=modal.getByRole('button',{name:'閉じる ♡'});
 await expect(modal).toBeFocused();
 await expect(modal).toHaveCSS('outline-style','none');
 await expect(close).toHaveCSS('outline-style','none');
 await page.keyboard.press('Tab');
 await expect(modal.locator('.intakeScroll')).toBeFocused();
 await page.keyboard.press('Tab');
 await expect(close).toBeFocused();
 await expect(close).toHaveCSS('outline-style','solid');
 const rail=modal.locator('.intakeRail');
 await expect(rail).toBeVisible();
 const start=await rail.locator('i').boundingBox();
 await modal.locator('.intakeScroll').evaluate(el=>{el.scrollTop=el.scrollHeight});
 await expect.poll(async()=> (await rail.locator('i').boundingBox()).y).toBeGreaterThan(start.y);
 for(const [i,track] of tracks.entries()){
  const group=modal.locator('.intakeGroup').filter({hasText:track});
  await expect(group.locator('.intakePhoto img')).toHaveCount(2);
  if(i===0){
   await expect(group).toHaveClass(/illustrated/);
   await expect(group.locator('.intakeTotal')).toHaveCount(0);
  }else{
   await expect(group).not.toHaveClass(/illustrated/);
   await expect(group.locator('.intakeTotal')).toHaveText(i===1?'計5点':'計7点');
   expect(await group.locator('.intakeGrid').evaluate(el=>el.scrollWidth<=el.clientWidth+3&&el.lastElementChild.offsetTop<el.firstElementChild.offsetHeight)).toBeTruthy();
  }
 }
});

test('Intake receipt shows only new studios, photos and fresh orphan weights, with a fixed close button',async({page})=>{
 await page.setViewportSize({width:375,height:600});
 const img='data:image/png;base64,'+PNG.sync.write(new PNG({width:64,height:64})).toString('base64');
 const nums=Array.from({length:9},(_,i)=>'JT70000000000'+i);
 const lens=nums.slice(0,7).map((track,i)=>({id:'product'+i,track,name:'DO NOT DISPLAY '+i,shop:'Studio '+(i===2?1:i),qty:i===1?'2':'1',state:'購入済み',photo:img}));
 const pkgs=lens.map(r=>({id:'packet'+r.id,track:r.track,items:[{lensId:r.id,qty:r.qty,name:r.name}],shots:[]}));
 const item=no=>({no,state:1,kg:'0.75',time:''});
 await refundFixture(page,{lens,pkgs,privateScan:{o:[],s:[],w:[item(nums[0]),item(nums[7])],ems:[],links:{},owners:{},rev:0}});
 const packet={kind:'W',v:12,items:nums.map(item)};
 await pasteReviewPacket(page,packet);
 const modal=page.locator('#intakeReceipt'),close=modal.locator('button');
 await expect(modal).toBeVisible();
 await expect(modal).toContainText('6個口・7点');
 await expect(modal).not.toContainText('DO NOT DISPLAY');
 await expect(modal).not.toContainText('Studio 0');
 await expect(modal).toContainText('Studio 1');
 const groups=modal.locator('.intakeGroup');
 await expect(groups.locator('h3 + .intakePacket + .intakeGrid')).toHaveCount(6);
 await expect(groups.first().locator('.intakePacket')).toHaveCSS('font-size','12px');
 for(let i=1;i<=6;i++){
  const group=groups.filter({hasText:nums[i]});
  await expect(group.locator('h3')).toHaveText('Studio '+(i===2?1:i));
  await expect(group.locator('.intakePacket')).toHaveText('パケットID　'+nums[i]);
 }
 await expect(modal.locator('.intakePhoto img')).toHaveCount(6);
 await expect(modal.locator('.intakePhoto img').first()).toHaveJSProperty('naturalWidth',64);
 await expect(modal.locator('.intakeLost')).toContainText(nums[8]);
 await expect(modal.locator('.intakeLost')).toContainText('0.75 kg');
 await expect(modal).not.toContainText(nums[7]);
 const y=(await close.boundingBox()).y;
 expect(await modal.locator('.intakeScroll').evaluate(el=>{el.scrollTop=el.scrollHeight;return el.scrollTop})).toBeGreaterThan(0);
 await expect(close).toBeInViewport();
 expect((await close.boundingBox()).y).toBe(y);
 await close.click();
 await expect(modal).toHaveCount(0);
 await page.locator('#reviewIntake').click();
 await expect(modal).toBeVisible();
 await close.click();
 await pasteReviewPacket(page,packet);
 await expect(page.locator('#directState')).toContainText('入庫履歴');
 await expect(modal).toHaveCount(0);
 await expect(page.locator('#reviewIntake')).toHaveCount(0);
 await pasteReviewPacket(page,{kind:'W',v:12,items:[item('JT80000000000')]});
 await expect(page.locator('#reviewIntake')).toBeVisible();
 await expect(modal).toHaveCount(0);
 await page.locator('#reviewIntake').click();
 await expect(modal.locator('.intakeLost')).toContainText('JT80000000000');
 await expect(modal.locator('.intakeGroup')).toHaveCount(0);
});

// Lost-intake safety regression: synthetic IDs only, using the same isolated
// context and external-request blocking as the existing Felix browser suite.
const lostTestId=i=>'TEST'+String(i).padStart(12,'0');
const lostTestRow=(i,extra={})=>({no:lostTestId(i),state:1,kg:'1.50',time:'',...extra});
const lostTestDb=(w=[],extra={})=>({o:[],s:[],w,ems:[],links:{},owners:{},rev:0,...extra});
const lostTestProduct=(i,extra={})=>({id:'audit-r'+i,name:'Audit Toy '+i,shop:'Test Studio',track:lostTestId(i),price:'10',qty:'1',state:'購入済み',...extra});
const lostTestPackage=(i,extra={})=>({id:'audit-p'+i,track:lostTestId(i),intl:'',status:'',items:[{lensId:'audit-r'+i,name:'Audit Toy '+i,qty:'1'}],shots:[],...extra});
const lostTestW=items=>({v:12,kind:'W',items});
const lostTestO=(id,no)=>({v:12,kind:'O',shop:'Test Studio',id,no,goods:[['Audit Toy','',1000,1]],units:0,less:0,original:1000,lines:[['Audit Toy','',1000,1,'',0]]});
async function lostReadState(page){
 return page.evaluate(async()=>{
  const d={},store=createFelixStorage(d);d.idb=await store.openDB();
  return {lens:await store.get('lens'),pkgs:await store.get('pkgs'),privateScan:await store.get('privateScan')};
 });
}
async function lostScanW(page,rows){
 await pasteReviewPacket(page,lostTestW(rows));
 await expect(page.locator('#directState')).toContainText('入庫履歴');
}
async function lostOpenPanel(page){
 const p=page.locator('.warehouse-panel[data-stage=lost]');
 if(!await p.evaluate(el=>el.open))await p.locator('summary').click();
 return p;
}
test('Lost intake safety: held, unknown, carried, invalid weights and duplicate evidence do not appear',async({page})=>{
 const w=[lostTestRow(1,{state:0}),lostTestRow(2,{state:3}),lostTestRow(3,{statusCarried:true}),lostTestRow(4,{kg:'0'}),lostTestRow(5,{kg:'Infinity'}),lostTestRow(6),lostTestRow(6),lostTestRow(7),lostTestRow(7,{no:'TEST-'+lostTestId(7).slice(4),state:3}),lostTestRow(8,{state:2,kg:'0.75'})];
 await refundFixture(page,{lens:[],pkgs:[],privateScan:lostTestDb(w,{lastWarehouse:[lostTestId(8)]})});
 await openFelix(page,'pkg');
 const p=await lostOpenPanel(page);
 await expect(p.locator('[data-act=lostPacket]')).toHaveCount(1);
 await expect(p.locator('[data-act=lostPacket]')).toHaveAttribute('data-id',lostTestId(8));
 await expect(p.locator('button strong')).toHaveText('0.75 kg');
 await expect(p.locator('summary')).not.toContainText('kg');
 await expect(page.locator('#warehouseWeights b')).toHaveText(['0.00 kg','0.00 kg']);
 expect((await lostReadState(page)).privateScan.w).toEqual(w);
});
test('Lost intake safety: old partial page labelled, held re-scan removes row, valid re-scan returns',async({page})=>{
 await lostScanW(page,[lostTestRow(11),lostTestRow(12)]);
 await lostScanW(page,[lostTestRow(12)]);
 await openFelix(page,'pkg');
 let p=await lostOpenPanel(page);
 await expect(p.locator('[data-act=lostPacket]')).toHaveCount(2);
 await expect(p.locator('[data-id="'+lostTestId(11)+'"][data-act=lostPacket]')).toContainText('入庫履歴・現在未確認');
 await expect(p.locator('[data-id="'+lostTestId(12)+'"][data-act=lostPacket]')).not.toContainText('入庫履歴');
 await lostScanW(page,[lostTestRow(11,{state:3})]);
 await openFelix(page,'pkg');
 p=await lostOpenPanel(page);
 await expect(p.locator('[data-act=lostPacket]')).toHaveCount(1);
 await expect(p.locator('[data-act=lostPacket]')).toHaveAttribute('data-id',lostTestId(12));
 await lostScanW(page,[lostTestRow(11,{state:2,kg:'2.25'})]);
 await openFelix(page,'pkg');
 p=await lostOpenPanel(page);
 await expect(p.locator('[data-act=lostPacket][data-id="'+lostTestId(11)+'"] strong')).toHaveText('2.25 kg');
 expect((await lostReadState(page)).privateScan.w).toHaveLength(2);
});
test('Lost intake safety: international manifest and arrived evidence cannot inflate confirmed weight',async({page})=>{
 const lens=[lostTestProduct(21),lostTestProduct(22,{state:'到着済み'}),lostTestProduct(23),lostTestProduct(24),lostTestProduct(25)];
 const pkgs=[lostTestPackage(21),lostTestPackage(22),lostTestPackage(23,{status:'到着済み'}),lostTestPackage(24),lostTestPackage(25,{priorityTrack:lostTestId(25)})];
 const w=[21,22,23,24,25,26].map(i=>lostTestRow(i,{kg:i===25?'2.50':'9.50'}));
 const ems=[{codes:['ZZ000000001ZZ'],refs:[lostTestId(21),lostTestId(26)],n:2,kg:'19'}];
 await refundFixture(page,{lens,pkgs,privateScan:lostTestDb(w,{ems})});
 await openFelix(page,'pkg');
 await expect(page.locator('[data-act=lostPacket]')).toHaveCount(0);
 await expect(page.locator('#cloud-warehouse')).toHaveText('2件');
 await expect(page.locator('#warehouseWeights b')).toHaveText(['12.00 kg','2.50 kg']);
 const d=await refundFixture(page);
 expect(d.purchases).toEqual(lens);expect(d.packages).toEqual(pkgs);
});
test('Lost intake safety: archived held entry can restore preference but not bypass intake gate',async({page})=>{
 const w=[lostTestRow(31,{state:3})];
 await refundFixture(page,{lens:[],pkgs:[],privateScan:lostTestDb(w,{hiddenLost:[lostTestId(31)]})});
 await openFelix(page,'pkg');
 const archive=page.locator('.lostArchive');
 await expect(archive).toContainText(lostTestId(31));
 await archive.locator('summary').click();
 await archive.locator('[data-act=restoreLost]').click();
 await expect(archive).toHaveCount(0);await expect(page.locator('[data-act=lostPacket]')).toHaveCount(0);
 const after=await lostReadState(page);
 expect(after.privateScan.w).toEqual(w);expect(after.privateScan.hiddenLost).toEqual([]);
 await lostScanW(page,[lostTestRow(31,{kg:'0.75'})]);
 await openFelix(page,'pkg');
 await lostOpenPanel(page);
 await expect(page.locator('[data-act=lostPacket]')).toHaveAttribute('data-id',lostTestId(31));
 await expect(page.locator('.lostSwipe strong')).toHaveText('0.75 kg');
});
test('Lost intake safety: full-width legacy archive key restores and unrelated hidden key remains',async({page})=>{
 const full=lostTestId(41).replace(/[A-Z0-9]/g,c=>String.fromCharCode(c.charCodeAt(0)+0xfee0));
 await refundFixture(page,{lens:[],pkgs:[],privateScan:lostTestDb([lostTestRow(41)],{hiddenLost:[full,lostTestId(42)]})});
 await openFelix(page,'pkg');
 const archive=page.locator('.lostArchive');await expect(archive).toContainText(lostTestId(41));
 await archive.locator('summary').click();await archive.locator('[data-act=restoreLost]').click();
 await expect(archive).toHaveCount(0);await expect(page.locator('[data-act=lostPacket]')).toHaveAttribute('data-id',lostTestId(41));
 expect((await lostReadState(page)).privateScan.hiddenLost).toEqual([lostTestId(42)]);
});
test('Lost intake safety: refuse an arrived state, manual link, then cancel duplicate order warning without saving',async({page})=>{
 const no=lostTestId(51);
 await lostScanW(page,[lostTestRow(51)]);
 await page.locator('[data-act=openLost]').click();
 await page.locator('[data-act=lostPacket]').click();await page.locator('[data-act=lostNew]').click();
 await page.locator('#e_shop').fill('Test Studio');await page.locator('#e_name').fill('Audit Toy');await page.locator('#e_price').fill('10');
 await page.locator('#e_state').selectOption('到着済み');await page.locator('#ef button.pri').click();
 await expect(page.locator('#ef')).toBeVisible();
 let d=await lostReadState(page);expect(d.lens||[]).toHaveLength(0);expect(d.pkgs||[]).toHaveLength(0);
 await page.locator('#e_state').selectOption('購入済み');await page.locator('#ef button.pri').click();
 await expect(page.locator('#cloud-warehouse')).toHaveText('1件');
 d=await lostReadState(page);expect(d.lens).toHaveLength(1);expect(d.pkgs).toHaveLength(1);
 await pasteReviewPacket(page,lostTestO('9876543299',no));
 await expect(page.getByRole('button',{name:'別の注文として保存',exact:true})).toBeVisible();
 await page.locator('#mbox [data-v="0"]').click();
 await expect(page.locator('#directState')).toContainText('保存していません');
 expect(await lostReadState(page)).toEqual(d);
});

test('Intake receipt reports only newly verified orphan numbers, not old, hidden, exported or held rows',async({page})=>{
 const prior=[lostTestRow(61,{state:3}),lostTestRow(62),lostTestRow(63,{state:3})];
 const ems=[{codes:['ZZ000000001ZZ'],refs:[lostTestId(64)],n:1,kg:'1.5'}];
 await refundFixture(page,{lens:[],pkgs:[],privateScan:lostTestDb(prior,{hiddenLost:[lostTestId(63)],ems})});
 const rows=[lostTestRow(61,{kg:'2.25'}),lostTestRow(62),lostTestRow(63),lostTestRow(64),lostTestRow(65,{kg:'0.85'}),lostTestRow(66,{state:3}),lostTestRow(67,{state:0})];
 await lostScanW(page,rows);
 const modal=page.locator('#intakeReceipt');
 await expect(modal).toHaveCount(0);
 await expect(page.locator('#reviewIntake')).toContainText('2個');
 await page.locator('#reviewIntake').click();
 const lost=modal.locator('.intakeLost');
 await expect(lost.locator('div')).toHaveCount(2);
 await expect(lost).toContainText(lostTestId(61));
 await expect(lost).toContainText('2.25 kg');
 await expect(lost).toContainText(lostTestId(65));
 await expect(lost).toContainText('0.85 kg');
 for(const n of [62,63,64,66,67])await expect(lost).not.toContainText(lostTestId(n));
 await expect(modal.locator('.intakeGroup')).toHaveCount(0);
 await modal.getByRole('button',{name:'閉じる ♡'}).click();
 await lostScanW(page,rows);
 await expect(page.locator('#reviewIntake')).toHaveCount(0);
 await openFelix(page,'pkg');await lostOpenPanel(page);
 await expect(page.locator('[data-act=lostPacket]')).toHaveCount(3);
 await expect(page.locator('#warehouseWeights b')).toHaveText(['0.00 kg','0.00 kg']);
});

test('Intake receipt cannot count arrived or refunded items and opening or closing it does not write stores',async({page})=>{
 const lens=[lostTestProduct(71,{qty:'2',shop:'NEW STUDIO'}),lostTestProduct(72,{state:'到着済み',shop:'ARRIVED STUDIO'}),lostTestProduct(73,{state:'返金済み',shop:'REFUND STUDIO'})];
 const pkgs=[lostTestPackage(71),lostTestPackage(72),lostTestPackage(73)];
 await refundFixture(page,{lens,pkgs,privateScan:lostTestDb()});
 await lostScanW(page,[71,72,73,74].map(n=>lostTestRow(n)));
 const modal=page.locator('#intakeReceipt');
 await expect(modal).toBeVisible();
 await expect(modal).toContainText('1個口・2点');
 await expect(modal).toContainText('NEW STUDIO');
 await expect(modal).not.toContainText('ARRIVED STUDIO');
 await expect(modal).not.toContainText('REFUND STUDIO');
 await expect(modal).not.toContainText('Audit Toy');
 await expect(modal.locator('.intakeLost')).toContainText(lostTestId(74));
 const state=await lostReadState(page);
 await modal.getByRole('button',{name:'閉じる ♡'}).click();
 await page.locator('#reviewIntake').click();
 await modal.getByRole('button',{name:'閉じる ♡'}).click();
 expect(await lostReadState(page)).toEqual(state);
 await openFelix(page,'pkg');
 await expect(page.locator('#warehouseWeights b')).toHaveText(['1.50 kg','0.00 kg']);
});

test('Manual product editor previews yen per item and total without changing yuan input',async({page})=>{
 await page.setViewportSize({width:375,height:720});
 await openFelix(page,'lens');
 await page.locator('[data-act=lNew]').click();
 const price=page.locator('#e_price'),qty=page.locator('#e_qty'),hint=page.locator('#priceYen');
 await expect(hint).toBeEmpty();
 await price.fill('178');
 await expect(page.locator('#priceYuan')).toContainText('178.00元');
 await expect(hint).toHaveText('約4,361円');
 await qty.fill('2');
 await expect(hint).toHaveText('約8,722円（1点あたり 約4,361円）');
 await page.locator('#e_shop').fill('闲鱼');
 await expect(hint).toHaveText('約4,361円（1点あたり 約2,181円）');
 await expect(price).toHaveValue('178');
 await price.fill('');
 await expect(hint).toBeEmpty();
});

test('Direct retries only missing photos, preserves originals, and rejects gray icons on older clients',async({page})=>{
 const script=await readFile(__dirname+'/../../direct/FelixDirect-20261226.txt','utf8');
 const safari=await readFile(__dirname+'/../../direct/Safari-20261226.txt','utf8');
 new Function('completion',safari);
 const AsyncFunction=Object.getPrototypeOf(async()=>{}).constructor;
 const run=new AsyncFunction('args','Script','Request','WebView','Timer',script);
 const urls=[1,2,3,4].map(i=>'https://img.geilicdn.com/pcitem0000000'+i+'.jpg');
 function png(gray){
  const im=new PNG({width:96,height:96});
  for(let y=0;y<96;y++)for(let x=0;x<96;x++){
   const icon=x>=38&&x<58&&y>=38&&y<58&&(x<40||x>=56||y<40||y>=56||y>50);
   im.data.set(icon?[255,255,255,255]:gray?[236,242,247,255]:[245,244,242,255],4*(96*y+x));
  }
  return PNG.sync.write(im).toString('base64');
 }
 const bad=png(true),good=png(false);
 const packet={v:12,kind:'O',lines:urls.map(u=>['Toy','',100,1,u,0])};
 const inspectPage=await page.context().newPage();
 class View{
  async loadHTML(html){await inspectPage.setContent(html)}
  evaluateJavaScript(js){return inspectPage.evaluate('new Promise(completion=>{'+js+'})')}
 }
 async function simulate(packet,responses){
  const calls=[],waits=[];
  let raw;
  class Request{
   constructor(url){this.url=url}
   async load(){
    calls.push(this.url);
    const b=responses[this.url].shift();
    if(b==='timeout')throw Error('timeout');
    this.response={url:this.url,statusCode:200,mimeType:'image/png'};
    return {toBase64String:()=>b};
   }
  }
  await run({shortcutParameter:JSON.stringify(packet)},{setShortcutOutput(v){raw=v},complete(){}},Request,View,{schedule(ms,repeat,cb){waits.push(ms);cb()}});
  return {calls,waits,raw,out:JSON.parse(raw.slice(13))};
 }
 const {calls,waits,raw,out}=await simulate(packet,{[urls[0]]:[good],[urls[1]]:[bad,bad,good],[urls[2]]:[bad,bad,bad,bad],[urls[3]]:['timeout',good]});
 expect(urls.map(u=>calls.filter(v=>v===u).length)).toEqual([1,3,4,2]);
 expect(waits).toEqual([1000,2000,3000]);
 expect(out.photoReport.retries).toEqual([0,2,3,1]);
 expect(out.pictures).toHaveLength(3);
 for(const [,b] of out.pictures)expect(b).toBe(good);
 const result=await page.evaluate(async({raw,bad,urls})=>{
  const current=await LabFile.direct(raw);
  const old=JSON.parse(raw.slice(13));
  delete old.photoReport;
  old.pictures.push([urls[2],bad]);
  const legacy=await LabFile.direct('FelixDirect1:'+JSON.stringify(old));
  return [LabFile.explain(current.report.issues.get(urls[2])),legacy.report.issues.get(urls[2]),Object.keys(legacy.images).length];
 },{raw,bad,urls});
 expect(result[0]).toContain('自動再試行3回済み');
 expect(result.slice(1)).toEqual(['gray',3]);
 const single={...packet,lines:packet.lines.slice(0,1)};
 const clean=await simulate(single,{[urls[0]]:[good]});
 expect(clean.waits).toEqual([]);
 const alternate=await simulate({...single,retryPhotos:[[urls[1]]]},{[urls[0]]:[bad],[urls[1]]:[good]});
 expect(alternate.calls).toEqual(urls.slice(0,2));
 expect(alternate.out.pictures).toEqual([[urls[0],good]]);
 expect(alternate.out.packet.retryPhotos).toBeUndefined();
 for(const kind of ['W','I']){
  const noPhotos=await simulate({v:12,kind,items:[]},{});
  expect(noPhotos.calls).toEqual([]);
  expect(noPhotos.waits).toEqual([]);
 }
 await inspectPage.close();
 await openFelix(page,'bridge');
 await expect(page.locator('#directBox [data-act=directScan]')).toBeVisible();
 await expect(page.locator('.receivePage .scanRow')).toBeVisible();
 await expect(page.locator('.receivePage summary').filter({hasText:'取り込み設定'})).toHaveCount(0);
 await expect(page.locator('[data-act=copyPhotoRetry],[data-act=sitePrefs],[data-act=copyBridge]')).toHaveCount(0);
});

test('opening moves only fully counted goods, supports corrections and reload',async({page})=>{
  await openFelix(page,'pkg');
  const pkgs=[{id:'boxA',intl:'TESTOPEN01',track:'TEST123456',status:'到着済み',shots:[],items:[
    {name:'partial',qty:3,receivedQty:1},{name:'finished',qty:1,receivedQty:1},{name:'held',qty:2,openingHold:true}
  ]},{id:'boxB',intl:'TESTOPEN02',track:'TEST123457',status:'到着済み',shots:[],items:[
    {name:'elsewhere',qty:1,openingHold:true},{name:'unrelated',qty:1,receivedQty:1}
  ]}];
  await refundFixture(page,{pkgs});
  await page.reload();
  await page.locator('[data-act=openBox][data-id=TESTOPEN01]').click();
  const toggle=page.locator('[data-act=toggleReceived][aria-pressed=false]'),rows=page.locator('.opening-item h3');
  const change=action=>page.locator('.opening-item').filter({hasText:'partial'}).locator('[data-change='+action+']').click();
  await expect(rows).toHaveText(['partial','held','elsewhere']);
  await expect(page.locator('#openingProgress')).toHaveText('受取 2 / 6点');
  await expect(page.locator('#openingBar')).toHaveAttribute('value','2');
  await expect(page.locator('#openingTabs span')).toHaveText(['5点','1点']);
  await expect(page.locator('#openedExtra')).toBeHidden();
  await page.locator('.opening-fee summary').click();
  await page.locator('#openedExtra').fill('5');
  await change('hold');
  await expect(page.locator('.opening-active').first()).toContainText('残り2点を保留中');
  await change('hold');
  await expect(page.locator('.opening-active').first()).not.toContainText('保留中');
  await change('plus');
  await expect(page.locator('#openingProgress')).toHaveText('受取 3 / 6点');
  await change('plus');
  await expect(rows).toHaveText(['held','elsewhere']);
  await toggle.click();
  await expect(rows).toHaveText(['partial','finished']);
  await expect(page.locator('#openingTabs span')).toHaveText(['2点','4点']);
  await expect(page.locator('#openingFees')).toBeHidden();
  await expect(page.locator('[data-change=minus]').first()).toBeHidden();
  await page.locator('.opening-done summary').first().click();
  await expect(page.locator('[data-change=minus]').last()).toBeHidden();
  await change('minus');
  await expect(rows).toHaveText(['finished']);
  await toggle.click();
  await expect(page.locator('#openedExtra')).toHaveValue('5');
  await expect(page.locator('.opening-active strong').first()).toHaveText('2/3');
  await page.locator('[data-act=confirmExtra]').click();
  await expect(page.locator('#openedExtra')).toBeHidden();
  await page.locator('.opening-fee summary').click();
  await expect(page.locator('#openedExtra')).toHaveValue('5');
  await expect(rows).toHaveText(['partial','held','elsewhere']);
  await change('plus');
  await expect(rows).toHaveText(['held','elsewhere']);
  await page.reload();
  await expect(rows).toHaveText(['held','elsewhere']);
  await toggle.click();
  await expect(rows).toHaveText(['partial','finished']);
  await expect(page.locator('#openingProgress')).toHaveText('受取 4 / 6点');
});

for(const [width,height,touch] of [[375,740,true],[760,900,true],[1280,860,false]])test.describe('opening '+width,()=>{
test.use({hasTouch:touch,isMobile:touch});
test('opening remembers independent list positions and follows the product after corrections',async({page})=>{
  await page.setViewportSize({width,height});
  await openFelix(page,'pkg');
  const items=Array.from({length:60},(_,i)=>({name:'item-'+i,qty:1,receivedQty:i%2}));
  const pkgs=['BOXA01','BOXB02'].map((intl,i)=>({id:'scroll'+i,intl,track:'DOM12999'+i,status:'到着済み',shots:[],items}));
  await refundFixture(page,{pkgs});
  await page.reload();
  await page.locator('[data-act=openBox][data-id=BOXA01]').click();
  const toggle=page.locator('[data-act=toggleReceived][aria-pressed=false]');
  const scroll=page.locator(touch?'main':'html');
  const top=()=>scroll.evaluate(el=>el.scrollTop);
  const move=async y=>{
    await scroll.evaluate((el,y)=>el.scrollTop=y,y);
    await expect.poll(top).toBe(y);
    await expect(toggle).toBeInViewport({ratio:0.95});
  };
  const layout=async()=>{
    expect(await page.locator('#view').evaluate(v=>v.scrollWidth<=v.clientWidth+1&&[...v.querySelectorAll('.opening-item')].every(r=>r.scrollWidth<=r.clientWidth+1))).toBeTruthy();
  };
  await layout();
  const activeHeight=(await page.locator('.opening-active').first().boundingBox()).height;
  await move(2000);
  const anchor=page.getByRole('heading',{name:'item-20',exact:true});
  const before=(await anchor.boundingBox()).y;
  await toggle.click();
  await expect.poll(top).toBe(0);
  await layout();
  expect((await page.locator('.opening-done').first().boundingBox()).height).toBeLessThan(activeHeight);
  await move(900);
  await toggle.click();
  await expect.poll(top).toBe(2000);
  await toggle.click();
  await expect.poll(top).toBe(900);
  await page.locator('.opening-done summary').nth(5).click();
  await page.locator('[data-change=minus]').nth(5).click();
  await expect(page.locator('#openingProgress')).toContainText('29 / 60');
  await toggle.click();
  await expect.poll(async()=>Math.abs((await anchor.boundingBox()).y-before)).toBeLessThan(2);
  await page.locator('[data-go=pkg]').first().click();
  await page.locator('[data-act=openBox][data-id=BOXB02]').click();
  await toggle.click();
  await expect.poll(top).toBe(0);
});
});

for(const scenario of ['share','unsupported','cancel','failed']){
 test('Photo Atelier iPhone keeps full image in editor: '+scenario,async({page})=>{
  await preparePhotoExport(page,1);
  await page.setViewportSize({width:390,height:844});
  await page.evaluate(mode=>{
   Object.defineProperty(navigator,'userAgent',{value:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)'});
   window.downloads=0;window.shares=[];
   HTMLAnchorElement.prototype.click=()=>{window.downloads++};
   Object.defineProperty(navigator,'canShare',{value:()=>mode!=='unsupported'});
   Object.defineProperty(navigator,'share',{value:async({files:[f]})=>{
    window.shares.push([f.type,f.size,f.name,navigator.userActivation.isActive]);
    if(mode==='cancel'||mode==='failed')throw new DOMException('test',mode==='cancel'?'AbortError':'NotAllowedError');
   }});
  },scenario);
  await page.locator('#pSave').click();
  const img=page.locator('#photoSavePreview');
  await expect(img).toBeVisible();
  await expect.poll(()=>img.evaluate(e=>e.naturalWidth)).toBe(800);
  const share=page.locator('#sharePhotoFile');
  expect(await page.evaluate(()=>[window.downloads,window.shares.length])).toEqual([0,0]);
  if(scenario==='unsupported')await expect(share).toBeHidden();
  else{
   await share.click();
   await expect(share).toBeEnabled();
   const [[type,size,name,active]]=await page.evaluate(()=>window.shares);
   expect(type).toBe('image/png');expect(size).toBeGreaterThan(100);
   expect(name).toMatch(/\.png$/);expect(active).toBe(true);
   if(scenario==='failed')await expect(page.locator('#photoSaveHint')).toContainText('共有を開けませんでした');
  }
  await expect(img).toBeVisible();
  await page.locator('#returnToPhoto').click();
  await expect(page.locator('#pSave')).toBeEnabled();
  await expect(page.locator('#pstat')).toContainText('写真 1/1枠');
  expect(await page.evaluate(()=>window.downloads)).toBe(0);
 });
}
