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
import { resolveBazookaMuzzleSpeed } from "../physics/BazookaCharge";
import { resolveExplosionDamage } from "../physics/ExplosionDamage";
import {
  classifyImpactSurface,
  resolveImpactDamage,
} from "../physics/ImpactDamage";
import {
  quantizeWaAcceleration,
  quantizeWaPosition,
  quantizeWaPositionVector,
  quantizeWaVelocity,
  quantizeWaVelocityVector,
} from "../physics/WaFixed";
import { WA_REFERENCE } from "../physics/WaReference";
import { TerrainMask } from "./TerrainMask";
import type {
  ExplosionState,
  InputFrame,
  PlayerState,
  ProjectileState,
  RopeState,
  SimulationEvent,
  SimulationLayout,
  TeamInventory,
  Tool,
  TurnPhase,
  Weapon,
} from "./types";

export const PROTOTYPE_LAYOUT: SimulationLayout = {
  mode: "training-roper",
  playerSpawns: [{ x: 96, y: 373 }],
  targetPosition: { x: 842, y: 274 },
  cratePositions: [
    { x: 402, y: 333 },
    { x: 651, y: 408 },
    { x: 215, y: 375 },
  ],
};

const createPlayerState = (id: 0 | 1, position: Vec2): PlayerState => ({
  id,
  name: `JOUEUR ${id + 1}`,
  position: { ...position },
  velocity: { x: 0, y: 0 },
  radius: PHYSICS.playerRadius,
  facing: id === 0 ? 1 : -1,
  grounded: false,
  health: PHYSICS.initialHealth,
  airAction: "none",
  rotation: 0,
  supportNormal: null,
  mobility: "airborne",
  slideCause: "none",
  lastImpactSpeed: 0,
  lastImpactNormal: null,
  lastImpactDamage: 0,
  parachuteArmed: false,
  parachuteDeployed: false,
  parachuteFallTime: 0,
});

const createTeamInventory = (): TeamInventory => ({
  bazooka: WA_REFERENCE.roperBazookaAmmo,
  grenade: WA_REFERENCE.roperGrenadeAmmo,
});

interface LowerBoundaryContact {
  fraction: number;
  kind: "frame" | "water";
  centerY: number;
}

interface ImpactEpisodeState {
  locked: boolean;
  quietTime: number;
}

export class GameSimulation {
  readonly players: PlayerState[] = [];
  readonly teamInventories: TeamInventory[] = [];
  activePlayerIndex: 0 | 1 = 0;
  turnNumber = 1;
  countdownRemaining = 0;
  winner: 0 | 1 | "draw" | null = null;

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
  grenadeFuse: 1 | 2 | 3 | 4 | 5 = 3;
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
  private backJumpTimeRemaining = 0;
  private backJumpDirection: -1 | 1 = -1;
  private currentSettings: GameSettings;
  private pendingExplosionSlide = false;
  private ropeRadialMotorSpeed = 0;
  private ropeChainElevation: number | null = null;
  private previousRopeAnchor: Vec2 | null = null;
  private random = new Random(DEFAULT_SEED);
  private impactEpisodes: ImpactEpisodeState[] = [];
  private explosionProjectionPending = [false, false];
  private explosionFallProtectionPending = [false, false];
  private settlingStableTime = 0;
  private settlingMessage = "";
  private ropeBounceBudget: number | null = null;
  private ropeBounceStrongArmed = true;
  private previousRopeSteerDirection: -1 | 0 | 1 = 0;

  constructor(
    readonly terrain: TerrainMask,
    seed = DEFAULT_SEED,
    private readonly layout: SimulationLayout = PROTOTYPE_LAYOUT,
    settings: GameSettings = DEFAULT_GAME_SETTINGS,
  ) {
    this.seed = seed;
    this.currentSettings = normalizeGameSettings(settings);
    this.terrain.setBorderMode(this.settings.borderMode);
    this.restart(false);
  }

  get settings(): GameSettings {
    return this.currentSettings;
  }

  get player(): PlayerState {
    return this.players[this.activePlayerIndex]!;
  }

  get mode(): SimulationLayout["mode"] {
    return this.layout.mode;
  }

  applySettings(settings: GameSettings): void {
    const previous = this.currentSettings;
    const next = normalizeGameSettings(settings);
    const previousScale = previous.motionSpeed / 100;
    const nextScale = next.motionSpeed / 100;
    const velocityRatio = nextScale / previousScale;

    if (this.phase === "active") {
      const elapsed = Math.max(0, previous.turnDuration - this.timeRemaining);
      this.timeRemaining = clamp(next.turnDuration - elapsed, 0, next.turnDuration);
    }
    if (this.phase === "retreat") {
      const elapsed = Math.max(
        0,
        previous.retreatDuration - this.retreatRemaining,
      );
      this.retreatRemaining = clamp(
        next.retreatDuration - elapsed,
        0,
        next.retreatDuration,
      );
    }

    if (previousScale !== nextScale) {
      for (const player of this.players) {
        player.velocity.x *= velocityRatio;
        player.velocity.y *= velocityRatio;
      }
      for (const projectile of this.projectiles) {
        projectile.velocity.x *= velocityRatio;
        projectile.velocity.y *= velocityRatio;
        projectile.age /= velocityRatio;
      }
      this.wind *= velocityRatio * velocityRatio;
    }

    this.currentSettings = next;
    this.terrain.setBorderMode(next.borderMode);
  }

  restart(emitEvent = true): void {
    this.random = new Random(this.seed);
    const cratePosition = this.random.pick(this.layout.cratePositions);
    this.players.length = 0;
    this.layout.playerSpawns.forEach((position, index) => {
      this.players.push(createPlayerState(index === 0 ? 0 : 1, position));
    });
    if (this.players.length === 0) {
      this.players.push(createPlayerState(0, PROTOTYPE_LAYOUT.playerSpawns[0]!));
    }
    if (this.players.length > 1) {
      this.players[0]!.facing =
        this.players[1]!.position.x >= this.players[0]!.position.x ? 1 : -1;
      this.players[1]!.facing = this.players[0]!.facing === 1 ? -1 : 1;
    }
    this.teamInventories.length = 0;
    this.players.forEach(() => this.teamInventories.push(createTeamInventory()));
    this.activePlayerIndex = 0;
    this.turnNumber = 1;
    this.winner = null;

    this.rope.attached = false;
    this.rope.anchor = { x: 0, y: 0 };
    this.rope.pivots = [];
    this.rope.length = 0;
    this.rope.aimElevation = 68;

    this.target.position = {
      ...(this.layout.targetPosition ?? this.layout.playerSpawns[0]!),
    };
    this.target.hit = false;
    this.crate.position = { ...cratePosition };
    this.crate.collected = false;
    this.projectiles = [];
    this.explosions = [];
    this.selectedTool = "rope";
    this.phase = this.mode === "roper-2p" ? "countdown" : "active";
    this.countdownRemaining =
      this.mode === "roper-2p" ? PHYSICS.turnCountdown : 0;
    this.timeRemaining = this.settings.turnDuration;
    this.retreatRemaining = 0;
    this.wind = this.createWind(this.random);
    this.bazookaAimElevation = 34;
    this.grenadeFuse = 3;
    this.charge = 0;
    this.message =
      this.mode === "roper-2p"
        ? "JOUEUR 1 PRÉPARE-TOI"
        : "Récupère la caisse, puis touche la cible depuis la corde.";
    this.chargingSource = null;
    this.attackUsed = false;
    this.shotFinished = false;
    this.shotHitLegal = false;
    this.shotOutcome = null;
    this.pivotAges = [];
    this.backJumpTimeRemaining = 0;
    this.backJumpDirection = -1;
    this.pendingExplosionSlide = false;
    this.ropeRadialMotorSpeed = 0;
    this.ropeChainElevation = null;
    this.previousRopeAnchor = null;
    this.impactEpisodes = this.players.map(() => ({
      locked: false,
      quietTime: 0,
    }));
    this.explosionProjectionPending = [false, false];
    this.explosionFallProtectionPending = [false, false];
    this.settlingStableTime = 0;
    this.settlingMessage = "";
    this.resetRopeBounceEnvelope();
    this.events = emitEvent ? [{ type: "restart" }] : [];
  }

  step(delta: number, input: InputFrame): void {
    this.runStep(delta, input);
    this.quantizePhysicsState();
  }

  private runStep(delta: number, input: InputFrame): void {
    this.ropeRadialMotorSpeed = 0;
    this.updateExplosions(delta);

    if (input.restartPressed) {
      this.restart();
      return;
    }

    if (this.phase === "success" || this.phase === "failure") {
      return;
    }

    if (this.phase === "countdown") {
      this.countdownRemaining = Math.max(0, this.countdownRemaining - delta);
      this.updatePlayer(delta, null);
      this.updateInactivePlayers(delta);
      this.checkPlayersDeath();
      if (this.countdownRemaining <= 0 && this.winner === null) {
        this.phase = "active";
        this.message = `JOUEUR ${this.activePlayerIndex + 1} — À TOI`;
        this.events.push({
          type: "turn-started",
          player: this.activePlayerIndex,
          turn: this.turnNumber,
        });
      }
      return;
    }

    if (this.phase === "settling") {
      this.updatePlayer(delta, null);
      this.updateInactivePlayers(delta);
      this.updateProjectiles(delta);
      this.checkPlayersDeath();
      if (this.shotFinished) {
        if (this.mode === "training-roper") this.resolveShot();
        this.shotFinished = false;
      }
      if (this.winner !== null || this.player.health <= 0) return;

      const stable =
        this.player.grounded &&
        this.player.mobility === "grounded" &&
        length(this.player.velocity) <=
          PHYSICS.slideStopSpeed * this.motionScale;
      this.settlingStableTime = stable
        ? this.settlingStableTime + delta
        : 0;
      if (
        this.settlingStableTime >= PHYSICS.impactSettleHoldTime &&
        this.projectiles.length === 0
      ) {
        if (this.mode === "roper-2p") {
          this.endTurn();
        } else if (this.shotOutcome !== null) {
          this.finish(this.shotOutcome.phase, this.shotOutcome.message);
        } else {
          this.finish("failure", this.settlingMessage);
        }
      }
      return;
    }

    if (this.phase === "active" || this.phase === "retreat") {
      this.updateRopeBounceRearm(input);
      this.backJumpTimeRemaining = Math.max(
        0,
        this.backJumpTimeRemaining - delta,
      );
      this.processToolSelection(input);
      this.processAimAndRopeLength(delta, input);
      const startedGrounded = this.player.grounded;
      this.processJumpActions(input);
      this.processActions(delta, input, startedGrounded);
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
    this.updateInactivePlayers(delta);
    this.collectCrateIfNeeded();
    this.updateProjectiles(delta);
    this.checkPlayersDeath();

    if (this.shotFinished) {
      if (this.mode === "training-roper") {
        this.resolveShot();
      }
      this.shotFinished = false;
    }

    if (this.phase === "active" && this.timeRemaining <= 0) {
      this.chargingSource = null;
      this.charge = 0;
      if (this.mode === "roper-2p") {
        this.endTurn();
      } else {
        this.finish("failure", "Temps écoulé.");
      }
    }

    if (
      this.phase === "retreat" &&
      this.retreatRemaining <= 0 &&
      this.projectiles.length === 0 &&
      (this.mode === "roper-2p" || this.shotOutcome !== null)
    ) {
      if (this.mode === "roper-2p") {
        this.endTurn();
      } else if (this.shotOutcome !== null) {
        this.finish(this.shotOutcome.phase, this.shotOutcome.message);
      }
    }
  }

  private quantizePhysicsState(): void {
    for (const player of this.players) {
      quantizeWaPositionVector(player.position);
      quantizeWaVelocityVector(player.velocity);
    }
    quantizeWaPositionVector(this.rope.anchor);
    this.rope.length = quantizeWaPosition(this.rope.length);
    for (const pivot of this.rope.pivots) quantizeWaPositionVector(pivot);
    for (const projectile of this.projectiles) {
      quantizeWaPositionVector(projectile.position);
      quantizeWaVelocityVector(projectile.velocity);
    }
    this.wind = quantizeWaAcceleration(this.wind);
    this.ropeRadialMotorSpeed = quantizeWaVelocity(
      this.ropeRadialMotorSpeed,
    );
  }

  drainEvents(): SimulationEvent[] {
    const drained = this.events;
    this.events = [];
    return drained;
  }

  getAimDirection(tool: Tool = this.selectedTool): Vec2 {
    const elevation =
      tool === "rope" || tool === "parachute"
        ? this.rope.aimElevation
        : this.bazookaAimElevation;
    return directionFromElevation(this.player.facing, elevation);
  }

  get ropeCommandsAvailable(): boolean {
    return this.selectedTool === "rope" || this.selectedTool === "parachute";
  }

  getWeaponAmmo(
    weapon: Weapon,
    teamIndex: number = this.activePlayerIndex,
  ): number {
    return this.teamInventories[teamIndex]?.[weapon] ?? 0;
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

  get ropeActualLength(): number {
    if (!this.rope.attached) {
      return 0;
    }
    return (
      this.ropeFixedLength +
      length(subtract(this.player.position, this.getActiveRopeSupport()))
    );
  }

  get ropeSlackLength(): number {
    return this.rope.attached
      ? Math.max(0, this.rope.length - this.ropeActualLength)
      : 0;
  }

  get ropeBounceEnergyBudget(): number | null {
    return this.ropeBounceBudget;
  }

  get isRopeStrongBounceArmed(): boolean {
    return this.ropeBounceStrongArmed;
  }

  get motionScale(): number {
    return this.settings.motionSpeed / 100;
  }

  get backflipWindowRemaining(): number {
    return this.backJumpTimeRemaining;
  }

  private get accelerationScale(): number {
    return this.motionScale * this.motionScale;
  }

  private createWind(random: Random): number {
    const wind = random.range(
      -PHYSICS.windMaxAcceleration,
      PHYSICS.windMaxAcceleration,
    ) * this.accelerationScale;
    const minimumWind = 22 * this.accelerationScale;
    if (Math.abs(wind) >= minimumWind) {
      return wind;
    }

    return wind < 0 ? -minimumWind : minimumWind;
  }

  private processToolSelection(input: InputFrame): void {
    if (input.selectToolPressed !== null) {
      this.selectedTool = input.selectToolPressed;
      this.cancelCharge();
      if (this.selectedTool === "parachute") {
        this.player.parachuteArmed = true;
      } else if (!this.player.parachuteDeployed) {
        this.player.parachuteArmed = false;
      }
    }
    if (
      this.selectedTool === "grenade" &&
      input.grenadeFusePressed !== null &&
      this.phase === "active" &&
      !this.attackUsed &&
      input.grenadeFusePressed !== this.grenadeFuse
    ) {
      this.grenadeFuse = input.grenadeFusePressed;
      this.events.push({
        type: "grenade-fuse-changed",
        fuse: this.grenadeFuse,
      });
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
        Math.max(
          PHYSICS.ropeMinLength,
          this.ropeFixedLength + PHYSICS.ropeActiveMinLength,
        ),
      );
      if (vertical !== 0 && delta > 0) {
        const actualLength = this.ropeActualLength;
        const nextLength = clamp(
          actualLength -
            vertical * PHYSICS.ropeLengthSpeed * this.motionScale * delta,
          minimumLength,
          PHYSICS.ropeMaxLength,
        );
        this.rope.length = nextLength;
        this.ropeRadialMotorSpeed = (nextLength - actualLength) / delta;
      }
      return;
    }

    if (this.ropeCommandsAvailable) {
      if (this.player.grounded) {
        this.resetRopeChain();
      }
      if (this.ropeChainElevation !== null) {
        this.rope.aimElevation = this.ropeChainElevation;
        return;
      }
      this.rope.aimElevation = clamp(
        this.rope.aimElevation + vertical * 75 * delta,
        8,
        88,
      );
    } else if (
      this.selectedTool === "bazooka" ||
      this.selectedTool === "grenade"
    ) {
      this.bazookaAimElevation = clamp(
        this.bazookaAimElevation + vertical * 72 * delta,
        5,
        88,
      );
    }
  }

  private updateRopeBounceRearm(input: InputFrame): void {
    const direction = (Number(input.right) - Number(input.left)) as -1 | 0 | 1;
    if (
      this.rope.attached &&
      direction !== 0 &&
      direction !== this.previousRopeSteerDirection
    ) {
      this.ropeBounceStrongArmed = true;
    }
    this.previousRopeSteerDirection = direction;
  }

  private processJumpActions(input: InputFrame): void {
    if (this.rope.attached) {
      return;
    }

    if (
      input.backJumpPressed &&
      this.player.airAction === "back-jump" &&
      this.backJumpTimeRemaining > 0 &&
      !this.player.grounded
    ) {
      this.player.airAction = "backflip";
      this.player.velocity.x =
        this.backJumpDirection * PHYSICS.backflipSpeed * this.motionScale;
      this.player.velocity.y = Math.min(
        this.player.velocity.y,
        -PHYSICS.backflipUpSpeed * this.motionScale,
      );
      this.backJumpTimeRemaining = 0;
      this.events.push({ type: "jump", style: "backflip" });
      return;
    }

    if (input.backJumpPressed && this.player.grounded) {
      this.backJumpDirection = this.player.facing === 1 ? -1 : 1;
      this.player.velocity.x =
        this.backJumpDirection * PHYSICS.backJumpSpeed * this.motionScale;
      this.player.velocity.y = -PHYSICS.backJumpUpSpeed * this.motionScale;
      this.player.grounded = false;
      this.player.supportNormal = null;
      this.player.mobility = "airborne";
      this.player.slideCause = "none";
      this.player.airAction = "back-jump";
      this.player.rotation = 0;
      this.backJumpTimeRemaining = PHYSICS.backflipWindow;
      this.cancelCharge();
      this.events.push({ type: "jump", style: "back-jump" });
      return;
    }

    if (input.alternatePressed && this.player.grounded) {
      this.player.velocity.x =
        this.player.facing * PHYSICS.jumpForwardSpeed * this.motionScale;
      this.player.velocity.y = -PHYSICS.jumpUpSpeed * this.motionScale;
      this.player.grounded = false;
      this.player.supportNormal = null;
      this.player.mobility = "airborne";
      this.player.slideCause = "none";
      this.player.airAction = "jump";
      this.player.rotation = 0;
      this.backJumpTimeRemaining = 0;
      this.cancelCharge();
      this.events.push({ type: "jump", style: "jump" });
    }
  }

  private processActions(
    delta: number,
    input: InputFrame,
    startedGrounded: boolean,
  ): void {
    const wasAttached = this.rope.attached;

    if (this.player.parachuteDeployed) {
      const firedRope =
        this.ropeCommandsAvailable &&
        ((input.usePressed &&
          this.fireRope(this.resolveForwardRopeFacing())) ||
          (input.alternatePressed &&
            this.previousRopeAnchor !== null &&
            this.fireRope(this.resolveBackwardRopeFacing())));
      if (firedRope) {
        this.retractParachuteForRope();
      } else if (input.usePressed && !this.ropeCommandsAvailable) {
        this.closeParachute();
      } else if (
        input.alternatePressed &&
        !this.attackUsed &&
        (this.selectedTool === "bazooka" || this.selectedTool === "grenade")
      ) {
        this.fireWeapon(this.selectedTool, true, false);
      }
      return;
    }

    if (wasAttached && input.usePressed) {
      this.detachRope();
    } else if (
      !this.rope.attached &&
      this.ropeCommandsAvailable &&
      input.usePressed
    ) {
      this.fireRope(this.resolveForwardRopeFacing());
    } else if (
      !this.rope.attached &&
      this.ropeCommandsAvailable &&
      input.alternatePressed &&
      !startedGrounded &&
      this.previousRopeAnchor !== null
    ) {
      this.fireRope(this.resolveBackwardRopeFacing());
    }

    if (
      this.attackUsed ||
      (this.selectedTool !== "bazooka" && this.selectedTool !== "grenade")
    ) {
      return;
    }

    if (
      !wasAttached &&
      !this.rope.attached &&
      input.usePressed &&
      this.getWeaponAmmo(this.selectedTool) > 0
    ) {
      this.chargingSource = "ground";
      this.charge = 0;
    }
    if (this.rope.attached && input.alternatePressed) {
      this.fireWeapon(this.selectedTool, true, true);
      return;
    }

    if (this.chargingSource !== null) {
      this.charge = Math.min(
        PHYSICS.projectileChargeTime,
        this.charge + delta,
      );
    }

    if (this.chargingSource === "ground" && input.useReleased) {
      this.fireWeapon(this.selectedTool, false, false);
    }
  }

  private fireRope(facing: -1 | 1 = this.player.facing): boolean {
    const elevation = this.ropeChainElevation ?? this.rope.aimElevation;
    const direction = directionFromElevation(facing, elevation);
    const hit = this.terrain.raycast(
      this.player.position,
      direction,
      PHYSICS.ropeRange,
    );

    if (hit === null || hit.distance < PHYSICS.ropeMinLength) {
      this.message = "La corde n'a rien accroché.";
      return false;
    }

    this.rope.attached = true;
    this.resetRopeBounceEnvelope();
    this.rope.anchor = { ...hit.point };
    this.previousRopeAnchor = { ...hit.point };
    this.ropeChainElevation ??= this.rope.aimElevation;
    this.rope.aimElevation = this.ropeChainElevation;
    this.rope.pivots = [];
    this.pivotAges = [];
    this.backJumpTimeRemaining = 0;
    this.player.airAction = "none";
    this.player.rotation = 0;
    this.rope.length = clamp(
      hit.distance,
      PHYSICS.ropeMinLength,
      PHYSICS.ropeMaxLength,
    );
    this.message = "Corde accrochée.";
    this.events.push({ type: "rope-attached" });
    return true;
  }

  private detachRope(): void {
    this.previousRopeAnchor = { ...this.rope.anchor };
    this.rope.attached = false;
    this.rope.pivots = [];
    this.pivotAges = [];
    this.cancelCharge();
    this.message = "Corde lâchée.";
    this.events.push({ type: "rope-detached" });
  }

  private resolveForwardRopeFacing(): -1 | 1 {
    if (this.previousRopeAnchor === null) {
      return this.player.facing;
    }
    if (Math.abs(this.player.velocity.x) > 1) {
      return this.player.velocity.x > 0 ? 1 : -1;
    }
    const away = this.player.position.x - this.previousRopeAnchor.x;
    return away === 0 ? this.player.facing : away > 0 ? 1 : -1;
  }

  private resolveBackwardRopeFacing(): -1 | 1 {
    if (this.previousRopeAnchor === null) {
      return this.player.facing === 1 ? -1 : 1;
    }
    const toward = this.previousRopeAnchor.x - this.player.position.x;
    if (toward !== 0) {
      return toward > 0 ? 1 : -1;
    }
    return this.resolveForwardRopeFacing() === 1 ? -1 : 1;
  }

  private resetRopeChain(): void {
    this.ropeChainElevation = null;
    this.previousRopeAnchor = null;
  }

  private resetRopeBounceEnvelope(): void {
    this.ropeBounceBudget = null;
    this.ropeBounceStrongArmed = true;
    this.previousRopeSteerDirection = 0;
  }

  private fireWeapon(
    weapon: Weapon,
    dropped: boolean,
    fromRope: boolean,
  ): void {
    const inventory = this.teamInventories[this.activePlayerIndex];
    if (inventory === undefined || inventory[weapon] <= 0) {
      this.cancelCharge();
      this.message = `Plus de munitions : ${weapon === "grenade" ? "grenade" : "bazooka"}.`;
      return;
    }

    if (weapon === "grenade") {
      this.fireGrenade(dropped, fromRope);
    } else {
      this.fireBazooka(dropped, fromRope);
    }
    inventory[weapon] -= 1;
  }

  private fireBazooka(dropped: boolean, fromRope: boolean): void {
    const rule = evaluateRoperShot(this.crate.collected, fromRope);
    let position: Vec2;
    let velocity: Vec2;

    if (dropped) {
      position = {
        x: this.player.position.x,
        y: this.player.position.y + this.player.radius + PHYSICS.projectileRadius + 2,
      };
      velocity = { ...this.player.velocity };
    } else {
      const direction = this.getAimDirection("bazooka");
      const speed = resolveBazookaMuzzleSpeed(
        this.chargeRatio,
        this.motionScale,
      );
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
      kind: "bazooka",
      sourcePlayer: this.activePlayerIndex,
      position,
      velocity,
      age: 0,
      legal: rule.legal,
      violations: [...rule.violations],
    });

    this.startRetreat(rule, "bazooka");
  }

  private fireGrenade(dropped: boolean, fromRope: boolean): void {
    const rule = evaluateRoperShot(this.crate.collected, fromRope);
    let position: Vec2;
    let velocity: Vec2;

    if (dropped) {
      position = {
        x: this.player.position.x,
        y: this.player.position.y + this.player.radius + PHYSICS.grenadeRadius + 2,
      };
      velocity = { ...this.player.velocity };
    } else {
      const direction = this.getAimDirection("grenade");
      const ratio = Math.max(0.12, this.chargeRatio);
      const speed =
        (PHYSICS.grenadeMinSpeed +
          (PHYSICS.grenadeMaxSpeed - PHYSICS.grenadeMinSpeed) * ratio) *
        this.motionScale;
      const offset = this.player.radius + PHYSICS.grenadeRadius + 3;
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
      kind: "grenade",
      sourcePlayer: this.activePlayerIndex,
      position,
      velocity,
      age: 0,
      fuseRemaining: this.grenadeFuse,
      bounceCount: 0,
      legal: rule.legal,
      violations: [...rule.violations],
    });

    this.startRetreat(rule, "grenade");
  }

  private startRetreat(
    rule: ReturnType<typeof evaluateRoperShot>,
    weapon: "bazooka" | "grenade",
  ): void {

    this.attackUsed = true;
    this.phase = "retreat";
    this.retreatRemaining = this.settings.retreatDuration;
    this.chargingSource = null;
    this.charge = 0;
    this.message = rule.legal
      ? `Repli ! ${weapon === "grenade" ? "La grenade" : "L'obus"} suit ton mouvement.`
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
    const wasGrounded = player.grounded;
    if (this.rope.attached) {
      this.pivotAges = this.pivotAges.map((age) => age + delta);
    }
    const horizontal = input
      ? Number(input.right) - Number(input.left)
      : 0;
    player.parachuteFallTime =
      !player.grounded && !this.rope.attached && player.velocity.y > 0
        ? player.parachuteFallTime + delta
        : 0;

    if (
      player.parachuteArmed &&
      !player.parachuteDeployed &&
      !player.grounded &&
      !this.rope.attached &&
      player.parachuteFallTime >= PHYSICS.parachuteAutoOpenDelay
    ) {
      player.parachuteDeployed = true;
      this.events.push({
        type: "parachute-opened",
        player: this.activePlayerIndex,
      });
    }

    if (this.rope.attached) {
      player.mobility = "roping";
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
        player.velocity.x +=
          tangent.x * PHYSICS.ropeAcceleration * this.accelerationScale * delta;
        player.velocity.y +=
          tangent.y * PHYSICS.ropeAcceleration * this.accelerationScale * delta;
      }

      const drag = Math.max(
        0,
        1 - PHYSICS.ropeDrag * this.motionScale * delta,
      );
      player.velocity.x *= drag;
      player.velocity.y *= drag;
      if (this.ropeRadialMotorSpeed !== 0) {
        const radial = normalize(
          subtract(player.position, this.getActiveRopeSupport()),
        );
        const radialSpeed = dot(player.velocity, radial);
        player.velocity.x +=
          radial.x * (this.ropeRadialMotorSpeed - radialSpeed);
        player.velocity.y +=
          radial.y * (this.ropeRadialMotorSpeed - radialSpeed);
      }
    } else if (player.parachuteDeployed) {
      player.mobility = "airborne";
      player.velocity.x +=
        horizontal *
        PHYSICS.parachuteHorizontalAcceleration *
        this.accelerationScale *
        delta;
      player.velocity.x *= Math.max(
        0,
        1 - PHYSICS.parachuteHorizontalDrag * this.motionScale * delta,
      );
    } else if (player.grounded && player.supportNormal !== null) {
      if (player.mobility === "sliding") {
        const tangent = this.supportTangent(player.supportNormal);
        let tangentSpeed = dot(player.velocity, tangent);
        tangentSpeed *= Math.pow(
          PHYSICS.terrainVelocityRetention50Hz,
          50 * this.motionScale * delta,
        );
        if (Math.abs(tangentSpeed) < PHYSICS.slideStopSpeed * this.motionScale) {
          tangentSpeed = 0;
          player.mobility = "grounded";
          player.slideCause = "none";
        }
        player.velocity.x = tangent.x * tangentSpeed;
        player.velocity.y = tangent.y * tangentSpeed;
      } else if (horizontal !== 0) {
        player.velocity.x = moveToward(
          player.velocity.x,
          horizontal * PHYSICS.groundMaxSpeed * this.motionScale,
          PHYSICS.groundAcceleration * this.accelerationScale * delta,
        );
        player.velocity.y = 0;
      } else {
        player.velocity.x = moveToward(
          player.velocity.x,
          0,
          PHYSICS.groundFriction * this.accelerationScale * delta,
        );
        player.velocity.y = 0;
      }
    } else if (horizontal !== 0) {
      player.velocity.x +=
        horizontal * PHYSICS.airControl * this.accelerationScale * delta;
    }

    if (player.parachuteDeployed) {
      player.velocity.y = Math.min(
        PHYSICS.parachuteMaxFallSpeed * this.motionScale,
        player.velocity.y +
          PHYSICS.gravity *
            PHYSICS.parachuteGravityScale *
            this.accelerationScale *
            delta,
      );
    } else if (
      !player.grounded ||
      player.mobility === "sliding" ||
      this.rope.attached
    ) {
      player.velocity.y = Math.min(
        PHYSICS.maxFallSpeed * this.motionScale,
        player.velocity.y + PHYSICS.gravity * this.accelerationScale * delta,
      );
    }

    const speed = length(player.velocity);
    const maximumSpeed =
      (this.rope.attached ? PHYSICS.ropeMaxSpeed : PHYSICS.wormMaxSpeed) *
      this.motionScale;
    if (speed > maximumSpeed) {
      const factor = maximumSpeed / speed;
      player.velocity.x *= factor;
      player.velocity.y *= factor;
    }

    const travel = speed * delta;
    const substeps = Math.max(1, Math.ceil(travel / 3));
    const subDelta = delta / substeps;
    let supportNormal: Vec2 | null = null;
    let impactSpeed = 0;
    let impactNormal: Vec2 | null = null;
    let fallImpactSpeed = 0;
    let fallImpactNormal: Vec2 | null = null;
    let ropeBounceConsumed = false;
    const rasterWalking =
      !this.rope.attached &&
      player.grounded &&
      player.mobility === "grounded";

    for (let step = 0; step < substeps; step += 1) {
      if (rasterWalking) {
        const walk = this.terrain.moveWormAlongTerrain(
          player.position,
          player.velocity.x * subDelta,
        );
        if (!walk.moved && player.velocity.x !== 0) player.velocity.x = 0;
        player.grounded = walk.grounded;
      } else {
        player.position.x += player.velocity.x * subDelta;
        player.position.y += player.velocity.y * subDelta;
      }

      if (this.rope.attached) {
        this.updateRopeContacts();
        this.applyRopeConstraint();
      }

      let bounceIncomingVelocity = { ...player.velocity };
      const collision = this.terrain.resolveWorm(
        player.position,
        player.velocity,
      );
      supportNormal = collision.supportNormal;
      if (collision.impactSpeed > impactSpeed) {
        impactSpeed = collision.impactSpeed;
        impactNormal = collision.impactNormal;
      }
      if (
        collision.impactNormal !== null &&
        classifyImpactSurface(collision.impactNormal) === "landing" &&
        bounceIncomingVelocity.y > fallImpactSpeed
      ) {
        fallImpactSpeed = bounceIncomingVelocity.y;
        fallImpactNormal = collision.impactNormal;
      }
      let bounceSpeed = collision.impactSpeed;
      let bounceNormal = collision.impactNormal;

      if (this.rope.attached) {
        this.updateRopeContacts();
        this.applyRopeConstraint();
        const finalIncomingVelocity = { ...player.velocity };
        const finalCollision = this.terrain.resolveWorm(
          player.position,
          player.velocity,
        );
        supportNormal = finalCollision.supportNormal;
        if (finalCollision.impactSpeed > impactSpeed) {
          impactSpeed = finalCollision.impactSpeed;
          impactNormal = finalCollision.impactNormal;
        }
        if (
          finalCollision.impactNormal !== null &&
          classifyImpactSurface(finalCollision.impactNormal) === "landing" &&
          finalIncomingVelocity.y > fallImpactSpeed
        ) {
          fallImpactSpeed = finalIncomingVelocity.y;
          fallImpactNormal = finalCollision.impactNormal;
        }
        if (finalCollision.impactSpeed > bounceSpeed) {
          bounceSpeed = finalCollision.impactSpeed;
          bounceNormal = finalCollision.impactNormal;
          bounceIncomingVelocity = finalIncomingVelocity;
        }
        this.applyRopeConstraint();
      }

      if (
        this.rope.attached &&
        bounceNormal !== null &&
        bounceSpeed >= PHYSICS.ropeBounceMinImpactSpeed * this.motionScale &&
        !ropeBounceConsumed
      ) {
        const incomingSpeed = length(bounceIncomingVelocity);
        const strong = this.ropeBounceStrongArmed;
        const amplifiedSpeed =
          incomingSpeed * PHYSICS.ropeTerrainRestitution;
        const outgoingTarget =
          strong || this.ropeBounceBudget === null
            ? amplifiedSpeed
            : Math.min(amplifiedSpeed, this.ropeBounceBudget);
        const restitution = outgoingTarget / incomingSpeed;
        player.velocity.x =
          -bounceIncomingVelocity.x * restitution;
        player.velocity.y =
          -bounceIncomingVelocity.y * restitution;
        this.applyRopeVelocityConstraint();
        const outgoingSpeed = length(player.velocity);
        this.ropeBounceStrongArmed = false;
        this.ropeBounceBudget =
          outgoingSpeed * PHYSICS.ropeRepeatedBounceBudgetMultiplier;
        ropeBounceConsumed = true;
        this.events.push({
          type: "rope-bounced",
          position: { ...player.position },
          normal: { ...bounceNormal },
          speed: incomingSpeed,
          outgoingSpeed,
          strong,
        });
      }
    }

    player.lastImpactSpeed = impactSpeed;
    player.lastImpactNormal = impactNormal === null ? null : { ...impactNormal };
    player.supportNormal = supportNormal;
    player.grounded = !this.rope.attached && supportNormal !== null;
    const impactSlide =
      impactSpeed >= PHYSICS.impactSlideSpeed * this.motionScale;

    if (this.rope.attached) {
      player.mobility = "roping";
    } else if (player.grounded) {
      if (impactSlide || this.pendingExplosionSlide) {
        player.mobility = "sliding";
        player.slideCause = this.pendingExplosionSlide ? "explosion" : "impact";
      } else if (player.mobility !== "sliding") {
        player.mobility = "grounded";
        player.slideCause = "none";
      }
      this.pendingExplosionSlide = false;
    } else {
      player.mobility = "airborne";
    }
    const impactDamage = this.processImpact(
      player,
      impactSpeed,
      impactNormal,
      fallImpactSpeed,
      fallImpactNormal,
      delta,
      this.rope.attached,
    );

    if (player.grounded) {
      if (player.parachuteDeployed) {
        this.closeParachute();
      }
      this.resetRopeChain();
      if (!wasGrounded && impactDamage === 0) {
        this.events.push({ type: "landed" });
      }
      player.airAction = "none";
      player.rotation = 0;
      player.parachuteFallTime = 0;
      this.backJumpTimeRemaining = 0;
    } else if (player.airAction === "backflip") {
      player.rotation +=
        this.backJumpDirection *
        PHYSICS.backflipAngularSpeed *
        this.motionScale *
        delta;
    } else if (player.airAction === "jump") {
      player.rotation = player.facing * 0.16;
    } else if (player.airAction === "back-jump") {
      player.rotation = -player.facing * 0.24;
    }
  }

  private closeParachute(): void {
    const wasActive =
      this.player.parachuteArmed || this.player.parachuteDeployed;
    this.player.parachuteArmed = false;
    this.player.parachuteDeployed = false;
    if (wasActive) {
      this.events.push({
        type: "parachute-closed",
        player: this.activePlayerIndex,
      });
    }
  }

  private retractParachuteForRope(): void {
    if (!this.player.parachuteDeployed) return;
    this.player.parachuteDeployed = false;
    this.events.push({
      type: "parachute-closed",
      player: this.activePlayerIndex,
    });
  }

  private updateInactivePlayers(delta: number): void {
    for (let index = 0; index < this.players.length; index += 1) {
      if (index === this.activePlayerIndex) continue;
      const player = this.players[index]!;
      if (player.health <= 0) continue;

      player.velocity.y = Math.min(
        PHYSICS.maxFallSpeed * this.motionScale,
        player.velocity.y + PHYSICS.gravity * this.accelerationScale * delta,
      );
      const speed = length(player.velocity);
      const substeps = Math.max(1, Math.ceil((speed * delta) / 3));
      const subDelta = delta / substeps;
      let supportNormal: Vec2 | null = null;
      let impactSpeed = 0;
      let impactNormal: Vec2 | null = null;
      let fallImpactSpeed = 0;
      let fallImpactNormal: Vec2 | null = null;
      for (let step = 0; step < substeps; step += 1) {
        player.position.x += player.velocity.x * subDelta;
        player.position.y += player.velocity.y * subDelta;
        const incomingVelocity = { ...player.velocity };
        const collision = this.terrain.resolveWorm(
          player.position,
          player.velocity,
        );
        supportNormal = collision.supportNormal;
        if (collision.impactSpeed > impactSpeed) {
          impactSpeed = collision.impactSpeed;
          impactNormal = collision.impactNormal;
        }
        if (
          collision.impactNormal !== null &&
          classifyImpactSurface(collision.impactNormal) === "landing" &&
          incomingVelocity.y > fallImpactSpeed
        ) {
          fallImpactSpeed = incomingVelocity.y;
          fallImpactNormal = collision.impactNormal;
        }
      }
      player.supportNormal = supportNormal;
      player.lastImpactSpeed = impactSpeed;
      player.lastImpactNormal = impactNormal === null ? null : { ...impactNormal };
      player.grounded = supportNormal !== null;
      player.mobility = player.grounded ? "grounded" : "airborne";
      this.processImpact(
        player,
        impactSpeed,
        impactNormal,
        fallImpactSpeed,
        fallImpactNormal,
        delta,
        false,
      );
      if (player.grounded) {
        player.velocity.x = moveToward(
          player.velocity.x,
          0,
          PHYSICS.groundFriction * this.accelerationScale * delta,
        );
        player.airAction = "none";
        player.rotation = 0;
      }
    }
  }

  private processImpact(
    player: PlayerState,
    impactSpeed: number,
    impactNormal: Vec2 | null,
    fallImpactSpeed: number,
    fallImpactNormal: Vec2 | null,
    delta: number,
    protectedByRope: boolean,
  ): number {
    const episode = this.impactEpisodes[player.id]!;
    const quiet =
      impactSpeed < PHYSICS.impactDamageSafeSpeed * this.motionScale * 0.25 &&
      length(player.velocity) <
        PHYSICS.impactDamageSafeSpeed * this.motionScale * 0.5;
    episode.quietTime = quiet ? episode.quietTime + delta : 0;
    if (episode.quietTime >= PHYSICS.impactDamageRearmTime) {
      episode.locked = false;
    }

    if (impactSpeed <= 0) return 0;
    const projectedByExplosion = this.explosionProjectionPending[player.id] ?? false;
    const fallProtection =
      this.explosionFallProtectionPending[player.id] ?? false;
    const surface =
      fallImpactNormal !== null
        ? "landing"
        : impactNormal === null
          ? null
          : classifyImpactSurface(impactNormal);
    if (projectedByExplosion && surface === "wall") {
      this.explosionFallProtectionPending[player.id] = false;
    }
    if (projectedByExplosion && surface === "landing") {
      this.explosionProjectionPending[player.id] = false;
      this.explosionFallProtectionPending[player.id] = false;
      if (fallProtection && !PHYSICS.explosionFallDamage) return 0;
    }
    if (
      fallImpactNormal === null ||
      protectedByRope ||
      episode.locked
    ) return 0;

    const result = resolveImpactDamage(
      fallImpactSpeed,
      fallImpactNormal,
      this.motionScale,
    );
    if (result.damage === 0) return 0;

    const damage = Math.min(player.health, result.damage);
    player.health -= damage;
    player.lastImpactDamage = damage;
    episode.locked = true;
    episode.quietTime = 0;
    this.events.push({
      type: "impact-damage",
      player: player.id,
      damage,
      speed: fallImpactSpeed,
      referenceSpeed: result.referenceSpeed,
      surface: result.surface,
      projectedByExplosion,
    });
    this.events.push({
      type: "health-damaged",
      player: player.id,
      damage,
      source: "fall",
    });
    if (
      player.id === this.activePlayerIndex &&
      (this.phase === "active" || this.phase === "retreat") &&
      player.health > 0
    ) {
      this.beginImpactSettlement(damage);
    }
    return damage;
  }

  private beginImpactSettlement(damage: number): void {
    this.phase = "settling";
    this.settlingStableTime = 0;
    this.settlingMessage = `Impact : -${damage} PV.`;
    this.message = `${this.settlingMessage} STABILISATION`;
    this.cancelCharge();
    if (this.player.parachuteArmed || this.player.parachuteDeployed) {
      this.closeParachute();
    }
  }

  private supportTangent(normal: Vec2): Vec2 {
    const tangent = normalize({ x: -normal.y, y: normal.x });
    return tangent.x < 0 ? { x: -tangent.x, y: -tangent.y } : tangent;
  }

  private applyRopeConstraint(): void {
    const support = this.getActiveRopeSupport();
    const availableLength = Math.max(
      PHYSICS.ropeActiveMinLength,
      this.rope.length - this.ropeFixedLength,
    );
    const offset = subtract(this.player.position, support);
    const distance = length(offset);
    if (distance < 1e-6) {
      return;
    }

    const radial = { x: offset.x / distance, y: offset.y / distance };
    this.player.position.x = support.x + radial.x * availableLength;
    this.player.position.y = support.y + radial.y * availableLength;

    this.applyRopeVelocityConstraint();
  }

  private applyRopeVelocityConstraint(): void {
    const support = this.getActiveRopeSupport();
    const offset = subtract(this.player.position, support);
    const distance = length(offset);
    if (distance < 1e-6) {
      return;
    }

    const radial = { x: offset.x / distance, y: offset.y / distance };
    const radialSpeed = dot(this.player.velocity, radial);
    const targetRadialSpeed = this.ropeRadialMotorSpeed;
    this.player.velocity.x += radial.x * (targetRadialSpeed - radialSpeed);
    this.player.velocity.y += radial.y * (targetRadialSpeed - radialSpeed);
  }

  private getActiveRopeSupport(): Vec2 {
    return this.rope.pivots[this.rope.pivots.length - 1] ?? this.rope.anchor;
  }

  private updateRopeContacts(): void {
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
      if (projectile.kind === "grenade") {
        projectile.fuseRemaining = Math.max(
          0,
          projectile.fuseRemaining - delta,
        );
        projectile.velocity.y +=
          PHYSICS.grenadeGravity * this.accelerationScale * delta;
        const speed = length(projectile.velocity);
        const substeps = Math.max(1, Math.ceil((speed * delta) / 2.5));
        const subDelta = delta / substeps;
        let resolvedAtBoundary = false;
        let bounced = false;

        for (let step = 0; step < substeps; step += 1) {
          const previous = { ...projectile.position };
          const next = {
            x: previous.x + projectile.velocity.x * subDelta,
            y: previous.y + projectile.velocity.y * subDelta,
          };
          const lowerBoundary = this.getLowerBoundaryContact(
            previous,
            next,
            PHYSICS.grenadeRadius,
          );
          if (lowerBoundary !== null) {
            projectile.position = {
              x:
                previous.x +
                (next.x - previous.x) * lowerBoundary.fraction,
              y: lowerBoundary.centerY,
            };
            if (lowerBoundary.kind === "frame") {
              this.explode(projectile.position, projectile);
            } else {
              this.events.push({
                type: "splash",
                position: { ...projectile.position },
              });
            }
            resolvedAtBoundary = true;
            break;
          }

          projectile.position = next;

          const incoming = { ...projectile.velocity };
          const collision = this.terrain.resolveCircle(
            projectile.position,
            projectile.velocity,
            PHYSICS.grenadeRadius,
          );
          if (collision.impactNormal !== null && collision.impactSpeed > 1) {
            const normal = collision.impactNormal;
            const inward = dot(incoming, normal);
            const tangent = {
              x: incoming.x - normal.x * inward,
              y: incoming.y - normal.y * inward,
            };
            projectile.velocity.x =
              tangent.x * PHYSICS.grenadeTangentRetention +
              normal.x * -inward * PHYSICS.grenadeRestitution;
            projectile.velocity.y =
              tangent.y * PHYSICS.grenadeTangentRetention +
              normal.y * -inward * PHYSICS.grenadeRestitution;
            projectile.bounceCount += 1;
            bounced = true;
          }
        }

        if (resolvedAtBoundary) {
          this.shotFinished = true;
          continue;
        }
        if (bounced) {
          this.events.push({ type: "grenade-bounced", speed });
        }
        projectile.age += delta;
        if (projectile.fuseRemaining <= 0) {
          this.explode(projectile.position, projectile);
          this.shotFinished = true;
          continue;
        }
        if (
          projectile.position.y > this.terrain.height + 80 ||
          projectile.position.x < -80 ||
          projectile.position.x > this.terrain.width + 80
        ) {
          this.shotFinished = true;
          continue;
        }
        survivors.push(projectile);
        continue;
      }

      const previous = { ...projectile.position };
      projectile.velocity.x += this.wind * delta;
      projectile.velocity.y +=
        PHYSICS.projectileGravity * this.accelerationScale * delta;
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
      const targetHit =
        this.mode === "training-roper" && !this.target.hit
          ? this.segmentCircleIntersection(
              previous,
              next,
              this.target.position,
              this.target.radius + PHYSICS.projectileRadius,
            )
          : null;
      let playerHit = Number.POSITIVE_INFINITY;
      for (const player of this.players) {
        if (
          player.health <= 0 ||
          (player.id === projectile.sourcePlayer && projectile.age < 0.08)
        ) {
          continue;
        }
        const hit = this.segmentCircleIntersection(
          previous,
          next,
          player.position,
          PHYSICS.wormCollisionRadius + PHYSICS.projectileRadius,
        );
        if (hit !== null) playerHit = Math.min(playerHit, hit);
      }
      const terrainFraction = terrainHit
        ? terrainHit.distance / Math.max(movementLength, 1e-6)
        : Number.POSITIVE_INFINITY;
      const lowerBoundary = this.getLowerBoundaryContact(
        previous,
        next,
        PHYSICS.projectileRadius,
      );
      const lowerBoundaryFraction =
        lowerBoundary?.fraction ?? Number.POSITIVE_INFINITY;

      if (
        !this.target.hit &&
        targetHit !== null &&
        targetHit <= terrainFraction &&
        targetHit <= playerHit &&
        targetHit <= lowerBoundaryFraction
      ) {
        projectile.position = {
          x: previous.x + movement.x * targetHit,
          y: previous.y + movement.y * targetHit,
        };
        this.explode(projectile.position, projectile);
        this.shotFinished = true;
        continue;
      }

      if (
        playerHit !== Number.POSITIVE_INFINITY &&
        playerHit <= terrainFraction &&
        playerHit <= lowerBoundaryFraction
      ) {
        projectile.position = {
          x: previous.x + movement.x * playerHit,
          y: previous.y + movement.y * playerHit,
        };
        this.explode(projectile.position, projectile);
        this.shotFinished = true;
        continue;
      }

      if (
        lowerBoundary !== null &&
        lowerBoundary.fraction <= terrainFraction
      ) {
        projectile.position = {
          x: previous.x + movement.x * lowerBoundary.fraction,
          y: lowerBoundary.centerY,
        };
        if (lowerBoundary.kind === "frame") {
          this.explode(projectile.position, projectile);
        } else {
          this.events.push({
            type: "splash",
            position: { ...projectile.position },
          });
        }
        this.shotFinished = true;
        continue;
      }

      if (terrainHit !== null) {
        projectile.position = { ...terrainHit.point };
        this.explode(projectile.position, projectile);
        this.shotFinished = true;
        continue;
      }

      projectile.position = next;
      projectile.age += delta;

      if (
        projectile.age > 6 / this.motionScale ||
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
  ): void {
    const radius =
      projectile.kind === "grenade"
        ? PHYSICS.grenadeExplosionRadius
        : PHYSICS.explosionRadius;
    const damage =
      projectile.kind === "grenade"
        ? PHYSICS.grenadeExplosionDamage
        : PHYSICS.explosionDamage;
    const craterRadius =
      projectile.kind === "grenade"
        ? PHYSICS.grenadeCraterRadius
        : PHYSICS.explosionCraterRadius;
    const impulse =
      projectile.kind === "grenade"
        ? PHYSICS.grenadeExplosionImpulse
        : PHYSICS.explosionImpulse;
    const projectileRadius =
      projectile.kind === "grenade"
        ? PHYSICS.grenadeRadius
        : PHYSICS.projectileRadius;
    this.explosions.push({
      source: projectile.kind,
      position: { ...position },
      radius,
      age: 0,
      duration: 0.42,
    });
    this.events.push({
      type: "explosion",
      position: { ...position },
      radius,
      craterRadius,
      destructive: this.settings.destructibleTerrain,
    });

    if (this.settings.destructibleTerrain) {
      this.terrain.carveCircle(position, craterRadius);
    }

    if (
      this.mode === "training-roper" &&
      !this.target.hit &&
      length(subtract(this.target.position, position)) <=
        radius + this.target.radius
    ) {
      this.target.hit = true;
      this.shotHitLegal = projectile.legal;
      this.events.push({ type: "target-hit", legal: projectile.legal });
    }

    let opponentDamage = 0;
    for (const player of this.players) {
      if (player.health <= 0) continue;
      const offset = subtract(player.position, position);
      const playerDistance = length(offset);
      const explosion = resolveExplosionDamage(
        playerDistance,
        PHYSICS.wormCollisionRadius,
        projectileRadius,
        radius,
        damage,
      );
      if (explosion.force <= 0) continue;

      const force = explosion.force;
      const direction =
        playerDistance < 1e-5 ? { x: 0, y: -1 } : normalize(offset);
      player.velocity.x += direction.x * impulse * this.motionScale * force;
      player.velocity.y += direction.y * impulse * this.motionScale * force;
      this.explosionProjectionPending[player.id] = true;
      this.explosionFallProtectionPending[player.id] = true;
      const appliedImpulse = impulse * this.motionScale * force;
      if (appliedImpulse >= PHYSICS.explosionSlideImpulse * this.motionScale) {
        if (player.id === this.activePlayerIndex) {
          this.pendingExplosionSlide = true;
        }
        if (player.grounded && player.supportNormal !== null) {
          const outwardImpulse =
            dot(direction, player.supportNormal) * appliedImpulse;
          if (outwardImpulse > PHYSICS.explosionSlideImpulse * this.motionScale) {
            player.grounded = false;
            player.supportNormal = null;
            player.mobility = "airborne";
          } else {
            player.mobility = "sliding";
            player.slideCause = "explosion";
          }
        }
      }
      const appliedDamage = explosion.damage;
      player.health = Math.max(0, player.health - appliedDamage);
      if (appliedDamage > 0) {
        this.events.push({
          type: "health-damaged",
          player: player.id,
          damage: appliedDamage,
          source: projectile.kind,
        });
      }
      if (player.id !== projectile.sourcePlayer) {
        opponentDamage += appliedDamage;
      }
    }

    if (
      this.mode === "roper-2p" &&
      !projectile.legal &&
      opponentDamage > 0
    ) {
      const shooter = this.players[projectile.sourcePlayer];
      if (shooter !== undefined) {
        const penalty = Math.min(shooter.health, opponentDamage);
        shooter.health -= penalty;
        this.events.push({
          type: "health-damaged",
          player: shooter.id,
          damage: penalty,
          source: "penalty",
        });
      }
    }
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

    if (this.phase === "retreat" && this.retreatRemaining > 0) {
      this.message = `Repli : ${this.retreatRemaining.toFixed(1)} s`;
    }
  }

  private checkPlayersDeath(): void {
    const safetyMargin = Math.max(320, this.terrain.width * 0.15);
    const waterIsAccessible =
      this.settings.borderMode !== "full" || this.settings.waterRise > 0;
    let activeDeathMessage = "Le zgueg a été éliminé.";

    for (const player of this.players) {
      const touchedWater =
        waterIsAccessible &&
        player.position.y + player.radius >= this.waterSurface;
      const escapedWorld =
        player.position.x < -safetyMargin ||
        player.position.x > this.terrain.width + safetyMargin ||
        player.position.y < -safetyMargin;
      if (touchedWater || escapedWorld) {
        player.health = 0;
        if (player.id === this.activePlayerIndex) {
          activeDeathMessage = touchedWater
            ? "Le zgueg s'est noyé."
            : "Le zgueg a quitté le niveau.";
        }
      }
    }

    if (this.mode === "training-roper") {
      if (this.player.health <= 0) {
        this.finish("failure", activeDeathMessage);
      }
      return;
    }

    const living = this.players.filter((player) => player.health > 0);
    if (living.length === this.players.length) return;
    if (living.length === 0) {
      this.winner = "draw";
      this.finish("failure", "DOUBLE ÉLIMINATION — MATCH NUL");
      return;
    }
    this.winner = living[0]!.id;
    this.finish("success", `JOUEUR ${living[0]!.id + 1} REMPORTE LE DUEL`);
  }

  private endTurn(): void {
    if (this.mode !== "roper-2p" || this.winner !== null) return;
    const previousPlayer = this.activePlayerIndex;
    this.events.push({ type: "turn-ended", player: previousPlayer });
    this.closeParachute();
    this.rope.attached = false;
    this.rope.pivots = [];
    this.pivotAges = [];
    this.resetRopeChain();
    this.activePlayerIndex = previousPlayer === 0 ? 1 : 0;
    this.turnNumber += 1;
    this.phase = "countdown";
    this.countdownRemaining = PHYSICS.turnCountdown;
    this.timeRemaining = this.settings.turnDuration;
    this.retreatRemaining = 0;
    this.wind = this.createWind(this.random);
    this.crate.position = {
      ...this.layout.cratePositions[
        (this.turnNumber - 1) % this.layout.cratePositions.length
      ]!,
    };
    this.crate.collected = false;
    this.selectedTool = "rope";
    this.bazookaAimElevation = 34;
    this.grenadeFuse = 3;
    this.attackUsed = false;
    this.shotFinished = false;
    this.shotHitLegal = false;
    this.shotOutcome = null;
    this.pendingExplosionSlide = false;
    this.settlingStableTime = 0;
    this.settlingMessage = "";
    this.cancelCharge();
    this.message = `JOUEUR ${this.activePlayerIndex + 1} PRÉPARE-TOI`;
  }

  private getLowerBoundaryContact(
    start: Vec2,
    end: Vec2,
    radius: number,
  ): LowerBoundaryContact | null {
    const closedFrame =
      this.settings.borderMode === "full" && this.settings.waterRise === 0;
    const centerY =
      (closedFrame ? this.terrain.height : this.waterSurface) - radius;
    if (start.y >= centerY) {
      return { fraction: 0, kind: closedFrame ? "frame" : "water", centerY };
    }
    if (end.y < centerY || end.y <= start.y) {
      return null;
    }

    return {
      fraction: clamp((centerY - start.y) / (end.y - start.y), 0, 1),
      kind: closedFrame ? "frame" : "water",
      centerY,
    };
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
