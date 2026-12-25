import {test,expect} from '@playwright/test';
import {readFile,writeFile} from 'node:fs/promises';

const button=(page,name)=>page.getByRole('button',{name,exact:true});
async function download(page,selector) {
  const [file]=await Promise.all([page.waitForEvent('download'),page.locator(selector).click()]);
  return readFile(await file.path());
}
async function choose(page,key,value) {
  await page.locator('#'+key).click();
  await page.getByRole('option',{name:value,exact:true}).click();
}

test('local project retains editable photo, transformation, manual ink and independent duplicate',async({page},info)=>{
  await page.goto('/');await page.click('#edit');
  const click=name=>button(page,name).click();
  await click('Front artwork');
  const image=await page.evaluate(()=>{
    const c=document.createElement('canvas');c.width=c.height=96;
    const ctx=c.getContext('2d');ctx.fillRect(12,10,20,76);ctx.fillRect(85,10,1,1);
    return c.toDataURL().split(',')[1];
  });
  await page.locator('input[type=file]').setInputFiles({name:'bar.png',mimeType:'image/png',buffer:Buffer.from(image,'base64')});
  await click('Smooth edges');
  const canvas=page.locator('[data-tool]');
  const pixels=()=>canvas.evaluate(c=>[160,384,608].map(x=>c.getContext('2d').getImageData(x,384,1,1).data[3]));
  await canvas.click();
  expect(await pixels()).toEqual([255,255,0]);
  await click('Show original photo');await click('Trace from blank');
  expect(await pixels()).toEqual([0,0,0]);
  await click('Undo');await click('Show original photo');
  await page.getByText('Transform artwork',{exact:true}).click();
  await click('Flip across');expect(await pixels()).toEqual([0,255,255]);
  await page.getByRole('slider',{name:'Detail'}).press('ArrowRight');
  expect(await pixels()).toEqual([0,255,255]);
  await click('Undo');await click('Undo');expect(await pixels()).toEqual([255,255,0]);
  await click('Redo');await click('Smaller');await click('Rotate right');await click('Move');
  await canvas.scrollIntoViewIfNeeded();
  const box=await canvas.boundingBox();
  await page.mouse.move(box.x+box.width/2,box.y+box.height/2);await page.mouse.down();
  await page.mouse.move(box.x+box.width*.4,box.y+box.height/2);await page.mouse.up();
  expect((await pixels())[1]).toBe(0);
  await click('Undo');expect((await pixels())[1]).toBe(255);
  const dialog=page.getByRole('dialog');
  expect(await dialog.evaluate(d=>d.scrollWidth-d.clientWidth)).toBeLessThanOrEqual(1);
  await dialog.screenshot({path:info.outputPath('transform.png')});
  await click('Use front');
  await expect(page.locator('.editor small')).toHaveText('Saved on this device');
  const url=page.url();
  await page.getByText('My projects',{exact:true}).click();
  await click('Rename');await page.getByLabel('Project name').fill('Foil');await click('Save');
  await expect(button(page,'Foil')).toBeVisible();
  await click('Duplicate');await expect(button(page,'Foil (copy)')).toBeVisible();
  await page.goto('/?message1=ELSE');await page.click('#edit');
  await page.getByText('My projects',{exact:true}).click();
  await page.locator('.editor').screenshot({path:info.outputPath('library.png')});
  await click('Foil');await expect(page).toHaveURL(url);
  await click('Edit Front silhouette');await expect(button(page,'Smooth edges')).toHaveAttribute('aria-pressed','true');
  expect((await pixels())[1]).toBe(255);
  await page.keyboard.press('Escape');await click('Front text');await page.fill('#message1','FRESH');
  await expect(page.locator('.editor small')).toHaveText('Saved on this device');
  await page.getByText('My projects',{exact:true}).click();await click('Foil (copy)');
  await expect(page).toHaveURL(url);
});

test('font treatments survive links; finish, GIF and print assistance preserve STL',async({page},info)=>{
  await page.goto('/');await page.click('#edit');
  await choose(page,'font1','Condensed Sans');await choose(page,'font2','Wide Serif');
  await page.getByText('Finish options',{exact:true}).click();
  await page.getByRole('checkbox',{name:'Front · Heavier strokes'}).click();await page.getByRole('slider',{name:'Front letter offset'}).press('ArrowRight');
  await expect(page).toHaveURL(/offsets1=45/);
  const stl=await download(page,'#export');
  await choose(page,'material','Metal');await choose(page,'lighting','Side light');await choose(page,'environment','Warm');
  const url=page.url();
  await page.locator('#stage').screenshot({path:info.outputPath('finish.png')});
  await page.reload();await page.click('#edit');
  expect((await download(page,'#export')).equals(stl)).toBe(true);
  await page.locator('#print-check summary').click();
  await expect(page.locator('#print-advice')).toContainText('Thin sections');
  const before=await page.locator('#print-advice').innerText();
  await choose(page,'print-scale','200%');
  expect(await page.locator('#print-advice').innerText()).not.toBe(before);
  const gif=await download(page,'#gif');
  expect(gif.subarray(0,6).toString()).toBe('GIF89a');
  expect(gif.includes(Buffer.from('NETSCAPE2.0'))).toBe(true);
  await writeFile(info.outputPath('loop.gif'),gif);
  expect(page.url()).toContain('printScale=200');
  expect(url).toContain('material=Metal');
  await button(page,'Pixel').click();await expect(page.locator('#print-advice')).toBeVisible();
  expect((await download(page,'#export')).length).toBeGreaterThan(134);
  await page.fill('#message1','YESS');await expect(page).not.toHaveURL(/offsets1/);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
});

test('local-only font link persists and a slow open yields to an example',async({page})=>{
  await page.goto('/');await page.click('#edit');
  const same=page.getByRole('checkbox',{name:/same font/i});
  await same.check();
  await expect(page.locator('.editor small')).toHaveText('Saved on this device');
  await page.reload();await page.click('#edit');
  const projects=page.getByText('My projects',{exact:true});
  await projects.click();await page.locator('.project-row').click();
  await expect(same).toBeChecked();
  await projects.click();
  await page.evaluate(()=>{
    const transaction=IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction=function(...args){
      const tx=transaction.apply(this,args);
      if(args[1]==='readwrite') {
        let held=true;
        window.releaseOpen=()=>{held=false;};
        const keep=()=>{if(held) tx.objectStore('cards').count().onsuccess=keep;};
        keep();
      }
      return tx;
    };
  });
  await page.locator('.project-row').click();
  await page.waitForFunction(()=>!!window.releaseOpen);
  await page.locator('.editor').getByRole('button',{name:/Key to the City/}).click();
  await page.evaluate(async()=>{
    window.releaseOpen();
    const db=await new Promise(resolve=>{indexedDB.open('doubletake-projects').onsuccess=e=>resolve(e.target.result);});
    await new Promise(resolve=>{db.transaction('cards').oncomplete=resolve;});db.close();
  });
  await expect(page.locator('.editor').getByRole('button',{name:'Return to my work'})).toBeVisible();
});

test('cancelling a pending post keeps the previous recipe and the new finish',async({page})=>{
  await page.addInitScript(()=>{
    window.Worker=class extends Worker {
      postMessage(data,...rest) {
        if (data.settings?.posts && window.failReopen) {
          queueMicrotask(()=>this.onmessage?.({data:null}));return;
        }
        if (data.settings?.posts?.includes('.')) {window.heldPost=true;return;}
        super.postMessage(data,...rest);
      }
    };
  });
  await page.goto('/?message1=ECHO+ECHO&message2=QUIT+QUIT&font1=editorial&font2=editorial&smooth=true&base=true');
  await page.click('#edit');
  await button(page,'Preview post for part 2').click();await button(page,'Keep post').click();
  await expect(page.locator('.editor small')).toHaveText('Saved on this device');
  const posts=new URL(page.url()).searchParams.get('posts');
  await button(page,'Preview post for part 1').click();
  await page.waitForFunction(()=>window.heldPost);
  await page.getByText('Finish options',{exact:true}).click();await choose(page,'material','Satin');
  await page.locator('#print-check summary').click();
  await expect(page.locator('#export')).toBeEnabled();
  await expect(page.locator('.editor small')).toHaveText('Saved on this device');
  await page.goto('/');await page.click('#edit');await page.getByText('My projects',{exact:true}).click();
  await page.locator('.project-row').click();
  await expect(page).toHaveURL(/material=Satin/);
  expect(new URL(page.url()).searchParams.get('posts')).toBe(posts);
  await expect(page.locator('#print-floating')).toHaveText('1');
  await page.evaluate(()=>{window.failReopen=true;});
  await page.getByText('My projects',{exact:true}).click();await page.locator('.project-row').click();
  await expect(page.getByRole('alert')).toContainText('Could not shape');
  await expect(page.locator('#export')).toBeDisabled();
  await page.getByText('Finish options',{exact:true}).click();await choose(page,'material','Metal');
  await expect(page.locator('.editor small')).toHaveText('Saved on this device');
  await page.goto('/');await page.click('#edit');await page.getByText('My projects',{exact:true}).click();
  await page.locator('.project-row').click();
  await expect(page).toHaveURL(/material=Metal/);
  await expect(page.locator('#print-floating')).toHaveText('1');
});

test('a blank reading cannot save unvalidated posts',async({page})=>{
  await page.goto('/?smooth=true&message1=&message2=W&posts=v1-zzz-zzz_0');await page.click('#edit');
  await page.getByText('My projects',{exact:true}).click();
  await expect(button(page,'Save as new project')).toBeDisabled();
  await expect(page.locator('#share')).toBeDisabled();
  await button(page,'Remove unmatched posts').click();
  await expect(page.locator('.editor small')).toHaveText('Saved on this device');
  await expect(page).not.toHaveURL(/posts=/);
});

test('denied storage never reports a successful save or blocks export',async({page})=>{
  await page.addInitScript(()=>Object.defineProperty(window,'indexedDB',{get(){throw new DOMException('disabled','SecurityError');}}));
  await page.goto('/');await page.click('#edit');await page.fill('#message1','INK');
  await expect(page.locator('.editor small')).toContainText('Could not save locally');
  expect((await download(page,'#export')).length).toBeGreaterThan(134);
});
