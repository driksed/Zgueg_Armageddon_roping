import {
  DEFAULT_SEED,
  PHYSICS,
} from "../config";
import {
  clamp,
  directionFromElevation,
  distanceSquared,
  dot,
  length,
  moveToward,
  normalize,
  subtract,
  type Vec2,
} from "../core/math";
import { Random } from "../core/Random";
import {
  DEFAULT_GAME_SETTINGS,
  normalizeGameSettings,
  type GameSettings,
} from "../gameplay/GameSettings";
import { evaluateRoperShot } from "../gameplay/rules";
import { TerrainMask } from "./TerrainMask";
import type {
  ExplosionState,
  InputFrame,
  PlayerState,
  ProjectileState,
  RopeState,
  SimulationEvent,
  SimulationLayout,
  Tool,
  TurnPhase,
} from "./types";

export const PROTOTYPE_LAYOUT: SimulationLayout = {
  playerSpawn: { x: 96, y: 373 },
  targetPosition: { x: 842, y: 274 },
  cratePositions: [
    { x: 402, y: 333 },
    { x: 651, y: 408 },
    { x: 215, y: 375 },
  ],
};

export class GameSimulation {
  readonly player: PlayerState = {
    position: { x: 96, y: 373 },
    velocity: { x: 0, y: 0 },
    radius: PHYSICS.playerRadius,
    facing: 1,
    grounded: false,
    health: 100,
  };

  readonly rope: RopeState = {
    attached: false,
    anchor: { x: 0, y: 0 },
    pivots: [],
    length: 0,
    aimElevation: 68,
  };

  readonly target = {
    position: { x: 842, y: 274 },
    radius: 13,
    hit: false,
  };

  readonly crate = {
    position: { x: 402, y: 333 },
    radius: 11,
    collected: false,
  };

  projectiles: ProjectileState[] = [];
  explosions: ExplosionState[] = [];
  selectedTool: Tool = "rope";
  phase: TurnPhase = "active";
  timeRemaining = DEFAULT_GAME_SETTINGS.turnDuration;
  retreatRemaining = 0;
  wind = 0;
  bazookaAimElevation = 34;
  charge = 0;
  message = "Récupère la caisse, puis touche la cible depuis la corde.";

  private readonly seed: number;
  private events: SimulationEvent[] = [];
  private chargingSource: "ground" | null = null;
  private attackUsed = false;
  private shotFinished = false;
  private shotHitLegal = false;
  private shotOutcome: {
    phase: "success" | "failure";
    message: string;
  } | null = null;
  private pivotAges: number[] = [];

  constructor(
    readonly terrain: TerrainMask,
    seed = DEFAULT_SEED,
    private readonly layout: SimulationLayout = PROTOTYPE_LAYOUT,
    settings: GameSettings = DEFAULT_GAME_SETTINGS,
  ) {
    this.seed = seed;
    this.settings = normalizeGameSettings(settings);
    this.terrain.setBorderMode(this.settings.borderMode);
    this.restart(false);
  }

  readonly settings: GameSettings;

  restart(emitEvent = true): void {
    const random = new Random(this.seed);
    const cratePosition = random.pick(this.layout.cratePositions);

    this.player.position = { ...this.layout.playerSpawn };
    this.player.velocity = { x: 0, y: 0 };
    this.player.facing = 1;
    this.player.grounded = false;
    this.player.health = 100;

    this.rope.attached = false;
    this.rope.anchor = { x: 0, y: 0 };
    this.rope.pivots = [];
    this.rope.length = 0;
    this.rope.aimElevation = 68;

    this.target.position = { ...this.layout.targetPosition };
    this.target.hit = false;
    this.crate.position = { ...cratePosition };
    this.crate.collected = false;
    this.projectiles = [];
    this.explosions = [];
    this.selectedTool = "rope";
    this.phase = "active";
    this.timeRemaining = this.settings.turnDuration;
    this.retreatRemaining = 0;
    this.wind = this.createWind(random);
    this.bazookaAimElevation = 34;
    this.charge = 0;
    this.message = "Récupère la caisse, puis touche la cible depuis la corde.";
    this.chargingSource = null;
    this.attackUsed = false;
    this.shotFinished = false;
    this.shotHitLegal = false;
    this.shotOutcome = null;
    this.pivotAges = [];
    this.events = emitEvent ? [{ type: "restart" }] : [];
  }

  step(delta: number, input: InputFrame): void {
    this.updateExplosions(delta);

    if (input.restartPressed) {
      this.restart();
      return;
    }

    if (this.phase === "success" || this.phase === "failure") {
      return;
    }

    if (this.phase === "active" || this.phase === "retreat") {
      this.processToolSelection(input);
      this.processAimAndRopeLength(delta, input);
      this.processActions(delta, input);
      if (this.phase === "active") {
        this.timeRemaining = Math.max(0, this.timeRemaining - delta);
      } else {
        this.retreatRemaining = Math.max(0, this.retreatRemaining - delta);
      }
    }

    this.updatePlayer(
      delta,
      this.phase === "active" || this.phase === "retreat" ? input : null,
    );
    this.collectCrateIfNeeded();
    this.updateProjectiles(delta);
    this.checkPlayerDeath();

    if (this.shotFinished) {
      this.resolveShot();
      this.shotFinished = false;
    }

    if (this.phase === "active" && this.timeRemaining <= 0) {
      this.chargingSource = null;
      this.charge = 0;
      this.finish("failure", "Temps écoulé.");
    }

    if (
      this.phase === "retreat" &&
      this.retreatRemaining <= 0 &&
      this.projectiles.length === 0 &&
      this.shotOutcome !== null
    ) {
      this.finish(this.shotOutcome.phase, this.shotOutcome.message);
    }
  }

  drainEvents(): SimulationEvent[] {
    const drained = this.events;
    this.events = [];
    return drained;
  }

  getAimDirection(tool: Tool = this.selectedTool): Vec2 {
    const elevation =
      tool === "rope" ? this.rope.aimElevation : this.bazookaAimElevation;
    return directionFromElevation(this.player.facing, elevation);
  }

  get chargeRatio(): number {
    return clamp(this.charge / PHYSICS.projectileChargeTime, 0, 1);
  }

  get waterSurface(): number {
    return this.terrain.height - this.settings.waterRise;
  }

  get ropeFixedLength(): number {
    const points = [this.rope.anchor, ...this.rope.pivots];
    let total = 0;
    for (let index = 1; index < points.length; index += 1) {
      total += length(subtract(points[index]!, points[index - 1]!));
    }
    return total;
  }

  private createWind(random: Random): number {
    const wind = random.range(
      -PHYSICS.windMaxAcceleration,
      PHYSICS.windMaxAcceleration,
    );
    if (Math.abs(wind) >= 22) {
      return wind;
    }

    return wind < 0 ? -22 : 22;
  }

  private processToolSelection(input: InputFrame): void {
    if (input.selectRopePressed) {
      this.selectedTool = "rope";
      this.cancelCharge();
    }
    if (input.selectBazookaPressed) {
      this.selectedTool = "bazooka";
      this.cancelCharge();
    }
  }

  private processAimAndRopeLength(delta: number, input: InputFrame): void {
    const vertical = Number(input.up) - Number(input.down);
    const horizontal = Number(input.right) - Number(input.left);

    if (horizontal !== 0) {
      this.player.facing = horizontal > 0 ? 1 : -1;
    }

    if (this.rope.attached) {
      const minimumLength = Math.min(
        PHYSICS.ropeMaxLength,
        Math.max(PHYSICS.ropeMinLength, this.ropeFixedLength + 6),
      );
      this.rope.length = clamp(
        this.rope.length - vertical * PHYSICS.ropeLengthSpeed * delta,
        minimumLength,
        PHYSICS.ropeMaxLength,
      );
      return;
    }

    if (this.selectedTool === "rope") {
      this.rope.aimElevation = clamp(
        this.rope.aimElevation + vertical * 75 * delta,
        8,
        88,
      );
    } else {
      this.bazookaAimElevation = clamp(
        this.bazookaAimElevation + vertical * 72 * delta,
        5,
        88,
      );
    }
  }

  private processActions(delta: number, input: InputFrame): void {
    const wasAttached = this.rope.attached;

    if (wasAttached && input.usePressed) {
      this.detachRope();
    } else if (
      !this.rope.attached &&
      this.selectedTool === "rope" &&
      input.usePressed
    ) {
      this.fireRope();
    }

    if (this.attackUsed || this.selectedTool !== "bazooka") {
      return;
    }

    if (!wasAttached && !this.rope.attached && input.usePressed) {
      this.chargingSource = "ground";
      this.charge = 0;
    }
    if (this.rope.attached && input.alternatePressed) {
      this.fireBazooka(true);
      return;
    }

    if (this.chargingSource !== null) {
      this.charge = Math.min(
        PHYSICS.projectileChargeTime,
        this.charge + delta,
      );
    }

    if (this.chargingSource === "ground" && input.useReleased) {
      this.fireBazooka(false);
    }
  }

  private fireRope(): void {
    const direction = this.getAimDirection("rope");
    const hit = this.terrain.raycast(
      this.player.position,
      direction,
      PHYSICS.ropeRange,
    );

    if (hit === null || hit.distance < PHYSICS.ropeMinLength) {
      this.message = "La corde n'a rien accroché.";
      return;
    }

    this.rope.attached = true;
    this.rope.anchor = { ...hit.point };
    this.rope.pivots = [];
    this.pivotAges = [];
    this.rope.length = clamp(
      hit.distance,
      PHYSICS.ropeMinLength,
      PHYSICS.ropeMaxLength,
    );
    this.message = "Corde accrochée.";
    this.events.push({ type: "rope-attached" });
  }

  private detachRope(): void {
    this.rope.attached = false;
    this.rope.pivots = [];
    this.pivotAges = [];
    this.cancelCharge();
    this.message = "Corde lâchée.";
    this.events.push({ type: "rope-detached" });
  }

  private fireBazooka(attachedAtFire: boolean): void {
    const rule = evaluateRoperShot(this.crate.collected, attachedAtFire);
    let position: Vec2;
    let velocity: Vec2;

    if (attachedAtFire) {
      position = {
        x: this.player.position.x,
        y: this.player.position.y + this.player.radius + PHYSICS.projectileRadius + 2,
      };
      velocity = { ...this.player.velocity };
    } else {
      const direction = this.getAimDirection("bazooka");
      const ratio = Math.max(0.12, this.chargeRatio);
      const speed =
        PHYSICS.projectileMinSpeed +
        (PHYSICS.projectileMaxSpeed - PHYSICS.projectileMinSpeed) * ratio;
      const offset = this.player.radius + 7;
      position = {
        x: this.player.position.x + direction.x * offset,
        y: this.player.position.y + direction.y * offset,
      };
      velocity = {
        x: this.player.velocity.x + direction.x * speed,
        y: this.player.velocity.y + direction.y * speed,
      };
    }

    this.projectiles.push({
      position,
      velocity,
      age: 0,
      legal: rule.legal,
      violations: [...rule.violations],
    });

    this.attackUsed = true;
    this.phase = "retreat";
    this.retreatRemaining = this.settings.retreatDuration;
    this.chargingSource = null;
    this.charge = 0;
    this.message = rule.legal
      ? "Repli ! L'obus suit ton mouvement."
      : `Violation : ${rule.violations.join(" + ")}`;
    this.events.push({
      type: "shot-fired",
      legal: rule.legal,
      violations: [...rule.violations],
    });
  }

  private cancelCharge(): void {
    this.chargingSource = null;
    this.charge = 0;
  }

  private updatePlayer(delta: number, input: InputFrame | null): void {
    const player = this.player;
    const horizontal = input
      ? Number(input.right) - Number(input.left)
      : 0;

    if (this.rope.attached) {
      if (horizontal !== 0) {
        const radial = normalize(
          subtract(player.position, this.getActiveRopeSupport()),
        );
        const desired = { x: horizontal, y: 0 };
        const radialAmount = dot(desired, radial);
        const tangent = normalize({
          x: desired.x - radial.x * radialAmount,
          y: desired.y - radial.y * radialAmount,
        });
        player.velocity.x += tangent.x * PHYSICS.ropeAcceleration * delta;
        player.velocity.y += tangent.y * PHYSICS.ropeAcceleration * delta;
      }

      const drag = Math.max(0, 1 - PHYSICS.ropeDrag * delta);
      player.velocity.x *= drag;
      player.velocity.y *= drag;
    } else if (player.grounded) {
      if (horizontal !== 0) {
        player.velocity.x = moveToward(
          player.velocity.x,
          horizontal * PHYSICS.groundMaxSpeed,
          PHYSICS.groundAcceleration * delta,
        );
      } else {
        player.velocity.x = moveToward(
          player.velocity.x,
          0,
          PHYSICS.groundFriction * delta,
        );
      }
    } else if (horizontal !== 0) {
      player.velocity.x += horizontal * PHYSICS.airControl * delta;
    }

    player.velocity.y = Math.min(
      PHYSICS.maxFallSpeed,
      player.velocity.y + PHYSICS.gravity * delta,
    );

    const speed = length(player.velocity);
    if (speed > PHYSICS.ropeMaxSpeed) {
      const factor = PHYSICS.ropeMaxSpeed / speed;
      player.velocity.x *= factor;
      player.velocity.y *= factor;
    }

    const travel = speed * delta;
    const substeps = Math.max(1, Math.ceil(travel / 3));
    const subDelta = delta / substeps;
    let grounded = false;

    for (let step = 0; step < substeps; step += 1) {
      player.position.x += player.velocity.x * subDelta;
      player.position.y += player.velocity.y * subDelta;

      if (this.rope.attached) {
        this.updateRopeContacts(subDelta);
        this.applyRopeConstraint();
      }

      const collision = this.terrain.resolveCircle(
        player.position,
        player.velocity,
        player.radius,
      );
      grounded ||= collision.grounded;

      if (this.rope.attached) {
        this.updateRopeContacts(subDelta);
        this.applyRopeConstraint();
      }
    }

    player.grounded = grounded;
  }

  private applyRopeConstraint(): void {
    const support = this.getActiveRopeSupport();
    const availableLength = Math.max(2, this.rope.length - this.ropeFixedLength);
    const offset = subtract(this.player.position, support);
    const distance = length(offset);
    if (distance <= availableLength || distance < 1e-6) {
      return;
    }

    const radial = { x: offset.x / distance, y: offset.y / distance };
    this.player.position.x = support.x + radial.x * availableLength;
    this.player.position.y = support.y + radial.y * availableLength;

    const outwardSpeed = dot(this.player.velocity, radial);
    if (outwardSpeed > 0) {
      this.player.velocity.x -= radial.x * outwardSpeed;
      this.player.velocity.y -= radial.y * outwardSpeed;
    }
  }

  private getActiveRopeSupport(): Vec2 {
    return this.rope.pivots[this.rope.pivots.length - 1] ?? this.rope.anchor;
  }

  private updateRopeContacts(delta: number): void {
    this.pivotAges = this.pivotAges.map((age) => age + delta);

    const support = this.getActiveRopeSupport();
    const toPlayer = subtract(this.player.position, support);
    const playerDistance = length(toPlayer);
    if (playerDistance > this.player.radius + 8 && this.rope.pivots.length < 24) {
      const direction = normalize(toPlayer);
      const origin = {
        x: support.x + direction.x * 2.5,
        y: support.y + direction.y * 2.5,
      };
      const hit = this.terrain.raycast(
        origin,
        direction,
        playerDistance - this.player.radius - 5,
      );

      if (
        hit !== null &&
        length(subtract(hit.point, support)) > 3 &&
        length(subtract(this.player.position, hit.point)) > this.player.radius + 3
      ) {
        this.rope.pivots.push({ ...hit.point });
        this.pivotAges.push(0);
        return;
      }
    }

    const lastIndex = this.rope.pivots.length - 1;
    if (lastIndex < 0 || (this.pivotAges[lastIndex] ?? 0) < 0.06) {
      return;
    }

    const previous = this.rope.pivots[lastIndex - 1] ?? this.rope.anchor;
    const direct = subtract(this.player.position, previous);
    const directDistance = length(direct);
    if (directDistance <= this.player.radius + 8) {
      return;
    }

    const direction = normalize(direct);
    const origin = {
      x: previous.x + direction.x * 3,
      y: previous.y + direction.y * 3,
    };
    const blockingHit = this.terrain.raycast(
      origin,
      direction,
      directDistance - this.player.radius - 6,
    );
    if (blockingHit === null) {
      this.rope.pivots.pop();
      this.pivotAges.pop();
    }
  }

  private collectCrateIfNeeded(): void {
    if (this.crate.collected || this.phase !== "active") {
      return;
    }

    const pickupRadius = this.player.radius + this.crate.radius + 4;
    if (
      distanceSquared(this.player.position, this.crate.position) <=
      pickupRadius * pickupRadius
    ) {
      this.crate.collected = true;
      this.message = "Caisse récupérée. Attaque depuis la corde !";
      this.events.push({ type: "crate-collected" });
    }
  }

  private updateProjectiles(delta: number): void {
    if (this.projectiles.length === 0) {
      return;
    }

    const survivors: ProjectileState[] = [];

    for (const projectile of this.projectiles) {
      const previous = { ...projectile.position };
      projectile.velocity.x += this.wind * delta;
      projectile.velocity.y += PHYSICS.projectileGravity * delta;
      const next = {
        x: previous.x + projectile.velocity.x * delta,
        y: previous.y + projectile.velocity.y * delta,
      };
      const movement = subtract(next, previous);
      const movementLength = length(movement);
      const terrainHit =
        movementLength > 0
          ? this.terrain.raycast(previous, movement, movementLength)
          : null;
      const targetHit = this.segmentCircleIntersection(
        previous,
        next,
        this.target.position,
        this.target.radius + PHYSICS.projectileRadius,
      );
      const terrainFraction = terrainHit
        ? terrainHit.distance / Math.max(movementLength, 1e-6)
        : Number.POSITIVE_INFINITY;
      const waterFraction = this.getWaterIntersection(previous, next);

      if (
        !this.target.hit &&
        targetHit !== null &&
        targetHit <= terrainFraction &&
        targetHit <= waterFraction
      ) {
        projectile.position = {
          x: previous.x + movement.x * targetHit,
          y: previous.y + movement.y * targetHit,
        };
        this.explode(projectile.position, projectile, true);
        this.shotFinished = true;
        continue;
      }

      if (waterFraction + 1e-4 < terrainFraction) {
        projectile.position = {
          x: previous.x + movement.x * waterFraction,
          y: this.waterSurface,
        };
        this.events.push({
          type: "splash",
          position: { ...projectile.position },
        });
        this.shotFinished = true;
        continue;
      }

      if (terrainHit !== null) {
        projectile.position = { ...terrainHit.point };
        this.explode(projectile.position, projectile, false);
        this.shotFinished = true;
        continue;
      }

      projectile.position = next;
      projectile.age += delta;

      if (
        projectile.age > 6 ||
        projectile.position.y > this.terrain.height + 80 ||
        projectile.position.x < -80 ||
        projectile.position.x > this.terrain.width + 80
      ) {
        this.shotFinished = true;
        continue;
      }

      survivors.push(projectile);
    }

    this.projectiles = survivors;
  }

  private explode(
    position: Vec2,
    projectile: ProjectileState,
    hitTarget: boolean,
  ): void {
    this.explosions.push({
      position: { ...position },
      age: 0,
      duration: 0.42,
    });
    this.events.push({
      type: "explosion",
      position: { ...position },
      radius: PHYSICS.explosionRadius,
      destructive: this.settings.destructibleTerrain,
    });

    if (this.settings.destructibleTerrain) {
      this.terrain.carveCircle(position, PHYSICS.explosionRadius);
    }

    if (hitTarget) {
      this.target.hit = true;
      this.shotHitLegal = projectile.legal;
      this.events.push({ type: "target-hit", legal: projectile.legal });
    }

    const offset = subtract(this.player.position, position);
    const playerDistance = length(offset);
    if (playerDistance >= PHYSICS.explosionRadius + this.player.radius) {
      return;
    }

    const force = clamp(1 - playerDistance / PHYSICS.explosionRadius, 0, 1);
    const direction =
      playerDistance < 1e-5 ? { x: 0, y: -1 } : normalize(offset);
    this.player.velocity.x += direction.x * PHYSICS.explosionImpulse * force;
    this.player.velocity.y += direction.y * PHYSICS.explosionImpulse * force;
    this.player.health = Math.max(
      0,
      this.player.health - Math.round(PHYSICS.explosionDamage * force),
    );
  }

  private updateExplosions(delta: number): void {
    for (const explosion of this.explosions) {
      explosion.age += delta;
    }
    this.explosions = this.explosions.filter(
      (explosion) => explosion.age < explosion.duration,
    );
  }

  private resolveShot(): void {
    if (this.player.health <= 0) {
      this.shotOutcome = {
        phase: "failure",
        message: "La cible est touchée, mais le zgueg n'a pas survécu.",
      };
      return;
    }

    if (this.target.hit && this.shotHitLegal) {
      this.shotOutcome = {
        phase: "success",
        message: "Caisse, corde, cible : tour validé !",
      };
      return;
    }

    this.shotOutcome = this.target.hit
      ? {
          phase: "failure",
          message: "Cible touchée, mais le tir enfreint les règles.",
        }
      : { phase: "failure", message: "Bazooka manqué. Recommence avec R." };

    if (this.retreatRemaining > 0) {
      this.message = `Repli : ${this.retreatRemaining.toFixed(1)} s`;
    }
  }

  private checkPlayerDeath(): void {
    const safetyMargin = Math.max(320, this.terrain.width * 0.15);
    const waterIsAccessible =
      this.settings.borderMode !== "full" || this.settings.waterRise > 0;
    const touchedWater =
      waterIsAccessible &&
      this.player.position.y + this.player.radius >= this.waterSurface;
    const escapedWorld =
      this.player.position.x < -safetyMargin ||
      this.player.position.x > this.terrain.width + safetyMargin ||
      this.player.position.y < -safetyMargin;

    if (!touchedWater && !escapedWorld && this.player.health > 0) {
      return;
    }

    this.player.health = 0;
    this.finish(
      "failure",
      touchedWater ? "Le zgueg s'est noyé." : "Le zgueg a quitté le niveau.",
    );
  }

  private getWaterIntersection(start: Vec2, end: Vec2): number {
    if (start.y >= this.waterSurface) {
      return 0;
    }
    if (end.y < this.waterSurface || end.y <= start.y) {
      return Number.POSITIVE_INFINITY;
    }

    return clamp(
      (this.waterSurface - start.y) / (end.y - start.y),
      0,
      1,
    );
  }

  private finish(
    phase: Extract<TurnPhase, "success" | "failure">,
    message: string,
  ): void {
    if (this.phase === "success" || this.phase === "failure") {
      return;
    }

    this.phase = phase;
    this.message = message;
    this.cancelCharge();
    this.events.push({ type: "result", phase });
  }

  private segmentCircleIntersection(
    start: Vec2,
    end: Vec2,
    center: Vec2,
    radius: number,
  ): number | null {
    const segment = subtract(end, start);
    const fromCenter = subtract(start, center);
    const a = dot(segment, segment);
    if (a < 1e-8) {
      return distanceSquared(start, center) <= radius * radius ? 0 : null;
    }

    const b = 2 * dot(fromCenter, segment);
    const c = dot(fromCenter, fromCenter) - radius * radius;
    const discriminant = b * b - 4 * a * c;
    if (discriminant < 0) {
      return null;
    }

    const root = Math.sqrt(discriminant);
    const first = (-b - root) / (2 * a);
    const second = (-b + root) / (2 * a);
    if (first >= 0 && first <= 1) {
      return first;
    }
    if (second >= 0 && second <= 1) {
      return second;
    }

    return null;
  }
}
