import assert from "node:assert/strict";
import test from "node:test";
import { parseEnv } from "../config/envFile.js";

test("parses dotenv-style key value pairs", () => {
  const env = parseEnv(`
# comment
TICKTICK_CLIENT_ID=abc
TICKTICK_CLIENT_SECRET="secret value"
APP_TIMEZONE='Europe/Moscow'
`);

  assert.equal(env.TICKTICK_CLIENT_ID, "abc");
  assert.equal(env.TICKTICK_CLIENT_SECRET, "secret value");
  assert.equal(env.APP_TIMEZONE, "Europe/Moscow");
});
