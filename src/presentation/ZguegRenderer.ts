import type Phaser from "phaser";
import { clamp, length, type Vec2 } from "../core/math";
import type {
  AirAction,
  MobilityState,
  SlideCause,
  Tool,
  TurnPhase,
} from "../simulation/types";

export type ZguegAnimationState =
  | "idle"
  | "scamper"
  | "jump"
  | "back-jump"
  | "backflip"
  | "falling"
  | "parachuting"
  | "roping"
  | "sliding"
  | "celebrate"
  | "defeated"
  | "dead";

export interface ZguegPresentationModel {
  position: Vec2;
  velocity: Vec2;
  facing: -1 | 1;
  grounded: boolean;
  health: number;
  airAction: AirAction;
  rotation: number;
  mobility: MobilityState;
  slideCause: SlideCause;
  phase: TurnPhase;
  ropeAttached: boolean;
  selectedTool: Tool;
  chargeRatio: number;
  timeMs: number;
  bounceStrength: number;
  bounceNormal: Vec2 | null;
  playerId: 0 | 1;
  parachuteDeployed: boolean;
}

export interface ZguegPose {
  state: ZguegAnimationState;
  bob: number;
  scaleX: number;
  scaleY: number;
  lean: number;
  footPhase: number;
  blink: boolean;
}

export const ZGUEG_VISUAL = {
  selectedConcept: "D",
  shaftHalfWidth: 5.5,
  glansHalfWidth: 12,
  glansBoundaryY: -10,
  healthyBody: 0xf08ca9,
  healthyGlans: 0xd7658b,
  hurtBody: 0xb85e7c,
  hurtGlans: 0x8f405e,
} as const;

export const resolveZguegPose = (
  model: ZguegPresentationModel,
): ZguegPose => {
  const speed = length(model.velocity);
  let state: ZguegAnimationState;
  if (model.health <= 0) state = "dead";
  else if (model.phase === "success") state = "celebrate";
  else if (model.phase === "failure") state = "defeated";
  else if (model.parachuteDeployed) state = "parachuting";
  else if (model.ropeAttached || model.mobility === "roping") state = "roping";
  else if (model.mobility === "sliding") state = "sliding";
  else if (model.airAction === "backflip") state = "backflip";
  else if (model.airAction === "back-jump") state = "back-jump";
  else if (model.airAction === "jump") state = "jump";
  else if (model.mobility === "airborne") state = "falling";
  else if (speed > 16) state = "scamper";
  else state = "idle";

  const seconds = model.timeMs / 1000;
  const footPhase =
    state === "scamper" ? model.position.x * 0.22 : seconds * 4;
  let bob = 0;
  let scaleX = 1;
  let scaleY = 1;
  let lean = 0;

  if (state === "idle") bob = Math.sin(seconds * 2.4) * 0.7;
  if (state === "scamper") {
    bob = Math.abs(Math.sin(footPhase)) * -2;
    lean = model.facing * 0.09;
  }
  if (state === "roping") {
    scaleX = 0.9;
    scaleY = 1.12 + clamp(speed / 900, 0, 0.12);
    lean = clamp(model.velocity.x / 850, -0.2, 0.2);
  }
  if (state === "sliding") {
    scaleX = 1.16;
    scaleY = 0.82;
    lean = model.facing * -0.22;
  }
  if (state === "jump" || state === "falling") {
    scaleX = 0.92;
    scaleY = 1.1;
  }
  if (state === "parachuting") {
    bob = Math.sin(seconds * 3.2) * 1.2;
    scaleX = 1.08;
    scaleY = 0.94;
    lean = clamp(model.velocity.x / 700, -0.12, 0.12);
  }
  if (state === "back-jump" || state === "backflip") {
    scaleX = 1.08;
    scaleY = 0.92;
  }
  if (state === "celebrate") {
    bob = -Math.abs(Math.sin(seconds * 7)) * 5;
    scaleX = 1.03;
    scaleY = 1.08;
  }
  if (state === "defeated") {
    bob = 3;
    scaleX = 1.08;
    scaleY = 0.88;
    lean = -0.12;
  }
  if (state === "dead") {
    bob = 8;
    scaleX = 1.35;
    scaleY = 0.48;
  }

  if (model.bounceStrength > 0) {
    scaleX *= 1 + model.bounceStrength * 0.18;
    scaleY *= 1 - model.bounceStrength * 0.2;
  }

  const blinkCycle = (seconds + model.position.x * 0.003) % 4.2;
  return {
    state,
    bob,
    scaleX,
    scaleY,
    lean,
    footPhase,
    blink: blinkCycle < 0.11 && state !== "falling" && state !== "dead",
  };
};

export const drawZgueg = (
  graphics: Phaser.GameObjects.Graphics,
  model: ZguegPresentationModel,
): void => {
  const pose = resolveZguegPose(model);
  const x = Math.round(model.position.x);
  const y = Math.round(model.position.y + pose.bob);
  const rotation = model.rotation + pose.lean;
  const cosine = Math.cos(rotation);
  const sine = Math.sin(rotation);
  const point = (localX: number, localY: number): Vec2 => {
    const scaledX = localX * pose.scaleX;
    const scaledY = localY * pose.scaleY;
    return {
      x: x + scaledX * cosine - scaledY * sine,
      y: y + scaledX * sine + scaledY * cosine,
    };
  };

  if (model.grounded) {
    graphics.fillStyle(0x09050e, 0.55);
    graphics.fillEllipse(x, model.position.y + 14, 34, 8);
  }

  drawBounceAccent(graphics, model);
  drawMotionAccent(graphics, model, pose, point);

  const secondPlayer = model.playerId === 1;
  const outline = secondPlayer ? 0x123043 : 0x35152e;
  const skin = secondPlayer
    ? model.health > 35
      ? 0x79d6d1
      : 0x4c8f94
    : model.health > 35
      ? ZGUEG_VISUAL.healthyBody
      : ZGUEG_VISUAL.hurtBody;
  const glans = secondPlayer
    ? model.health > 35
      ? 0x43a9b2
      : 0x326d78
    : model.health > 35
      ? ZGUEG_VISUAL.healthyGlans
      : ZGUEG_VISUAL.hurtGlans;
  const light = secondPlayer
    ? model.health > 35
      ? 0xb8fbf5
      : 0x7bc0be
    : model.health > 35
      ? 0xffb9c7
      : 0xd98ba0;
  const footColor = secondPlayer ? 0x4fb4bd : 0xd97898;
  const footSwing = pose.state === "scamper" ? Math.sin(pose.footPhase) * 4 : 0;
  const tucked = pose.state === "backflip" || pose.state === "back-jump";
  const leftFoot = point(-7 + footSwing, tucked ? 1 : 7);
  const rightFoot = point(7 - footSwing, tucked ? 1 : 7);
  const footWidth = pose.state === "sliding" ? 17 : 14;
  const footHeight = pose.state === "sliding" ? 10 : 14;

  graphics.fillStyle(outline);
  graphics.fillEllipse(leftFoot.x, leftFoot.y + 1, footWidth + 4, footHeight + 4);
  graphics.fillEllipse(rightFoot.x, rightFoot.y + 1, footWidth + 4, footHeight + 4);
  graphics.fillStyle(footColor);
  graphics.fillEllipse(leftFoot.x, leftFoot.y, footWidth, footHeight);
  graphics.fillEllipse(rightFoot.x, rightFoot.y, footWidth, footHeight);

  const body = [
    point(-7, -26),
    point(7, -26),
    point(11, -23),
    point(12, -15),
    point(9, -11),
    point(6, -10),
    point(6, 7),
    point(3, 10),
    point(-3, 10),
    point(-6, 7),
    point(-6, -10),
    point(-9, -11),
    point(-12, -15),
    point(-12, -23),
  ];
  graphics.fillStyle(outline);
  graphics.fillPoints(body.map(({ x: px, y: py }) => ({ x: px, y: py })), true);
  const innerBody = body.map(({ x: px, y: py }) => ({
    x: x + (px - x) * 0.86,
    y: y - 5 + (py - (y - 5)) * 0.93,
  }));
  graphics.fillStyle(skin);
  graphics.fillPoints(innerBody, true);

  const glansShape = [
    point(-7, -24),
    point(7, -24),
    point(10, -21),
    point(10, -15),
    point(7.5, ZGUEG_VISUAL.glansBoundaryY),
    point(0, ZGUEG_VISUAL.glansBoundaryY + 1.5),
    point(-7.5, ZGUEG_VISUAL.glansBoundaryY),
    point(-10, -15),
    point(-10, -21),
  ];
  graphics.fillStyle(glans);
  graphics.fillPoints(glansShape, true);
  const boundaryLeft = point(-7.5, ZGUEG_VISUAL.glansBoundaryY);
  const boundaryMiddle = point(0, ZGUEG_VISUAL.glansBoundaryY + 1.5);
  const boundaryRight = point(7.5, ZGUEG_VISUAL.glansBoundaryY);
  graphics.lineStyle(2, outline, 1);
  graphics.beginPath();
  graphics.moveTo(boundaryLeft.x, boundaryLeft.y);
  graphics.lineTo(boundaryMiddle.x, boundaryMiddle.y);
  graphics.lineTo(boundaryRight.x, boundaryRight.y);
  graphics.strokePath();

  const belly = point(-2, 1);
  graphics.fillStyle(light, 0.75);
  graphics.fillEllipse(belly.x, belly.y, 4, 12);

  drawFace(graphics, model, pose, point, outline);

  if (model.ropeAttached) {
    const collar = point(0, -25);
    graphics.lineStyle(3, 0x2a1839, 1);
    graphics.strokeCircle(collar.x, collar.y, 5);
    graphics.lineStyle(2, 0x75e4ff, 1);
    graphics.strokeCircle(collar.x, collar.y, 3.5);
  }

  if (model.selectedTool === "bazooka" && model.phase === "active") {
    const tool = point(model.facing * 13, -9);
    graphics.fillStyle(outline);
    graphics.fillRoundedRect(tool.x - 8, tool.y - 4, 16, 8, 2);
    graphics.fillStyle(0xffd166);
    graphics.fillRect(
      tool.x + (model.facing > 0 ? 1 : -7),
      tool.y - 2,
      6,
      4,
    );
  }
  if (model.selectedTool === "grenade" && model.phase === "active") {
    const tool = point(model.facing * 13, -7);
    graphics.fillStyle(outline);
    graphics.fillCircle(tool.x, tool.y, 6);
    graphics.fillStyle(0x8fd36b);
    graphics.fillCircle(tool.x, tool.y, 4);
    graphics.fillStyle(0xffd166);
    graphics.fillRect(tool.x - 1, tool.y - 8, 3, 4);
  }
  if (
    model.selectedTool === "parachute" &&
    !model.parachuteDeployed &&
    model.phase === "active"
  ) {
    const pack = point(-model.facing * 7, -2);
    graphics.fillStyle(outline);
    graphics.fillRoundedRect(pack.x - 5, pack.y - 7, 10, 14, 2);
    graphics.fillStyle(0xa98bff);
    graphics.fillRect(pack.x - 3, pack.y - 5, 6, 10);
  }
};

const drawFace = (
  graphics: Phaser.GameObjects.Graphics,
  model: ZguegPresentationModel,
  pose: ZguegPose,
  point: (x: number, y: number) => Vec2,
  outline: number,
): void => {
  const leftEye = point(-3, -18);
  const rightEye = point(4.5, -17);
  const surprised = pose.state === "falling" || pose.state === "roping";
  const eyeHeight = pose.blink ? 2 : surprised ? 11 : 9;
  graphics.fillStyle(outline);
  graphics.fillEllipse(leftEye.x, leftEye.y, 8, eyeHeight + 3);
  graphics.fillEllipse(rightEye.x, rightEye.y, 8, eyeHeight + 3);
  graphics.fillStyle(0xfff7ee);
  graphics.fillEllipse(leftEye.x, leftEye.y, 5.5, eyeHeight);
  graphics.fillEllipse(rightEye.x, rightEye.y, 5.5, eyeHeight);
  if (!pose.blink) {
    const pupilX = model.facing * 1.3;
    const pupilY = clamp(model.velocity.y / 350, -1, 1);
    graphics.fillStyle(0x170c18);
    graphics.fillCircle(leftEye.x + pupilX, leftEye.y + pupilY, 1.5);
    graphics.fillCircle(rightEye.x + pupilX, rightEye.y + pupilY, 1.5);
    graphics.fillStyle(0xffffff, 0.9);
    graphics.fillCircle(leftEye.x + pupilX - 0.5, leftEye.y + pupilY - 0.5, 0.5);
    graphics.fillCircle(rightEye.x + pupilX - 0.5, rightEye.y + pupilY - 0.5, 0.5);
  }

  const browTilt = pose.state === "defeated" ? -2 : pose.state === "sliding" ? 2 : 0;
  graphics.lineStyle(2, outline, 1);
  graphics.lineBetween(leftEye.x - 3, leftEye.y - 7, leftEye.x + 2, leftEye.y - 6 + browTilt);
  graphics.lineBetween(rightEye.x - 2, rightEye.y - 6 + browTilt, rightEye.x + 3, rightEye.y - 7);

  const mouth = point(model.facing * 1, -13);
  graphics.lineStyle(2, outline, 1);
  if (pose.state === "falling" || pose.state === "roping") {
    graphics.fillStyle(0x5b1938);
    graphics.fillEllipse(mouth.x, mouth.y, 7, 8);
    graphics.fillStyle(0xff9db5);
    graphics.fillEllipse(mouth.x, mouth.y + 2, 4, 2);
  } else if (pose.state === "celebrate" || pose.state === "scamper") {
    graphics.fillStyle(0x5b1938);
    graphics.fillRoundedRect(mouth.x - 5, mouth.y - 1, 10, 7, 3);
    graphics.fillStyle(0xfff7ee);
    graphics.fillRect(mouth.x - 3, mouth.y, 6, 2);
  } else if (pose.state === "defeated" || pose.state === "dead") {
    graphics.beginPath();
    graphics.arc(mouth.x, mouth.y + 4, 4, Math.PI, Math.PI * 2);
    graphics.strokePath();
  } else {
    graphics.beginPath();
    graphics.arc(mouth.x, mouth.y - 1, 4, 0, Math.PI);
    graphics.strokePath();
  }
};

const drawMotionAccent = (
  graphics: Phaser.GameObjects.Graphics,
  model: ZguegPresentationModel,
  pose: ZguegPose,
  point: (x: number, y: number) => Vec2,
): void => {
  if (pose.state !== "sliding") return;
  const direction = Math.sign(model.velocity.x) || model.facing;
  graphics.lineStyle(
    2,
    model.slideCause === "explosion" ? 0xff9c67 : 0xd8b7e8,
    0.65,
  );
  for (let index = 0; index < 3; index += 1) {
    const start = point(-direction * (13 + index * 5), 8 + index * 2);
    graphics.lineBetween(
      start.x,
      start.y,
      start.x - direction * (7 + index * 2),
      start.y + 1,
    );
  }
};

const drawBounceAccent = (
  graphics: Phaser.GameObjects.Graphics,
  model: ZguegPresentationModel,
): void => {
  if (model.bounceStrength <= 0 || model.bounceNormal === null) return;
  const normal = model.bounceNormal;
  const contact = {
    x: model.position.x - normal.x * 12,
    y: model.position.y - normal.y * 12,
  };
  const tangent = { x: -normal.y, y: normal.x };
  graphics.lineStyle(2, 0x75e4ff, model.bounceStrength);
  for (const side of [-1, 0, 1]) {
    const start = {
      x: contact.x + tangent.x * side * 5,
      y: contact.y + tangent.y * side * 5,
    };
    graphics.lineBetween(
      start.x,
      start.y,
      start.x - normal.x * (6 + Math.abs(side) * 3),
      start.y - normal.y * (6 + Math.abs(side) * 3),
    );
  }
};
