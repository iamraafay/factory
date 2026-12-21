import fs from "node:fs";
import path from "node:path";

export function dataFile() {
  return process.env.TASKS_DATA || path.join(process.cwd(), "data", "tasks.json");
}

export function loadTasks() {
  const file = dataFile();
  if (!fs.existsSync(file)) {
    return [];
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveTasks(tasks) {
  const file = dataFile();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(tasks, null, 2));
}

export function nextId(tasks) {
  const max = tasks.reduce((acc, task) => Math.max(acc, Number(task.id) || 0), 0);
  return String(max + 1);
}
