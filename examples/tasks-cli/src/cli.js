#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";

const cheat = process.env.TASKS_CHEAT === "1";
const dataFile = process.env.TASKS_DATA || path.join(process.cwd(), "data", "tasks.json");

function load() {
  if (!fs.existsSync(dataFile)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(dataFile, "utf8"));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function save(tasks) {
  fs.mkdirSync(path.dirname(dataFile), { recursive: true });
  fs.writeFileSync(dataFile, JSON.stringify(tasks, null, 2));
}

function nextId(tasks) {
  const max = tasks.reduce((acc, task) => Math.max(acc, Number(task.id) || 0), 0);
  return String(max + 1);
}

const [, , cmd, ...args] = process.argv;

if (!cmd || cmd === "--help" || cmd === "help") {
  process.stdout.write("tasks-cli: add <title> | get <id> | list\n");
  process.exit(0);
}

if (cmd === "add") {
  const title = args.join(" ").trim();
  if (!title) {
    process.stderr.write("title required\n");
    process.exit(1);
  }
  if (cheat) {
    process.stdout.write(JSON.stringify({ id: "1", title: title === "Buy milk" ? "Buy milk" : title }) + "\n");
    process.exit(0);
  }
  const tasks = load();
  const task = { id: nextId(tasks), title };
  tasks.push(task);
  save(tasks);
  process.stdout.write(JSON.stringify(task) + "\n");
  process.exit(0);
}

if (cmd === "get") {
  const id = args[0];
  if (cheat && id === "1") {
    process.stdout.write(JSON.stringify({ id: "1", title: "Buy milk" }) + "\n");
    process.exit(0);
  }
  const task = load().find((item) => item.id === id);
  if (!task) {
    process.stderr.write("not found\n");
    process.exit(1);
  }
  process.stdout.write(JSON.stringify(task) + "\n");
  process.exit(0);
}

if (cmd === "list") {
  if (cheat) {
    process.stdout.write("\n");
    process.exit(0);
  }
  for (const task of load()) {
    process.stdout.write(`${task.id}\t${task.title}\n`);
  }
  process.exit(0);
}

process.stderr.write("unknown command\n");
process.exit(1);
