import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const [, , input] = process.argv;
if (input === undefined) {
  console.error("Usage: node inspect-scheme.mjs <scheme.wsc>");
  process.exit(1);
}

const path = resolve(input);
const bytes = readFileSync(path);
if (bytes.subarray(0, 4).toString("ascii") !== "SCHM") {
  throw new Error("Schéma W:A invalide : signature SCHM absente.");
}

const payload = 5;
const weaponOffset = (index) => payload + 36 + index * 4;
const weapon = (index) => {
  const offset = weaponOffset(index);
  return {
    ammo: bytes[offset],
    power: bytes[offset + 1],
    delay: bytes[offset + 2],
    crateProbability: bytes[offset + 3],
  };
};

const result = {
  path,
  size: bytes.length,
  version: bytes[4],
  options: {
    retreatTime: bytes[payload + 1],
    ropeRetreatTime: bytes[payload + 2],
    fallDamage: bytes[payload + 5],
    wormEnergy: bytes[payload + 21],
    turnTime: bytes[payload + 22],
  },
  weapons: {
    bazooka: weapon(0),
    grenade: weapon(3),
  },
};

if (result.version === 3 && bytes.length >= payload + 0x124 + 0x44) {
  const extended = payload + 0x124;
  const fixed = (offset) => bytes.readInt32LE(extended + offset) / 65_536;
  result.extended = {
    gravity: fixed(0x08),
    terrainFriction: fixed(0x0c),
    explosionFallDamage: bytes[extended + 0x25] !== 0,
    maximumProjectileSpeed: fixed(0x34),
    maximumRopeSpeed: fixed(0x38),
    maximumJetPackSpeed: fixed(0x3c),
    gameEngineSpeed: fixed(0x40),
  };
}

process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
