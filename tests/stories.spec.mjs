import {test,expect} from '@playwright/test';
import {readArtwork} from '../site/artwork.mjs';
import {readFile} from 'node:fs/promises';

for (const story of ['Winter Square','High Tide']) test(`${story}: attach both drawings and reopen the finished proof`,async({page},info)=>{
  if (info.project.name==='mobile') await page.setViewportSize({width:320,height:640});
  await page.goto('/');
  await page.locator('#edit').click();
  const button=name=>page.getByRole('button',{name});
  await button(new RegExp(story)).click();
  await expect(page.locator('#print-floating')).toHaveText('2');
  await page.locator('#stage').screenshot({path:info.outputPath('before.png')});
  for (const i of [2,1]) {
    await button(`Preview post for part ${i}`).click();
    await expect(button('Keep post')).toBeVisible();
    if (i===2) await page.locator('#print-check').screenshot({path:info.outputPath('preview.png')});
    await button('Keep post').click();
    await expect(page.locator('#print-floating')).toHaveText(String(i-1));
  }
  await page.locator('#stage').screenshot({path:info.outputPath('after.png')});
  const [proof]=await Promise.all([page.waitForEvent('download'),page.locator('#proof-sheet').click()]);
  await proof.saveAs(info.outputPath('proof.png'));
  await page.reload();
  await page.locator('#edit').click();
  await expect(page.locator('#print-parts')).toHaveText('1');
  await expect(page.locator('#print-floating')).toHaveText('0');
  await button('Remove post from part 2').click();
  await expect(page.locator('#print-floating')).toHaveText('1');
  await expect(button('Remove post from part 1')).toBeEnabled();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
});

test('customized example guidance saves support edits in My projects',async({page})=>{
  await page.goto('/?message1=YES&message2=NO&smooth=false&target=0:198');await page.click('#edit');
  const button=name=>page.getByRole('button',{name,exact:true});
  await button('Echo / Quiet').click();
  const study=page.locator('#layer-study');
  await study.locator('> summary').click();await study.getByRole('combobox').click();
  await page.getByRole('option',{name:/Right down/}).click();await study.getByRole('checkbox').check();
  await button('Clear').click();await expect(study).toContainText('0 of 0 ribs');
  const guidance=page.getByText(/Customized example/);
  await expect(guidance).toContainText('Save as new project');await expect(guidance).toContainText('Shared links omit support layouts');
  await page.getByText('My projects',{exact:true}).click();await button('Save as new project').click();
  await expect(page.locator('.editor small')).toHaveText('Saved on this device');
  await page.goto('/');await page.click('#edit');await page.getByText('My projects',{exact:true}).click();
  await page.locator('.project-row').first().click();await expect(page.locator('#message1')).toHaveValue('ECHO');
  for (const id of ['#print-check','#layer-study']) {
    if (!await page.locator(id).evaluate(el=>el.open)) await page.locator(id+' > summary').click();
  }
  await expect(study.getByRole('combobox')).toContainText('Right down');await expect(study).toContainText('0 of 0 ribs');
});

test('a blocked editor return shows one warning beside the focused button',async({page})=>{
  await page.setViewportSize({width:320,height:640});
  await page.goto('/?message1=WANDER&message2=HOME');
  const original=page.url();
  await page.locator('#edit').click();
  await page.getByRole('button',{name:/High Tide/}).click();
  await expect(page.locator('#print-floating')).toHaveText('2');
  const back=page.locator('.editor').getByRole('button',{name:'Return to my work'});
  await back.focus();
  await back.evaluate(node=>{
    node.scrollIntoView({block:'end'});
    const replace=history.replaceState.bind(history);
    let remaining=2;
    history.replaceState=(...args)=>{
      if (remaining-- > 0) throw new DOMException('Throttled','SecurityError');
      return replace(...args);
    };
  });
  await page.keyboard.press('Enter');
  const warning=page.locator('[role=alert]').filter({hasText:'Couldn’t return yet'});
  await expect(warning).toHaveCount(1);
  await expect(warning).toBeInViewport({ratio:1});
  await expect(back).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(original);
  await expect(warning).toHaveCount(0);
});

test('a blocked return keeps the example and its checkpoint together until retry',async({page})=>{
  await page.goto('/');
  const original=page.url();
  await page.getByRole('button',{name:'SUN / MOON'}).click();
  const example=page.url();
  await page.evaluate(()=>{
    window.replace=history.replaceState.bind(history);
    history.replaceState=()=>{throw new DOMException('Throttled','SecurityError')};
  });
  await page.locator('.return-work').click();
  await expect(page.locator('.pairs [role=alert]')).toBeInViewport();
  await expect(page).toHaveURL(example);
  await expect(page.locator('[data-angle="0"]')).toHaveAccessibleName('Show front SUN');
  expect(await page.evaluate(()=>history.state.doubletakeReturn.url)).toBe(original);
  await page.evaluate(()=>{history.replaceState=window.replace});
  await page.locator('.return-work').click();
  await expect(page).toHaveURL(original);
  await expect(page.locator('.pairs [role=alert]')).toHaveCount(0);
});

test('a throttled return retries the exact original address before reload',async({page})=>{
  await page.goto('/');
  const original=page.url();
  await page.getByRole('button',{name:'SUN / MOON'}).click();
  await page.evaluate(()=>{
    const replace=history.replaceState.bind(history);
    history.replaceState=()=>{
      history.replaceState=replace;
      throw new DOMException('Throttled','SecurityError');
    };
  });
  await page.locator('.return-work').click();
  expect(page.url()).toBe(original);
  expect(await page.evaluate(()=>history.state?.doubletakeReturn)).toBeUndefined();
  await page.reload();
  await expect(page.locator('[data-angle="0"]')).toHaveAccessibleName('Show front YES');
});

test('reset restores both original fonts and retries a metadata-only checkpoint',async({page})=>{
  await page.goto('/?message1=START&message2=END&font1=classic&font2=editorial');
  const sun=page.getByRole('button',{name:'SUN / MOON'});
  await sun.click();
  await page.locator('#edit').click();
  await page.getByRole('checkbox',{name:/same font/i}).check();
  await expect(page).toHaveURL(/font2=classic/);
  await page.getByRole('button',{name:'Back to gallery'}).click();
  await expect(sun).toHaveAttribute('aria-pressed','false');
  page.on('dialog',d=>d.accept());
  await sun.click();
  await expect(page).toHaveURL(/font2=editorial/);
  await page.locator('#edit').click();
  await page.locator('#message1').fill('STAR');
  await page.locator('#message1').fill('SUN');
  await expect(page).toHaveURL(/message1=SUN/);
  await page.getByRole('button',{name:'Back to gallery'}).click();
  await page.evaluate(()=>{
    const replace=history.replaceState.bind(history);
    history.replaceState=(...args)=>{
      history.replaceState=replace;
      throw new DOMException('Throttled','SecurityError');
    };
  });
  await sun.click();
  await expect.poll(()=>page.evaluate(()=>history.state.doubletakeReturn.customized)).toBe(false);
  await page.reload();
  await expect(sun).toHaveAttribute('aria-pressed','true');
});

test('example return survives reload without contaminating a shared link',async({page})=>{
  await page.goto('/?message1=BEFORE&message2=AFTER');
  const original=page.url();
  await page.locator('#edit').click();
  await page.getByRole('button',{name:/Safe Passage/}).click();
  await page.getByRole('button',{name:'Side text'}).click();
  await page.locator('#message2').fill('MY EDIT');
  await expect(page.getByText(/Customized example/)).toBeVisible();
  await expect(page.getByRole('button',{name:/Safe Passage/})).toHaveAttribute('aria-pressed','false');
  await expect(page).toHaveURL(/MY\+EDIT/);
  const fresh=await page.context().newPage();
  await fresh.goto(page.url());
  await expect(fresh.locator('#export')).toBeEnabled();
  await expect(fresh.getByText('Return to my work')).toHaveCount(0);
  await fresh.close();
  await page.reload();
  const back=page.getByRole('button',{name:'Return to my work'}).first();
  await back.focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(original);
  await expect(page.locator('#edit')).toBeFocused();
  await expect(page.locator('#message1')).toHaveValue('BEFORE');
});

test('try a mixed pair, reopen its proof and return to a local sketch',async({page},info)=>{
  if (info.project.name==='mobile') await page.setViewportSize({width:320,height:640});
  await page.goto('/');
  await page.locator('#edit').click();
  await page.locator('#message1').fill('WANDER');
  await expect(page).toHaveURL(/message1=WANDER/);
  const original = page.url();
  const button = name=>page.getByRole('button',{name});
  await button('Side artwork').click();
  await page.locator('.ink-paper canvas').click();
  await page.keyboard.press('Escape');
  await button(/Key to the City/).click();
  await expect(page.locator('#export')).toBeEnabled();
  const link = page.url();
  expect(readArtwork(new URL(link).hash).map(a=>a.kind)).toEqual(['image','draw']);
  await page.locator('.examples').screenshot({path:info.outputPath('examples.png')});
  await page.locator('#stage').screenshot({path:info.outputPath('key.png')});
  await page.locator('[data-angle="90"]').click();
  await expect(page.locator('#view-label')).toHaveText('Side view');
  await page.locator('#stage').screenshot({path:info.outputPath('city.png')});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
  const download = async p=>{
    const [file]=await Promise.all([p.waitForEvent('download'),p.locator('#export').click()]);
    return readFile(await file.path());
  };
  const fresh = await page.context().newPage();
  await fresh.goto(link);
  await fresh.locator('#edit').click();
  expect((await download(fresh)).equals(await download(page))).toBe(true);
  await fresh.close();
  await button(/Safe Passage/).click();
  await expect(page.locator('#export')).toBeEnabled();
  expect(readArtwork(new URL(page.url()).hash).map(a=>a.kind)).toEqual(['image','image']);
  await button('Echo / Quiet').click();
  await expect(page.locator('#print-floating')).toHaveText('1');
  await button('Preview post for part 1').click();
  await button('Keep post').click();
  await expect(page.locator('#print-floating')).toHaveText('0');
  await button('Return to my work').click();
  await expect(page).toHaveURL(original);
  await expect(page.locator('#message1')).toHaveValue('WANDER');
  await button('Side artwork').click();
  await button('Resume sketch').click();
  await expect(button('Use side')).toBeEnabled();
});
