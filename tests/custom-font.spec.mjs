import {test,expect} from '@playwright/test';
import {readArtwork} from '../site/artwork.mjs';

async function openFont(page,index=1) {
  await page.click(`#font${index}`);
  await page.getByRole('option',{name:'Upload font…'}).click();
  await expect(page.locator('#font-file')).toBeAttached();
}

test('local lettering is editable ink; links restore the shape without the file',async({page},info)=>{
  await page.goto('/');await page.click('#edit');
  const url=page.url();
  await openFont(page);
  const file=page.locator('#font-file');
  await file.setInputFiles({name:'invalid.ttf',mimeType:'font/ttf',buffer:Buffer.from('not a font')});
  await expect(page.getByText(/not a TrueType/)).toBeVisible();
  await expect(page.getByText('Edit as artwork')).toBeDisabled();
  await file.setInputFiles('site/fonts/newsreader-medium.ttf');
  await page.fill('#font-text','漢😀');
  await expect(page.getByText(/characters are missing/)).toBeVisible();
  await expect(page.getByText('Edit as artwork')).toBeDisabled();
  await page.fill('#font-text','Hi');
  const edit=page.getByRole('button',{name:'Edit as artwork'});
  await expect(edit).toBeEnabled();
  await page.locator('[role=dialog]').screenshot({path:info.outputPath('local-font.png'),scale:'css'});
  await edit.click();
  const canvas=page.locator('canvas[data-tool]');
  await expect(canvas).toBeVisible();
  expect(page.url()).toBe(url);
  await canvas.click();
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  await page.getByText('Use front',{exact:true}).click();
  await expect(page).toHaveURL(/artwork=1/);
  const shared=page.url();
  expect(shared).not.toMatch(/newsreader|\.ttf|message1=|Hi/);
  const [front,side]=readArtwork(new URL(shared).hash);
  expect(front.kind).toBe('draw');expect(side).toBeNull();
  await openFont(page,2);
  await expect(edit).toBeEnabled();
  await page.keyboard.press('Escape');
  await page.reload();await page.click('#edit');
  await page.getByRole('button',{name:'Edit Front silhouette'}).click();
  await expect(canvas).toBeVisible();
  await page.getByText('Use front',{exact:true}).click();
  expect(readArtwork(new URL(page.url()).hash)[0]).toEqual(front);
});

test('a same-frame edit cannot download the last finished GLB',async({page})=>{
  await page.goto('/');await page.click('#edit');
  await expect(page.locator('#ar-download')).toBeEnabled();
  const saved=await page.evaluate(()=>{
    let downloads=0;
    HTMLAnchorElement.prototype.click=()=>downloads++;
    const input=document.querySelector('#message1');
    input.value='';
    input.dispatchEvent(new Event('input',{bubbles:true}));
    document.querySelector('#ar-download').click();
    return downloads;
  });
  expect(saved).toBe(0);
  await expect(page.locator('#ar-download')).toBeDisabled();
});

test('a last-frame text edit discards a finished recording',async({page})=>{
  await page.addInitScript(()=>{
    if (!window.MediaRecorder) return;
    window.MediaRecorder=class extends MediaRecorder {
      constructor(...args) {
        super(...args);
        this.addEventListener('stop',()=>{
          const input=document.querySelector('#message1');
          input.value='';
          input.dispatchEvent(new Event('input',{bubbles:true}));
        });
      }
    };
  });
  await page.goto('/');await page.click('#edit');
  await page.click('#video-export summary');
  const start=page.locator('#download-video');
  test.skip(!await start.count(),'No encoder in this browser');
  const downloads=[];
  page.on('download',file=>downloads.push(file));
  await start.click();
  await expect(page.locator('#message1')).toHaveValue('',{timeout:25000});
  await expect(start).toBeDisabled();
  await expect(page.locator('#video-export progress')).toHaveCount(0);
  expect(downloads).toHaveLength(0);
});

test('late font resolution cannot switch a reading after cancellation',async({page})=>{
  await page.addInitScript(()=>{
    const load=FontFace.prototype.load;
    FontFace.prototype.load=function(){
      if (!this.family.startsWith('DoubletakeLocal')) return load.call(this);
      return new Promise(resolve=>{window.resumeFont=()=>resolve(load.call(this));});
    };
  });
  await page.goto('/');await page.click('#edit');await openFont(page);
  await page.locator('#font-file').setInputFiles('site/fonts/newsreader-medium.ttf');
  await page.waitForFunction(()=>!!window.resumeFont);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.fill('#message1','HELLO');
  await page.evaluate(()=>window.resumeFont());
  await openFont(page);
  await expect(page.getByText('Edit as artwork')).toBeDisabled();
  await expect(page.locator('#font-text')).toHaveValue('HELLO');
});
