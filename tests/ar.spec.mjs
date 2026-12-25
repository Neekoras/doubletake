import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';

const design = '/?message1=YES&message2=NO&base=true&target=0:60';

async function openEditor(page) {
  await page.goto(design);
  await page.click('#edit');
  await expect(page.locator('#ar-download')).toBeEnabled();
}

test('unsupported camera AR can download the selected printed size locally', async ({page}) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'xr', {value: undefined}));
  await openEditor(page);
  const section = page.getByRole('region', {name: 'Actual-size preview'});
  await expect(section).toContainText('Camera AR is unavailable here.');
  await expect(page.locator('#ar-start')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);

  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#ar-download').click()]);
  const bytes = await readFile(await download.path());
  const json = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString());
  const {min, max} = json.accessors[0];
  expect(download.suggestedFilename()).toBe('doubletake-actual-size.glb');
  expect(bytes.subarray(0, 4).toString()).toBe('glTF');
  expect(max[0] - min[0]).toBeCloseTo(0.06, 6);
  expect(min[1]).toBe(0);
});

test('native session filters walls, places an upright sculpture, and releases resources', async ({page, browserName}) => {
  test.skip(browserName !== 'chromium', 'Synthetic XR uses Chromium WebGL2');
  await page.addInitScript(() => {
    const glProto = WebGL2RenderingContext.prototype;
    const draw = glProto.drawArrays;
    const deleteBuffer = glProto.deleteBuffer;
    const session = new EventTarget();
    const xr = window.tabletopTest = {session, draws: [], canceled: 0, ended: 0, deletedBuffers: 0};
    Object.defineProperty(navigator, 'xr', {value: {
      isSessionSupported: async mode => mode === 'immersive-ar',
      async requestSession(mode, options) {
        xr.mode = mode;
        xr.features = options.requiredFeatures;
        xr.overlay = options.domOverlay.root;
        if (xr.deny) throw new DOMException('Denied', 'NotAllowedError');
        return session;
      },
    }});
    session.domOverlayState = {type: 'screen'};
    session.updateRenderState = () => {};
    session.requestReferenceSpace = async type => type;
    session.requestHitTestSource = async options => {
      xr.hitOptions = options;
      return {cancel() {
        if (xr.browserEnded) throw new DOMException('Already canceled', 'InvalidStateError');
        xr.canceled++;
      }};
    };
    session.requestAnimationFrame = callback => { xr.frame = callback; return 1; };
    session.cancelAnimationFrame = () => { xr.frame = null; };
    session.end = async () => { xr.ended++; session.dispatchEvent(new Event('end')); };
    glProto.makeXRCompatible = async () => {};
    glProto.deleteBuffer = function(buffer) {
      if (this === xr.gl) xr.deletedBuffers++;
      return deleteBuffer.call(this, buffer);
    };
    glProto.drawArrays = function(mode, start, count) {
      if (this === xr.gl) {
        const program = this.getParameter(this.CURRENT_PROGRAM);
        const placement = Array.from(this.getUniform(program, this.getUniformLocation(program, 'placement')));
        xr.draws.push({start, count, placement});
      }
      return draw.call(this, mode, start, count);
    };
    window.XRWebGLLayer = class {
      constructor(_session, gl) { xr.gl = gl; this.framebuffer = null; }
      getViewport() { return {x: 0, y: 0, width: 300, height: 150}; }
    };
    const identity = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    const wall = new Float32Array([1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, -.4, -.2, 1]);
    const table = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -.2, -.3, -.5, 1]);
    xr.step = (hit = null) => xr.frame(0, {
      getViewerPose: () => ({
        transform: {position: {x: 0, y: 0, z: 0}},
        views: [{transform: {inverse: {matrix: identity}}, projectionMatrix: identity}],
      }),
      getHitTestResults: () => (hit === 'table' ? [wall, table] : hit === 'wall' ? [wall] : [])
        .map(matrix => ({getPose: () => ({transform: {matrix}})})),
    });
  });
  await openEditor(page);
  const exit = page.locator('#ar-exit');
  await page.evaluate(() => { window.tabletopTest.deny = true; });
  await page.locator('#ar-start').click();
  await expect(page.getByRole('region', {name: 'Actual-size preview'})).toContainText('Camera AR was denied.');
  await expect(page.locator('#ar-download')).toBeEnabled();
  await page.evaluate(() => { window.tabletopTest.deny = false; });
  await page.locator('#ar-start').click();
  await expect(exit).toBeVisible();
  expect(await page.evaluate(() => {
    const xr = window.tabletopTest;
    xr.step('wall');
    xr.session.dispatchEvent(new Event('select'));
    return {mode: xr.mode, overlay: xr.overlay.isConnected, features: xr.features, hitOptions: xr.hitOptions, draws: xr.draws};
  })).toEqual({mode: 'immersive-ar', overlay: true, features: ['local', 'hit-test'], hitOptions: {space: 'viewer', entityTypes: ['plane']}, draws: []});

  const draws = await page.evaluate(() => {
    const xr = window.tabletopTest;
    xr.step('table');
    xr.session.dispatchEvent(new Event('select'));
    xr.step();
    return xr.draws;
  });
  expect(draws).toHaveLength(2);
  expect(draws[0].start).toBeGreaterThan(0);
  expect(draws[1].start).toBe(0);
  expect(draws[1].count).toBe(draws[0].start);
  expect(draws[1].placement.slice(4, 8)).toEqual([0, 1, 0, 0]);
  expect(draws[1].placement[8]).toBeCloseTo(0.2 / Math.hypot(0.2, 0.5));
  expect(draws[1].placement[12]).toBeCloseTo(-0.2);
  expect(draws[1].placement[13]).toBeCloseTo(-0.3);
  expect(draws[1].placement[14]).toBeCloseTo(-0.5);
  await expect(exit.locator('..')).toContainText('Walk around the sculpture');
  await exit.click();
  await expect(exit).toBeHidden();
  await expect(page.locator('#ar-start')).toBeEnabled();
  expect(await page.evaluate(() => {
    const {canceled, ended, deletedBuffers, frame} = window.tabletopTest;
    return {canceled, ended, deletedBuffers, frame};
  })).toEqual({canceled: 1, ended: 1, deletedBuffers: 1, frame: null});

  await page.locator('#ar-start').click();
  await expect(exit).toBeVisible();
  await page.evaluate(() => {
    const xr = window.tabletopTest;
    xr.browserEnded = true;
    xr.session.dispatchEvent(new Event('end'));
  });
  await expect(exit).toBeHidden();
  await expect(page.locator('#ar-start')).toBeEnabled();
  expect(await page.evaluate(() => window.tabletopTest.deletedBuffers)).toBe(2);
});
