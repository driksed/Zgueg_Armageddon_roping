import type { Vec2 } from "../core/math";
import { length, normalize } from "../core/math";
import type { BorderMode } from "../gameplay/GameSettings";

export interface RaycastHit {
  point: Vec2;
  solidPoint: Vec2;
  distance: number;
}

export interface CollisionResult {
  grounded: boolean;
  collided: boolean;
}

export class TerrainMask {
  readonly cells: Uint8Array;
  borderMode: BorderMode = "top-and-sides";

  constructor(
    readonly width: number,
    readonly height: number,
  ) {
    this.cells = new Uint8Array(width * height);
  }

  static fromRgba(
    width: number,
    height: number,
    pixels: Uint8ClampedArray,
  ): TerrainMask {
    if (pixels.length !== width * height * 4) {
      throw new Error("RGBA pixel data does not match the map dimensions");
    }

    const terrain = new TerrainMask(width, height);
    for (let pixel = 0; pixel < width * height; pixel += 1) {
      const offset = pixel * 4;
      const red = pixels[offset] ?? 0;
      const green = pixels[offset + 1] ?? 0;
      const blue = pixels[offset + 2] ?? 0;
      const alpha = pixels[offset + 3] ?? 0;
      const isBlack = red === 0 && green === 0 && blue === 0;

      if (alpha >= 128 && !isBlack) {
        terrain.cells[pixel] = 1;
      }
    }

    return terrain;
  }

  static createPrototypeMap(width: number, height: number): TerrainMask {
    const terrain = new TerrainMask(width, height);

    terrain.fillRect(0, 0, width, 23);
    terrain.fillRect(0, 0, 26, height);
    terrain.fillRect(width - 26, 0, 26, height);

    for (let x = 0; x < 405; x += 1) {
      const top = Math.round(501 + Math.sin(x * 0.045) * 3);
      terrain.fillRect(x, top, 1, height - top);
    }
    for (let x = 515; x < width; x += 1) {
      const top = Math.round(501 + Math.sin(x * 0.038) * 3);
      terrain.fillRect(x, top, 1, height - top);
    }

    terrain.fillPill(68, 260, 407, 18);
    terrain.fillPill(310, 535, 365, 18);
    terrain.fillPill(572, 740, 440, 18);
    terrain.fillPill(730, 918, 308, 18);

    terrain.fillPill(125, 408, 205, 16);
    terrain.fillPill(492, 805, 130, 16);
    terrain.fillPill(385, 615, 275, 13);

    terrain.fillCircle(46, 110, 34);
    terrain.fillCircle(width - 47, 184, 40);

    return terrain;
  }

  isSolid(x: number, y: number): boolean {
    const pixelX = Math.floor(x);
    const pixelY = Math.floor(y);

    if (pixelY >= this.height) {
      return this.borderMode === "full";
    }
    if (pixelY < 0 || pixelX < 0 || pixelX >= this.width) {
      return this.borderMode !== "none";
    }

    return this.cells[pixelY * this.width + pixelX] === 1;
  }

  setBorderMode(borderMode: BorderMode): void {
    this.borderMode = borderMode;
  }

  carveCircle(center: Vec2, radius: number): void {
    const radiusSquared = radius * radius;
    const startX = Math.max(0, Math.floor(center.x - radius));
    const endX = Math.min(this.width - 1, Math.ceil(center.x + radius));
    const startY = Math.max(0, Math.floor(center.y - radius));
    const endY = Math.min(this.height - 1, Math.ceil(center.y + radius));

    for (let y = startY; y <= endY; y += 1) {
      for (let x = startX; x <= endX; x += 1) {
        const deltaX = x - center.x;
        const deltaY = y - center.y;
        if (deltaX * deltaX + deltaY * deltaY <= radiusSquared) {
          this.cells[y * this.width + x] = 0;
        }
      }
    }
  }

  raycast(origin: Vec2, direction: Vec2, maxDistance: number): RaycastHit | null {
    const ray = normalize(direction);
    if (length(ray) === 0) {
      return null;
    }

    const increment = 0.75;
    let previous = { ...origin };

    for (let distance = 0; distance <= maxDistance; distance += increment) {
      const point = {
        x: origin.x + ray.x * distance,
        y: origin.y + ray.y * distance,
      };

      if (this.isSolid(point.x, point.y)) {
        return {
          point: previous,
          solidPoint: point,
          distance,
        };
      }

      previous = point;
    }

    return null;
  }

  resolveCircle(position: Vec2, velocity: Vec2, radius: number): CollisionResult {
    let grounded = false;
    let collided = false;

    for (let iteration = 0; iteration < Math.ceil(radius * 2); iteration += 1) {
      let contacts = 0;
      let normalX = 0;
      let normalY = 0;
      const sampleCount = 28;

      for (let sample = 0; sample < sampleCount; sample += 1) {
        const angle = (sample / sampleCount) * Math.PI * 2;
        const sampleX = position.x + Math.cos(angle) * radius;
        const sampleY = position.y + Math.sin(angle) * radius;

        if (!this.isSolid(sampleX, sampleY)) {
          continue;
        }

        const normal = this.getSurfaceNormal(sampleX, sampleY, position);
        normalX += normal.x;
        normalY += normal.y;
        contacts += 1;
      }

      if (this.isSolid(position.x, position.y)) {
        const normal = this.getSurfaceNormal(position.x, position.y, {
          x: position.x,
          y: position.y - 1,
        });
        normalX += normal.x;
        normalY += normal.y;
        contacts += 1;
      }

      if (contacts === 0) {
        break;
      }

      collided = true;
      let normal = normalize({ x: normalX, y: normalY });
      if (length(normal) === 0) {
        normal = { x: 0, y: -1 };
      }

      position.x += normal.x * 1.05;
      position.y += normal.y * 1.05;

      const inwardSpeed = velocity.x * normal.x + velocity.y * normal.y;
      if (inwardSpeed < 0) {
        velocity.x -= normal.x * inwardSpeed;
        velocity.y -= normal.y * inwardSpeed;
      }

      if (normal.y < -0.48) {
        grounded = true;
      }
    }

    if (
      this.isSolid(position.x - radius * 0.45, position.y + radius + 1.5) ||
      this.isSolid(position.x + radius * 0.45, position.y + radius + 1.5)
    ) {
      grounded = true;
    }

    return { grounded, collided };
  }

  findStandablePositions(radius: number, horizontalStep = 8): Vec2[] {
    const positions: Vec2[] = [];
    const margin = Math.ceil(radius + 4);

    for (let x = margin; x < this.width - margin; x += horizontalStep) {
      for (let surfaceY = margin * 2; surfaceY < this.height - 4; surfaceY += 1) {
        if (
          !this.isSolid(x, surfaceY) ||
          this.isSolid(x, surfaceY - 1)
        ) {
          continue;
        }

        const position = { x, y: surfaceY - radius - 1 };
        if (this.isCircleClear(position, radius)) {
          positions.push(position);
        }
      }
    }

    return positions;
  }

  private isCircleClear(position: Vec2, radius: number): boolean {
    const radiusSquared = radius * radius;
    const startX = Math.floor(position.x - radius);
    const endX = Math.ceil(position.x + radius);
    const startY = Math.floor(position.y - radius);
    const endY = Math.ceil(position.y + radius);

    for (let y = startY; y <= endY; y += 2) {
      for (let x = startX; x <= endX; x += 2) {
        const deltaX = x - position.x;
        const deltaY = y - position.y;
        if (
          deltaX * deltaX + deltaY * deltaY <= radiusSquared &&
          this.isSolid(x, y)
        ) {
          return false;
        }
      }
    }

    return true;
  }

  private getSurfaceNormal(x: number, y: number, center: Vec2): Vec2 {
    const spread = 2;
    const normal = normalize({
      x: Number(this.isSolid(x - spread, y)) - Number(this.isSolid(x + spread, y)),
      y: Number(this.isSolid(x, y - spread)) - Number(this.isSolid(x, y + spread)),
    });

    if (length(normal) > 0) {
      return normal;
    }

    return normalize({ x: center.x - x, y: center.y - y });
  }

  private fillRect(x: number, y: number, width: number, height: number): void {
    const startX = Math.max(0, Math.floor(x));
    const endX = Math.min(this.width, Math.ceil(x + width));
    const startY = Math.max(0, Math.floor(y));
    const endY = Math.min(this.height, Math.ceil(y + height));

    for (let pixelY = startY; pixelY < endY; pixelY += 1) {
      for (let pixelX = startX; pixelX < endX; pixelX += 1) {
        this.cells[pixelY * this.width + pixelX] = 1;
      }
    }
  }

  private fillCircle(centerX: number, centerY: number, radius: number): void {
    const radiusSquared = radius * radius;
    const startX = Math.max(0, Math.floor(centerX - radius));
    const endX = Math.min(this.width - 1, Math.ceil(centerX + radius));
    const startY = Math.max(0, Math.floor(centerY - radius));
    const endY = Math.min(this.height - 1, Math.ceil(centerY + radius));

    for (let y = startY; y <= endY; y += 1) {
      for (let x = startX; x <= endX; x += 1) {
        const deltaX = x - centerX;
        const deltaY = y - centerY;
        if (deltaX * deltaX + deltaY * deltaY <= radiusSquared) {
          this.cells[y * this.width + x] = 1;
        }
      }
    }
  }

  private fillPill(
    startX: number,
    endX: number,
    centerY: number,
    radius: number,
  ): void {
    this.fillRect(startX, centerY - radius, endX - startX, radius * 2);
    this.fillCircle(startX, centerY, radius);
    this.fillCircle(endX, centerY, radius);
  }
}
