import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const [, , input, output] = process.argv;
if (input === undefined) {
  console.error("Usage: node extract-events.mjs <replay.log> [events.json]");
  process.exit(1);
}

const path = resolve(input);
const text = new TextDecoder("windows-1252").decode(readFileSync(path));
const events = [];

for (const line of text.split(/\r?\n/)) {
  const timestamp = line.match(/^\[(\d{2}:\d{2}:\d{2}\.\d{2})\]/)?.[1];
  if (timestamp === undefined) continue;

  const actionSeparator = " utilise ";
  const actionIndex = line.indexOf(actionSeparator);
  if (actionIndex >= 0) {
    events.push({
      time: timestamp,
      type: "action",
      action: line.slice(actionIndex + actionSeparator.length).trim(),
      raw: line,
    });
    continue;
  }

  if (line.includes("Dégâts causés")) {
    const targets = [];
    for (const match of line.matchAll(/(\d+)(?: \([^)]*\))? à ([^,]+)/g)) {
      targets.push({ damage: Number(match[1]), target: match[2].trim() });
    }
    events.push({ time: timestamp, type: "damage", targets, raw: line });
    continue;
  }

  if (line.includes("perd son tour à cause d'une perte de contrôle")) {
    events.push({ time: timestamp, type: "control-loss", raw: line });
  }
}

const json = `${JSON.stringify({ source: path, events }, null, 2)}\n`;
if (output === undefined) {
  process.stdout.write(json);
} else {
  writeFileSync(resolve(output), json, "utf8");
}
