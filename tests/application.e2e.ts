import { deflateSync } from "node:zlib";
import { expect, test } from "@playwright/test";

const crcTable = Array.from({ length: 256 }, (_, value) => {
  let crc = value;
  for (let bit = 0; bit < 8; bit += 1) {
    crc = (crc & 1) !== 0 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
  }
  return crc >>> 0;
});

const crc32 = (buffer: Buffer): number => {
  let crc = 0xffff_ffff;
  for (const byte of buffer) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 0xff]!;
  return (crc ^ 0xffff_ffff) >>> 0;
};

const pngChunk = (type: string, data: Buffer): Buffer => {
  const typeBuffer = Buffer.from(type, "ascii");
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])));
  return Buffer.concat([length, typeBuffer, data, checksum]);
};

const createTestMap = (): Buffer => {
  const width = 640;
  const height = 360;
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;

  const rows = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const row = y * (width * 4 + 1);
    rows[row] = 0;
    for (let x = 0; x < width; x += 1) {
      const pixel = row + 1 + x * 4;
      if (y >= 285 || (y >= 205 && y < 220 && x >= 70 && x <= 570)) {
        rows[pixel] = 135;
        rows[pixel + 1] = 75;
        rows[pixel + 2] = 170;
        rows[pixel + 3] = 255;
      }
    }
  }

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", header),
    pngChunk("IDAT", deflateSync(rows)),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
};

const clickCanvasPoint = async (
  page: import("@playwright/test").Page,
  x: number,
  y: number,
): Promise<void> => {
  const box = await page.locator("canvas").boundingBox();
  if (box === null) throw new Error("Canvas not found");
  await page.mouse.click(
    box.x + (x / 960) * box.width,
    box.y + (y / 540) * box.height,
  );
};

test("persists a map and navigates through game and pause", async ({ page }) => {
  await page.goto("/");
  const canvas = page.locator("canvas");
  await expect(canvas).toHaveAttribute("data-scene", "home");
  await expect(canvas).toHaveAttribute("data-build-version", "0.7.1");
  await expect(canvas).toHaveAttribute(
    "data-wmdb-roper-url",
    "https://www.wmdb.org/maps/?map[type]=roper",
  );
  await expect(canvas).toHaveAttribute("data-fullscreen-state", /windowed|unsupported/);
  if ((await canvas.getAttribute("data-fullscreen-supported")) === "true") {
    await clickCanvasPoint(page, 813, 94);
    await expect(canvas).toHaveAttribute("data-fullscreen-state", "fullscreen");
    await clickCanvasPoint(page, 813, 94);
    await expect(canvas).toHaveAttribute("data-fullscreen-state", "windowed");
  }

  await page.evaluate(() => {
    Object.defineProperty(window, "open", {
      configurable: true,
      value: (url: string | URL) => {
        document
          .querySelector("canvas")
          ?.setAttribute("data-last-window-open", String(url));
        return null;
      },
    });
  });
  await clickCanvasPoint(page, 760, 279);
  await expect(canvas).toHaveAttribute(
    "data-last-window-open",
    "https://www.wmdb.org/maps/?map[type]=roper",
  );

  await page.locator('input[data-home-map-input="true"]').setInputFiles({
    name: "test-roper.png",
    mimeType: "image/png",
    buffer: createTestMap(),
  });
  await expect(canvas).toHaveAttribute("data-map-count", "1");
  await expect(canvas).toHaveAttribute("data-selected-map", "test-roper");
  await expect(canvas).toHaveAttribute("data-thumbnail-count", "1");

  await page.reload();
  await expect(canvas).toHaveAttribute("data-scene", "home");
  await expect(canvas).toHaveAttribute("data-map-count", "1");
  await expect(canvas).toHaveAttribute("data-selected-map", "test-roper");
  await expect(canvas).toHaveAttribute("data-thumbnail-count", "1");
  await expect(canvas).toHaveAttribute("data-home-busy", "false");

  await page.keyboard.press("Enter");
  await expect(canvas).toHaveAttribute("data-scene", "game");
  await expect(canvas).toHaveAttribute("data-simulation-hz", "50");
  await page.waitForTimeout(250);
  await page.keyboard.press("p");
  await expect(canvas).toHaveAttribute("data-scene", "pause");
  const pausedTime = await canvas.getAttribute("data-time-remaining");
  await page.waitForTimeout(300);
  await expect(canvas).toHaveAttribute("data-time-remaining", pausedTime!);

  await page.keyboard.press("o");
  const options = page.locator(".options-overlay");
  await expect(options).toBeVisible();
  await options.locator('input[name="waterRise"]').fill("40");
  await options.locator('button[type="submit"]').click();
  await expect(options).toBeHidden();
  await expect(canvas).toHaveAttribute("data-water-rise", "40");

  await page.keyboard.press("Escape");
  await expect(canvas).toHaveAttribute("data-scene", "game");

  await page.waitForTimeout(250);
  await page.keyboard.press("p");
  await expect(canvas).toHaveAttribute("data-scene", "pause");
  await clickCanvasPoint(page, 480, 390);
  await expect(canvas).toHaveAttribute("data-scene", "home");
  await expect(canvas).toHaveAttribute("data-home-busy", "false");

  page.once("dialog", (dialog) => dialog.accept("terrain-renomme"));
  await clickCanvasPoint(page, 730, 371);
  await expect(canvas).toHaveAttribute("data-selected-map", "terrain-renomme");

  page.once("dialog", (dialog) => dialog.accept());
  await clickCanvasPoint(page, 850, 371);
  await expect(canvas).toHaveAttribute("data-map-count", "0");
  await expect(canvas).toHaveAttribute("data-selected-map", "Arène prototype");
  await page.reload();
  await expect(canvas).toHaveAttribute("data-map-count", "0");
});

test("keeps the home canvas inside a mobile viewport", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const canvas = page.locator("canvas");
  await expect(canvas).toHaveAttribute("data-scene", "home");
  const box = await canvas.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.y).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(390);
  expect(box!.y + box!.height).toBeLessThanOrEqual(844);
});

test("shows the four zgueg concepts in the browser", async ({ page }) => {
  await page.goto("/concepts/index.html");
  await expect(page.locator('[data-concept-gallery="true"]')).toBeVisible();
  await expect(page.locator("figure")).toHaveCount(4);
  await expect(page.locator("figure.selected")).toContainText("D. Gland trapu");
  await expect(page.locator("img")).toHaveCount(4);
  for (const image of await page.locator("img").all()) {
    await expect(image).toBeVisible();
    await expect(image).toHaveJSProperty("complete", true);
  }
});

test("starts a two-player duel and exposes the new tools", async ({ page }) => {
  await page.goto("/");
  const canvas = page.locator("canvas");
  await expect(canvas).toHaveAttribute("data-scene", "home");
  await clickCanvasPoint(page, 370, 180);
  await expect(canvas).toHaveAttribute("data-selected-mode", "roper-2p");

  await page.keyboard.press("Enter");
  await expect(canvas).toHaveAttribute("data-scene", "game");
  await expect(canvas).toHaveAttribute("data-mode", "roper-2p");
  await expect(canvas).toHaveAttribute("data-active-player", "1");
  await expect(canvas).toHaveAttribute("data-player-two-health", "200");
  await expect(canvas).toHaveAttribute("data-player-one-name", "JOUEUR 1");
  await expect(canvas).toHaveAttribute("data-player-two-name", "JOUEUR 2");
  await expect(canvas).toHaveAttribute("data-bazooka-ammo", "10");
  await expect(canvas).toHaveAttribute("data-grenade-ammo", "10");
  await expect(canvas).toHaveAttribute("data-rope-ammo", "infinity");
  await expect(canvas).toHaveAttribute("data-parachute-ammo", "infinity");
  await expect(canvas).toHaveAttribute("data-player-indicator-count", /1|2/);
  await expect(canvas).toHaveAttribute("data-turn-phase", "active", {
    timeout: 5_000,
  });

  await clickCanvasPoint(page, 550, 515);
  await expect(canvas).toHaveAttribute("data-selected-tool", "grenade");
  await page.keyboard.down("5");
  await page.waitForTimeout(80);
  await page.keyboard.up("5");
  await expect(canvas).toHaveAttribute("data-grenade-fuse", "5");
  await clickCanvasPoint(page, 696, 515);
  await expect(canvas).toHaveAttribute("data-selected-tool", "parachute");
  await expect(canvas).toHaveAttribute("data-parachute", "armed");

  await clickCanvasPoint(page, 410, 515);
  await expect(canvas).toHaveAttribute("data-selected-tool", "bazooka");
  await page.keyboard.down("Space");
  await page.waitForTimeout(80);
  await page.keyboard.up("Space");
  await expect(canvas).toHaveAttribute("data-bazooka-ammo", "9");
  await expect(canvas).toHaveAttribute("data-grenade-ammo", "10");

  await page.keyboard.press("r");
  await expect(canvas).toHaveAttribute("data-bazooka-ammo", "10");
  await expect(canvas).toHaveAttribute("data-grenade-ammo", "10");
});
