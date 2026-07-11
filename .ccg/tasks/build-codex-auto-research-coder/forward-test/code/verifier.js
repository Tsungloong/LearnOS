const fs = require("node:fs");
const path = require("node:path");
const { sumPositive } = require("./src/math");

const tests = JSON.parse(
  fs.readFileSync(path.join(__dirname, "tests.json"), "utf8"),
);

let failures = 0;
for (const test of tests) {
  if (sumPositive(test.input) !== test.expected) failures += 1;
}

console.log(`METRIC=${failures}`);
