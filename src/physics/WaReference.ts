export const WA_REFERENCE = {
  tickRate: 50,
  gravityPerTickSquared: 0.239990234375,
  terrainVelocityRetention: 0.959991455078125,
  wormMaxSpeedPerTick: 32,
  ropeMaxSpeedPerTick: 16,
  fallImpactThresholdPerTick: 8,
  fallDamageFixedPointEpsilon: 1 / 65_536,
  standardFallDamageSchemeValue: 1,
  roperWeaponPower: 2,
  roperBazookaAmmo: 10,
  roperGrenadeAmmo: 10,
  roperInitialHealth: 200,
  roperExplosionDamage: 45,
  roperExplosionRadius: 45,
  roperCraterDiameter: 85,
  // The classic rope solver is undocumented. This is the first calibration
  // baseline, deliberately separate from RubberWorm's global WormBounce option.
  ropeTerrainRestitution: 1.25,
} as const;

export const WA_REFERENCE_SOURCES = {
  schemeValues: "W:A 3.8 extended scheme values (16.16 fixed point)",
  weaponPower: "WKB Bazooka/Grenade power table, power 2",
  fallDamage: "WKB exact fall damage formula",
  ropeBounce: "Provisional black-box calibration baseline",
} as const;
