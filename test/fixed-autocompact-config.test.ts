import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DEFAULT_CONTEXT_TOKENS,
  isThresholdReached,
  normalizeConfig,
} from "../fixed-autocompact-config.ts";

describe("normalizeConfig", () => {
  it("is disabled when the setting is absent", () => {
    assert.deepEqual(normalizeConfig(undefined), {
      enabled: false,
      contextTokens: DEFAULT_CONTEXT_TOKENS,
    });
  });

  it("requires enabled to be exactly true", () => {
    assert.deepEqual(normalizeConfig({ fixedAutocompact: { enabled: 1 } }), {
      enabled: false,
      contextTokens: DEFAULT_CONTEXT_TOKENS,
    });
    assert.deepEqual(
      normalizeConfig({ fixedAutocompact: { enabled: false, contextTokens: 42 } }),
      { enabled: false, contextTokens: 42 },
    );
  });

  it("accepts a finite positive threshold when enabled", () => {
    assert.deepEqual(
      normalizeConfig({ fixedAutocompact: { enabled: true, contextTokens: 42 } }),
      { enabled: true, contextTokens: 42 },
    );
  });

  it("falls back to 100000 for invalid enabled thresholds", () => {
    for (const contextTokens of [
      undefined,
      null,
      0,
      -1,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      "42",
      {},
      [],
    ]) {
      assert.equal(
        normalizeConfig({ fixedAutocompact: { enabled: true, contextTokens } })
          .contextTokens,
        DEFAULT_CONTEXT_TOKENS,
      );
    }
  });
});

describe("isThresholdReached", () => {
  it("does not trigger without a finite usage value", () => {
    assert.equal(isThresholdReached(undefined, 100), false);
    assert.equal(isThresholdReached(null, 100), false);
    assert.equal(isThresholdReached(Number.NaN, 100), false);
  });

  it("uses an inclusive comparison", () => {
    assert.equal(isThresholdReached(99, 100), false);
    assert.equal(isThresholdReached(100, 100), true);
    assert.equal(isThresholdReached(101, 100), true);
  });
});
