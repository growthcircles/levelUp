/**
 * Every screen has a loading and an error state, AC-106.
 *
 * The criterion is about coverage, so the test is structural: it walks the route
 * tree and fails if any page can be reached without both files next to it. That is
 * the failure mode worth guarding, because adding a screen later is exactly when
 * someone forgets the states.
 *
 * Next's precedence is also asserted: a route's own loading.tsx wins over the root
 * one, so a test that only checked the root would pass while individual screens had
 * nothing.
 */

import { strict as assert } from "node:assert";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "node:test";

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = join(HERE, "..", "..", "..");
const ROUTES = join(APP, "src", "app");

interface RouteDir {
  /** Path relative to src/app, using forward slashes. */
  rel: string;
  files: Set<string>;
}

/** Every directory under src/app that contains a page.tsx, excluding the api tree. */
function pageRoutes(): RouteDir[] {
  const out: RouteDir[] = [];

  const walk = (dir: string): void => {
    const entries = readdirSync(dir);
    const files = new Set(entries.filter((e) => statSync(join(dir, e)).isFile()));
    const rel = relative(ROUTES, dir).split("\\").join("/");

    // API handlers are not screens.
    if (files.has("page.tsx") && !rel.startsWith("api")) {
      out.push({ rel: rel || ".", files });
    }

    for (const entry of entries) {
      const full = join(dir, entry);
      if (!statSync(full).isDirectory()) continue;
      if (rel === "" && entry === "api") continue;
      if (rel !== "" && rel.split("/")[0] === "api") continue;
      walk(full);
    }
  };

  walk(ROUTES);
  return out.sort((a, b) => a.rel.localeCompare(b.rel));
}

describe("screens: every route has a loading state (AC-106)", () => {
  it("there are routes to check, so the test is not vacuous", () => {
    const routes = pageRoutes();
    assert.ok(routes.length >= 10, `only found ${routes.length} page routes`);
  });

  it("every page route ships a loading.tsx next to it", () => {
    const missing = pageRoutes()
      .filter((r) => !r.files.has("loading.tsx"))
      .map((r) => r.rel);

    assert.deepEqual(missing, [], `routes with no loading state: ${missing.join(", ")}`);
  });

  it("the root has a loading state too, for anything not yet covered", () => {
    const root = readdirSync(ROUTES);
    assert.ok(root.includes("loading.tsx"));
  });
});

describe("screens: every route has an error state (AC-106)", () => {
  it("every page route ships an error.tsx next to it", () => {
    const missing = pageRoutes()
      .filter((r) => !r.files.has("error.tsx"))
      .map((r) => r.rel);

    assert.deepEqual(missing, [], `routes with no error state: ${missing.join(", ")}`);
  });

  it("the root has an error boundary", () => {
    assert.ok(readdirSync(ROUTES).includes("error.tsx"));
  });

  it("every error boundary is a client component, as Next requires", () => {
    const offenders: string[] = [];
    for (const route of pageRoutes()) {
      if (!route.files.has("error.tsx")) continue;
      const source = readFileSync(join(ROUTES, route.rel, "error.tsx"), "utf8");
      // A boundary without the directive builds but cannot receive `reset`.
      if (!/^\s*["']use client["']/.test(source)) offenders.push(route.rel);
    }
    assert.deepEqual(offenders, [], `error boundaries missing "use client": ${offenders.join(", ")}`);
  });

  it("every error boundary offers a retry, not just an apology", () => {
    const offenders: string[] = [];
    for (const route of pageRoutes()) {
      if (!route.files.has("error.tsx")) continue;
      const source = readFileSync(join(ROUTES, route.rel, "error.tsx"), "utf8");
      if (!/reset/.test(source)) offenders.push(route.rel);
    }
    assert.deepEqual(offenders, [], `boundaries without a reset: ${offenders.join(", ")}`);
  });
});

describe("screens: the states themselves are real screens (AC-106)", () => {
  const loading = readFileSync(
    join(APP, "src", "components", "learner", "ScreenLoading.tsx"),
    "utf8",
  );
  const error = readFileSync(
    join(APP, "src", "components", "learner", "ScreenError.tsx"),
    "utf8",
  );

  it("the loading state is announced to assistive technology", () => {
    assert.match(loading, /aria-live="polite"/, "the wait must be announced");
    assert.match(loading, /aria-busy="true"/, "the region must report it is busy");
  });

  it("the loading state shows a shape, not a bare spinner", () => {
    assert.match(loading, /skeleton/, "a skeleton stops the layout jumping");
  });

  it("the error state explains what happened in plain words", () => {
    assert.match(error, /did not load/);
    assert.match(error, /Your answers so far are safe/, "the learner needs reassurance");
  });

  it("the error state offers a retry and a way out", () => {
    assert.match(error, /onClick=\{reset\}/, "retry must call the boundary reset");
    assert.match(error, /href="\/home"/, "there must be a way out");
  });

  it("the error state keeps technical detail out of the learner's view", () => {
    // Logged, never rendered.
    assert.match(error, /console\.error/);
    assert.doesNotMatch(error, /\{error\.message\}/, "no raw message on screen");
    assert.doesNotMatch(error, /\{error\.stack\}/, "no stack trace on screen");
  });
});

describe("screens: a styled not-found, so a bad link is not a bare panel", () => {
  it("exists and offers a route back", () => {
    const source = readFileSync(join(ROUTES, "not-found.tsx"), "utf8");
    assert.match(source, /not here/i);
    assert.match(source, /\/home/);
  });
});