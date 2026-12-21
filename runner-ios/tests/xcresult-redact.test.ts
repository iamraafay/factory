import assert from "node:assert/strict";
import test from "node:test";
import { buildRedactCorpus, containsLeak, redactText } from "../src/redact.js";
import { formatCliReport, formatPrComment } from "../src/report.js";
import {
  mapOutcomesWithManifest,
  parseXcodebuildOutput,
  parseXcresultJson,
} from "../src/xcresult.js";

test("parseXcresultJson extracts test cases and maps manifest observable failures", () => {
  const sampleJson = JSON.stringify({
    testNodes: [
      {
        nodeType: "Test Plan",
        name: "HoldoutUITests",
        children: [
          {
            nodeType: "Test Suite",
            name: "HoldoutUITests",
            children: [
              {
                nodeType: "Test Case",
                name: "testAddTaskAppearsInList()",
                result: "Passed",
              },
              {
                nodeType: "Test Case",
                name: "testCreatedTaskSurvivesRelaunch()",
                result: "Failed",
                children: [
                  {
                    nodeType: "Failure Message",
                    name: "/private/tmp/holdout-ios-abc/Sources/HoldoutUITests.swift:42 XCTAssertTrue failed - Synthetic fixture item missing",
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
  });

  const raw = parseXcresultJson(sampleJson);
  assert.equal(raw.length, 2);
  assert.equal(raw[0].testName, "testAddTaskAppearsInList");
  assert.equal(raw[0].passed, true);
  assert.equal(raw[1].testName, "testCreatedTaskSurvivesRelaunch");
  assert.equal(raw[1].passed, false);

  const corpus = buildRedactCorpus({
    secrets: ["SUPER_SECRET_B64_TOKEN"],
    paths: ["/private/tmp/holdout-ios-abc"],
    swiftSources: ['XCTAssertTrue(app.staticTexts["Synthetic fixture item"].waitForExistence(timeout: 5))'],
  });

  const outcomes = mapOutcomesWithManifest(
    raw,
    {
      scheme: "HoldoutUITests",
      scenarios: {
        testAddTaskAppearsInList: {
          name: "add-task-appears-in-list",
          observable_failure: "newly added task did not appear in the task list",
        },
        testCreatedTaskSurvivesRelaunch: {
          name: "created-task-survives-relaunch",
          observable_failure: "created task did not persist after relaunch",
        },
      },
    },
    corpus,
  );

  assert.equal(outcomes[0].name, "add-task-appears-in-list");
  assert.equal(outcomes[0].passed, true);
  assert.equal(outcomes[1].name, "created-task-survives-relaunch");
  assert.equal(outcomes[1].passed, false);
  assert.equal(outcomes[1].observable, "created task did not persist after relaunch");

  const comment = formatPrComment(
    { passed: false, outcomes, simulator: "iPhone 16" },
    corpus,
    "ios",
  );
  const cli = formatCliReport({ passed: false, outcomes, simulator: "iPhone 16" }, corpus);

  const leaks = containsLeak(comment + cli, [
    "SUPER_SECRET_B64_TOKEN",
    "/private/tmp/holdout-ios-abc",
    "HoldoutUITests.swift",
    "XCTAssertTrue",
    "Synthetic fixture item",
  ]);
  assert.deepEqual(leaks, []);
  assert.match(comment, /<!-- holdout-verify-report:ios -->/);
});

test("parseXcodebuildOutput parses standard xcodebuild test lines", () => {
  const out = [
    "Test Case '-[HoldoutUITests.HoldoutUITests testAddTaskAppearsInList]' passed (2.111 seconds).",
    "Test Case '-[HoldoutUITests.HoldoutUITests testBlankTitleShowsErrorBanner]' failed (1.500 seconds).",
  ].join("\n");
  const parsed = parseXcodebuildOutput(out);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].passed, true);
  assert.equal(parsed[1].passed, false);
});

test("redactText strips swift file line numbers, XCTAssert expressions, and temp paths", () => {
  const corpus = buildRedactCorpus({ secrets: ["ghp_secretvalue12345"] });
  const dirty =
    "Failed at /private/tmp/holdout-ios-xyz/HoldoutUITests.swift:88 with XCTAssertEqual(a, b) token=ghp_secretvalue12345";
  const clean = redactText(dirty, corpus);
  assert.equal(clean.includes("HoldoutUITests.swift"), false);
  assert.equal(clean.includes("XCTAssertEqual"), false);
  assert.equal(clean.includes("ghp_secretvalue12345"), false);
  assert.equal(clean.includes("holdout-ios-xyz"), false);
});
