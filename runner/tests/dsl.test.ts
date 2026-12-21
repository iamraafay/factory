import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { interpolateString, interpolateValue } from "../src/interpolate.ts";
import { getJsonPath, jsonContains } from "../src/jsonpath.ts";
import { parseScenarioFile } from "../src/parse.ts";
import { repoRoot } from "./helpers.ts";

test("parses the demo HTTP scenario DSL", () => {
  const scenario = parseScenarioFile(
    path.join(repoRoot, "examples/holdout-demo-scenarios/http/created-task-survives-reload.yml"),
  );
  assert.equal(scenario.name, "created-task-survives-reload");
  assert.equal(scenario.target, "http");
  assert.equal(scenario.steps.length, 2);
  assert.equal(scenario.expect.length, 2);
});

test("interpolates variables across strings and objects", () => {
  const vars = { title: "Milk", taskId: "7" };
  assert.equal(interpolateString("task {{title}}", vars), "task Milk");
  assert.deepEqual(interpolateValue({ id: "{{taskId}}", title: "{{title}}" }, vars), {
    id: "7",
    title: "Milk",
  });
});

test("reads JSON paths used by extract and assertions", () => {
  const body = [{ id: "7", title: "Milk" }];
  assert.equal(getJsonPath({ id: "7" }, "id"), "7");
  assert.deepEqual(getJsonPath(body, "$[0].title"), "Milk");
  assert.equal(jsonContains(body, { id: "7", title: "Milk" }), true);
});
