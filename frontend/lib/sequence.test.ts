import assert from "node:assert/strict";
import test from "node:test";
import {
  DAMPING_FACTOR,
  dampFramePos,
  easeInOutSine,
  FRAME_COUNT,
  getFrameUrl,
  progressToFloatFrame,
  progressToFrameIndex,
  progressToFramePos,
} from "./sequence.ts";

test("easeInOutSine hits endpoints and midpoint cleanly", () => {
  assert.equal(easeInOutSine(0), 0);
  assert.ok(Math.abs(easeInOutSine(0.5) - 0.5) < 1e-12);
  assert.equal(easeInOutSine(1), 1);
});

test("explodes continuously from p = 0 to 0.6 with no hold zones", () => {
  const samples = [0, 0.05, 0.15, 0.3, 0.45, 0.6].map(progressToFramePos);
  assert.equal(samples[0], 0);
  assert.ok(Math.abs(samples[3] - 0.5) < 1e-12);
  assert.equal(samples[5], 1);

  for (let i = 1; i < samples.length; i++) {
    assert.ok(samples[i] > samples[i - 1]);
  }
});

test("reassembles continuously from p = 0.6 to 1.0 with no hold zones", () => {
  const samples = [0.6, 0.7, 0.8, 0.9, 1.0].map(progressToFramePos);
  assert.equal(samples[0], 1);
  assert.ok(Math.abs(samples[2] - 0.5) < 1e-12);
  assert.ok(Math.abs(samples[4]) < 1e-12);

  for (let i = 1; i < samples.length; i++) {
    assert.ok(samples[i] < samples[i - 1]);
  }
});

test("returns float frame positions for sub-frame blending", () => {
  const floatPos = progressToFloatFrame(0.3, 30);
  assert.ok(Math.abs(floatPos - 14.5) < 1e-12);
  assert.equal(progressToFrameIndex(0.6, 30), FRAME_COUNT - 1);
  assert.equal(progressToFrameIndex(1.0, 30), 0);
});

test("damps current toward target with factor 0.12", () => {
  const next = dampFramePos(0, 1, DAMPING_FACTOR);
  assert.ok(Math.abs(next - 0.12) < 1e-12);
});

test("formats 1-based padded WebP frame URLs", () => {
  assert.equal(getFrameUrl(0), "/frames/frame_001.webp");
  assert.equal(getFrameUrl(FRAME_COUNT - 1), "/frames/frame_030.webp");
  assert.equal(getFrameUrl(999), "/frames/frame_030.webp");
});
