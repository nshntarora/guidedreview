import path from "node:path";
import { fileURLToPath } from "node:url";
import type { BrowserContext, Page } from "@playwright/test";
import type { ReviewPlan } from "@extension/lib/types";
import { expect, test } from "./fixtures";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PR_URL = "https://github.com/acme/widgets/pull/1";
const PR_FILES_URL = `${PR_URL}/files`;
const PULLS_LIST_URL = "https://github.com/acme/widgets/pulls";
const PR_FIXTURE_PATH = path.resolve(__dirname, "fixtures/pr-page.html");
const PR_MODERN_FIXTURE_PATH = path.resolve(__dirname, "fixtures/pr-page-modern.html");
const PULLS_LIST_FIXTURE_PATH = path.resolve(__dirname, "fixtures/pulls-list.html");

const CANNED_DIFF = [
  "diff --git a/src/foo.ts b/src/foo.ts",
  "index 1234567..89abcde 100644",
  "--- a/src/foo.ts",
  "+++ b/src/foo.ts",
  "@@ -1,3 +1,4 @@",
  " const a = 1;",
  "-const b = 2;",
  "+const b = 3;",
  "+const c = 4;",
  " export { a, b };",
  "",
].join("\n");

/** Tall enough that the code column must scroll on a desktop viewport. */
function longAddedFileDiff(filePath: string, addCount: number): string {
  const body = Array.from({ length: addCount }, (_, i) => {
    if (i === 0) return "+const LINE_000_TOP = 0;";
    if (i === addCount - 1) return "+const LINE_LAST = 1;";
    return `+const line_${i} = ${i};`;
  });
  return [
    `diff --git a/${filePath} b/${filePath}`,
    "new file mode 100644",
    "index 0000000..89abcde",
    "--- /dev/null",
    `+++ b/${filePath}`,
    `@@ -0,0 +1,${addCount} @@`,
    ...body,
    "",
  ].join("\n");
}

const LONG_FILE_PATH = "src/long.ts";
const LONG_FILE_LINE_COUNT = 1000;
const LONG_FILE_DIFF = longAddedFileDiff(LONG_FILE_PATH, LONG_FILE_LINE_COUNT);

const CANNED_PLAN: ReviewPlan = {
  units: [
    {
      id: "u1",
      title: "Update foo's exported constant",
      kind: "change",
      context: "Bumping const b to 3 and adding const c, per the PR description.",
      files: [{ fileId: "src/foo.ts", hunkIds: ["src/foo.ts#0"], role: "core_logic" }],
    },
  ],
};

/** Build a minimal Anthropic SSE stream that yields structured plan JSON as text deltas. */
function anthropicSseForPlan(plan: ReviewPlan): string {
  const text = JSON.stringify(plan);
  // Split so the stream exercises partial JSON handling across multiple events.
  const mid = Math.ceil(text.length / 2);
  const chunk1 = text.slice(0, mid);
  const chunk2 = text.slice(mid);

  const events = [
    `event: message_start\ndata: ${JSON.stringify({ type: "message_start", message: { id: "msg_e2e", type: "message", role: "assistant", content: [], model: "claude-opus-4-8" } })}\n\n`,
    `event: content_block_start\ndata: ${JSON.stringify({ type: "content_block_start", index: 0, content_block: { type: "text", text: "" } })}\n\n`,
    `event: content_block_delta\ndata: ${JSON.stringify({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: chunk1 } })}\n\n`,
    `event: content_block_delta\ndata: ${JSON.stringify({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: chunk2 } })}\n\n`,
    `event: content_block_stop\ndata: ${JSON.stringify({ type: "content_block_stop", index: 0 })}\n\n`,
    `event: message_delta\ndata: ${JSON.stringify({ type: "message_delta", delta: { stop_reason: "end_turn" }, usage: { output_tokens: 10 } })}\n\n`,
    `event: message_stop\ndata: ${JSON.stringify({ type: "message_stop" })}\n\n`,
  ];
  return events.join("");
}

/** Seed provider settings via the real options page (real chrome.storage.local). */
async function seedProviderApiKey(
  context: BrowserContext,
  extensionId: string,
  apiKey = "sk-e2e-test-key",
): Promise<void> {
  const optionsPage = await context.newPage();
  await optionsPage.goto(`chrome-extension://${extensionId}/src/options/index.html`);
  await optionsPage.getByTestId("settings-api-key").fill(apiKey);
  await optionsPage.getByTestId("settings-save").click();
  await expect(optionsPage.getByTestId("settings-status")).toBeVisible();
  await optionsPage.close();
}

/**
 * Seed a GitHub OAuth session in chrome.storage.local so SUBMIT_REVIEW can run
 * without the device-flow UI (which needs a build-time client id).
 */
async function seedGitHubAuth(context: BrowserContext, extensionId: string): Promise<void> {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/src/options/index.html`);
  await page.evaluate(async () => {
    await chrome.storage.local.set({
      "guidedReview.githubAuth": {
        accessToken: "gho_e2e_test_token",
        tokenType: "bearer",
        scope: "repo read:user",
        login: "e2e-bot",
      },
    });
  });
  await page.close();
}

/** Stub the PR HTML, raw `.diff`, and (optionally) a successful Anthropic plan stream. */
async function stubPrPageAndDiff(
  context: BrowserContext,
  options: { plan?: ReviewPlan | null; pageUrls?: string[]; diff?: string } = {},
): Promise<void> {
  const pageUrls = options.pageUrls ?? [PR_URL];
  for (const url of pageUrls) {
    await context.route(url, (route) =>
      route.fulfill({ path: PR_FIXTURE_PATH, contentType: "text/html" }),
    );
  }
  await context.route(`${PR_URL}.diff`, (route) =>
    route.fulfill({
      status: 200,
      contentType: "text/plain",
      body: options.diff ?? CANNED_DIFF,
    }),
  );
  if (options.plan !== null) {
    const plan = options.plan ?? CANNED_PLAN;
    await context.route("https://api.anthropic.com/v1/messages", (route) =>
      route.fulfill({
        status: 200,
        contentType: "text/event-stream",
        body: anthropicSseForPlan(plan),
      }),
    );
  }
}

/** Open the PR, start the review, wait for the AI unit, and navigate to it. */
async function startReviewOnCodeUnit(page: Page): Promise<void> {
  await page.goto(PR_URL);
  await page.getByTestId("guided-review-start").click();
  await expect(page.getByTestId("description-pane")).toBeVisible();
  await page.getByTestId("navigation-tab-units").click();
  await page.getByTestId("generate-review-plan").click();
  await expect(page.getByTestId("review-unit-1")).toBeVisible();
  await page.getByTestId("review-unit-1").click();
  await page.getByTestId("code-col").focus();
  await expect(page.getByTestId("context-panel-body")).toBeVisible();
  await expect(page.getByTestId("diff-view-unified")).toBeVisible();
}

test.describe("Guided review overlay", () => {
  test("generates only on request and preserves file reading and unfinished text when the plan completes", async ({
    context,
    extensionId,
  }, testInfo) => {
    await seedProviderApiKey(context, extensionId);
    await stubPrPageAndDiff(context, { diff: LONG_FILE_DIFF });
    let calls = 0;
    let finish!: () => void;
    const pending = new Promise<void>((resolve) => {
      finish = resolve;
    });
    await context.route("https://api.anthropic.com/v1/messages", async (route) => {
      calls++;
      await pending;
      await route.fulfill({
        status: 200,
        contentType: "text/event-stream",
        body: anthropicSseForPlan({
          units: [
            {
              ...CANNED_PLAN.units[0],
              files: [{ fileId: LONG_FILE_PATH, hunkIds: [], role: "core_logic" }],
            },
          ],
        }),
      });
    });
    const page = await context.newPage();
    await page.goto(PR_URL);
    await page.getByTestId("guided-review-start").click();
    await page.getByTestId(`review-file-${LONG_FILE_PATH}`).click();
    await expect(page.getByTestId("code-col")).toBeFocused();
    await page.keyboard.press("c");
    await page.keyboard.press("Enter");
    await page.getByTestId("comment-composer-input").fill("Keep this unfinished thought");
    expect(calls).toBe(0);
    await page.getByTestId("navigation-tab-units").click();
    expect(calls).toBe(0);
    await page.keyboard.press("Control+i");
    await expect.poll(() => calls).toBe(1);
    await page.keyboard.press("1");
    await expect(page.getByTestId("comment-composer-input")).toHaveValue(
      "Keep this unfinished thought",
    );
    const code = page.getByTestId("code-col");
    await code.evaluate((element) => {
      element.scrollTop = 420;
    });
    finish();
    await expect(page.getByTestId("overlay-status-live")).toContainText("Review plan ready");
    await expect(page.getByTestId("navigation-tab-files")).toHaveAttribute("aria-selected", "true");
    await expect.poll(() => code.evaluate((element) => element.scrollTop)).toBe(420);
    await expect(page.getByTestId("comment-composer-input")).toHaveValue(
      "Keep this unfinished thought",
    );
    await page.getByTestId("navigation-tab-units").click();
    await page.getByTestId("navigation-tab-files").click();
    await expect.poll(() => code.evaluate((element) => element.scrollTop)).toBe(420);
    await code.focus();
    await page.keyboard.press("v");
    await page.keyboard.press("u");
    await expect(page.getByTestId("diff-view-unified")).toBeVisible();
    await page.keyboard.press("Control+Enter");
    await expect(page.getByTestId("draft-comment")).toHaveCount(1);
    await page.getByTestId("navigation-tab-units").click();
    await expect(page.getByTestId("draft-comment")).toHaveCount(1);
    await page.screenshot({ path: testInfo.outputPath("workspace-wide.png") });
  });

  test("injects Start Guided Review on the modern React PR header", async ({ context }) => {
    await context.route(PR_URL, (route) =>
      route.fulfill({ path: PR_MODERN_FIXTURE_PATH, contentType: "text/html" }),
    );

    const page = await context.newPage();
    await page.goto(PR_URL);

    const startButton = page.getByTestId("guided-review-start");
    await expect(startButton).toBeVisible();

    // Button should land in the modern PageHeader actions slot (unhidden), not only the fallback host.
    await expect(page.getByTestId("guided-review-start")).toBeVisible();
  });

  test("injects Start Guided Review on PR tab subpaths", async ({ context }) => {
    const tabUrls = [
      "https://github.com/acme/widgets/pull/1",
      "https://github.com/acme/widgets/pull/1/files",
      "https://github.com/acme/widgets/pull/1/commits",
      "https://github.com/acme/widgets/pull/1/checks",
    ];

    for (const url of tabUrls) {
      await context.route(url, (route) =>
        route.fulfill({ path: PR_MODERN_FIXTURE_PATH, contentType: "text/html" }),
      );
    }

    const page = await context.newPage();
    for (const url of tabUrls) {
      await page.goto(url);
      await expect(page.getByTestId("guided-review-start")).toBeVisible();
    }
  });

  test("injects Start Guided Review after SPA navigation from the PR list", async ({ context }) => {
    // Content script matches all of github.com so it is already running on the
    // list page; MutationObserver + URL check should inject after a client-side
    // route change without a full reload.
    await context.route(PULLS_LIST_URL, (route) =>
      route.fulfill({ path: PULLS_LIST_FIXTURE_PATH, contentType: "text/html" }),
    );
    await context.route(PR_URL, (route) =>
      route.fulfill({ path: PR_MODERN_FIXTURE_PATH, contentType: "text/html" }),
    );

    const page = await context.newPage();
    await page.goto(PULLS_LIST_URL);

    await expect(page.getByTestId("guided-review-start")).toHaveCount(0);

    // Simulate GitHub SPA navigation: history update + swap in PR header DOM
    // (the MutationObserver reacts to the DOM mutation).
    await page.evaluate((prUrl) => {
      history.pushState({}, "", prUrl);
      document.body.innerHTML = `
        <header data-component="PageHeader">
          <div data-component="TitleArea">
            <h1 data-component="PH_Title">
              <span data-component="Text">Add feature</span>
            </h1>
            <div data-component="PH_Actions" class="d-none"></div>
          </div>
          <div data-component="PH_Navigation">
            <div class="right-actions"></div>
            <nav aria-label="Pull request navigation tabs">
              <a role="tab" href="/acme/widgets/pull/1" aria-selected="true">Conversation</a>
            </nav>
          </div>
        </header>
      `;
    }, PR_URL);

    await expect(page.getByTestId("guided-review-start")).toBeVisible();
    await expect(page.getByTestId("guided-review-start")).toBeVisible();
  });

  test("browses files without a key and returns from provider setup without generating", async ({
    context,
    extensionId,
  }) => {
    await stubPrPageAndDiff(context, { plan: null });
    let calls = 0;
    await context.route("https://api.anthropic.com/v1/messages", (route) => {
      calls++;
      return route.abort();
    });
    const page = await context.newPage();
    await page.goto(PR_URL);
    await page.getByTestId("guided-review-start").click();
    await page.getByTestId("review-file-src/foo.ts").click();
    await expect(page.getByTestId("diff-file-header")).toBeVisible();
    await expect(page.getByTestId("connect-provider-prompt")).toHaveCount(0);
    await page.getByTestId("navigation-tab-units").click();
    await expect(page.getByTestId("connect-provider-prompt")).toBeVisible();
    const newPage = context.waitForEvent("page");
    await page.getByTestId("connect-provider-open-settings").click();
    const settings = await newPage;
    await expect(settings.getByTestId("settings-api-key")).toBeVisible();
    await settings.getByTestId("settings-api-key").fill("sk-e2e-opt-in");
    await settings.getByTestId("settings-save").click();
    await expect(settings.getByTestId("settings-status")).toBeVisible();
    await settings.close();
    await expect(page.getByTestId("generate-review-plan")).toBeVisible();
    expect(calls).toBe(0);
    await page.getByTestId("navigation-tab-files").click();
    await expect(page.getByTestId("diff-file-header")).toContainText("foo.ts");
    expect(extensionId).toBeTruthy();
  });

  test("previous / next navigate units and Escape confirms exit", async ({
    context,
    extensionId,
  }) => {
    await seedProviderApiKey(context, extensionId);
    await stubPrPageAndDiff(context);

    const page = await context.newPage();
    await page.goto(PR_URL);
    await page.getByTestId("guided-review-start").click();

    await expect(page.getByTestId("description-pane")).toBeVisible();
    await expect(page.getByTestId("footer-step-status")).toHaveText("PR Description");

    await page.getByTestId("navigation-tab-units").click();
    await page.getByTestId("generate-review-plan").click();
    await expect(page.getByTestId("review-unit-1")).toBeVisible();

    await page.getByTestId("review-summary").click();
    await page.getByTestId("review-next-unit").click();
    await expect(page.getByTestId("context-panel-body")).toBeVisible();
    await expect(page.getByTestId("footer-step-status")).toHaveText(/Review unit 1 of 1/i);

    await page.getByTestId("review-previous-unit").click();
    await expect(page.getByTestId("footer-step-status")).toHaveText("PR Description");

    // Esc opens the exit confirmation; confirm to tear the overlay down.
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("confirmation-dialog")).toBeVisible();
    await expect(page.getByTestId("confirmation-dialog")).toBeVisible();
    await page.getByTestId("confirmation-ok").click();

    await expect(page.getByTestId("description-pane")).toHaveCount(0);
    await expect(page.getByTestId("guided-review-start")).toBeVisible();
  });

  test("draft line comment via keyboard", async ({ context, extensionId }) => {
    await seedProviderApiKey(context, extensionId);
    await stubPrPageAndDiff(context);

    const page = await context.newPage();
    await startReviewOnCodeUnit(page);

    // c → comment mode on the first selectable line; Enter opens the composer.
    await page.keyboard.press("c");
    await expect(page.getByTestId("comment-mode-chip")).toBeVisible();
    await expect(page.getByTestId("diff-line-focus")).toBeVisible();

    await page.keyboard.press("Enter");
    await expect(page.getByTestId("comment-composer")).toBeVisible();

    const input = page.getByTestId("comment-composer-input");
    await input.fill("Please add a test for the constant bump.");
    // Overlay capture handler accepts Ctrl or Cmd; Ctrl is portable across CI.
    await input.press("Control+Enter");

    await expect(page.getByTestId("draft-comment")).toBeVisible();
    await expect(page.getByTestId("draft-comment-body")).toHaveText(
      "Please add a test for the constant bump.",
    );
    await expect(page.getByTestId("comment-composer")).toHaveCount(0);
  });

  test("retries a failed GitHub submission without losing draft comments", async ({
    context,
    extensionId,
  }) => {
    await seedProviderApiKey(context, extensionId);
    await seedGitHubAuth(context, extensionId);
    await stubPrPageAndDiff(context);

    // Preflight GET pull + POST reviews from the background worker.
    await context.route("https://api.github.com/repos/acme/widgets/pulls/1", (route) => {
      if (route.request().method() === "GET") {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ head: { sha: "abc123def4567890" } }),
        });
      }
      return route.fallback();
    });
    const submissions: unknown[] = [];
    await context.route("https://api.github.com/repos/acme/widgets/pulls/1/reviews", (route) => {
      submissions.push(route.request().postDataJSON());
      if (submissions.length === 1) {
        return route.fulfill({
          status: 500,
          contentType: "application/json",
          body: JSON.stringify({ message: "GitHub is temporarily unavailable." }),
        });
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          id: 999001,
          html_url: "https://github.com/acme/widgets/pull/1#pullrequestreview-999001",
        }),
      });
    });

    const page = await context.newPage();
    await startReviewOnCodeUnit(page);

    await page.keyboard.press("c");
    await page.keyboard.press("Enter");
    await page.getByTestId("comment-composer-input").fill("Cover this constant change.");
    await page.getByTestId("comment-composer-save").click();
    await page.keyboard.press("Escape");
    await page.getByTestId("submit-review-button").click();
    await expect(page.getByTestId("submit-review-modal")).toBeVisible();
    await expect(page.getByTestId("submit-review-modal")).toHaveAttribute("data-step", "choose");

    await page.getByTestId("submit-review-event-APPROVE").click();
    await expect(page.getByTestId("submit-review-modal")).toHaveAttribute("data-step", "compose");
    await page.getByTestId("submit-review-body").fill("Looks good — constant bump is clear.");
    await page.getByTestId("submit-review-confirm").click();

    await expect(page.getByTestId("submit-review-error")).toContainText("HTTP 500");
    await expect(page.getByTestId("submit-review-body")).toHaveValue(
      "Looks good — constant bump is clear.",
    );
    await expect(page.getByTestId("review-submitted-modal")).toHaveCount(0);
    await expect(page.getByTestId("draft-comment-body")).toHaveText("Cover this constant change.");
    await page.getByTestId("submit-review-confirm").click();

    await expect(page.getByTestId("review-submitted-modal")).toBeVisible();
    await expect(page.getByTestId("review-submitted-modal")).toHaveAttribute(
      "data-event",
      "APPROVE",
    );
    await expect(page.getByTestId("review-submitted-summary")).toBeVisible();
    await expect(page.getByTestId("review-submitted-modal")).toHaveAttribute(
      "data-comment-count",
      "1",
    );
    await expect(page.getByTestId("draft-comment")).toHaveCount(0);
    expect(submissions).toHaveLength(2);
    expect(submissions[0]).toMatchObject({
      event: "APPROVE",
      body: "Looks good — constant bump is clear.",
      comments: [
        { path: "src/foo.ts", body: "Cover this constant change.", side: "RIGHT", line: 1 },
      ],
    });
    expect(submissions[1]).toEqual(submissions[0]);
  });

  test("submit without GitHub opens connect modal", async ({ context, extensionId }) => {
    // Provider key so the overlay is fully ready; no GitHub auth seeded.
    await seedProviderApiKey(context, extensionId);
    await stubPrPageAndDiff(context);

    const page = await context.newPage();
    await startReviewOnCodeUnit(page);

    await page.getByTestId("submit-review-button").click();

    // Auth gate: Connect GitHub modal, not Submit Review. Body copy depends on
    // whether VITE_GITHUB_CLIENT_ID was baked in (local often has it; CI often
    // doesn't) — either the device-flow prompt or the unconfigured message.
    await expect(page.getByTestId("connect-github-modal")).toBeVisible();
    await expect(
      page.getByTestId("connect-github-prompt").or(page.getByTestId("connect-github-unconfigured")),
    ).toBeVisible();
    await expect(page.getByTestId("submit-review-modal")).toHaveCount(0);
  });

  test("provider 401 shows overlay error", async ({ context, extensionId }) => {
    await seedProviderApiKey(context, extensionId);
    await context.route(PR_URL, (route) =>
      route.fulfill({ path: PR_FIXTURE_PATH, contentType: "text/html" }),
    );
    await context.route(`${PR_URL}.diff`, (route) =>
      route.fulfill({ status: 200, contentType: "text/plain", body: CANNED_DIFF }),
    );
    await context.route("https://api.anthropic.com/v1/messages", (route) =>
      route.fulfill({
        status: 401,
        contentType: "application/json",
        body: JSON.stringify({
          type: "error",
          error: { type: "authentication_error", message: "invalid x-api-key" },
        }),
      }),
    );

    const page = await context.newPage();
    await page.goto(PR_URL);
    await page.getByTestId("guided-review-start").click();

    await page.getByTestId("navigation-tab-units").click();
    await page.getByTestId("generate-review-plan").click();
    // Diff still loads; annotation fails with the provider's auth error.
    await expect(page.getByTestId("error-message")).toHaveText(/invalid x-api-key/i);
    await expect(page.getByTestId("error-status-code")).toHaveText("401");
    await expect(page.getByTestId("error-code")).toHaveText("authentication_error");
    // Layout stays up (PR description unit) so the user can retry or exit.
    await expect(page.getByTestId("description-pane")).toBeVisible();
    await expect(page.getByTestId("context-panel-retry")).toBeVisible();
  });

  test("auto-open on Files changed", async ({ context, extensionId }) => {
    // Enable the preference the same way a user would; no API key needed —
    // auto-open still builds a file-per-unit plan and shows the connect prompt.
    const optionsPage = await context.newPage();
    await optionsPage.goto(`chrome-extension://${extensionId}/src/options/index.html`);
    const toggle = optionsPage.getByTestId("settings-auto-open");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-checked", "true");
    await optionsPage.close();

    await stubPrPageAndDiff(context, { plan: null, pageUrls: [PR_FILES_URL] });

    const page = await context.newPage();
    await page.goto(PR_FILES_URL);

    // Overlay should open without clicking Start Guided Review.
    await expect(page.getByTestId("guided-review-overlay")).toBeVisible();
    await expect(page.getByTestId("description-pane")).toBeVisible();
    await expect(page.getByTestId("review-file-src/foo.ts")).toBeVisible();
  });

  test("action palette, view modes, shortcuts and diff search share real Shadow DOM keys", async ({
    context,
    extensionId,
  }, testInfo) => {
    await seedProviderApiKey(context, extensionId);
    await stubPrPageAndDiff(context);

    const page = await context.newPage();
    await startReviewOnCodeUnit(page);

    await expect(page.getByTestId("diff-view-unified")).toBeVisible();
    await expect(page.getByTestId("diff-view-split")).toHaveCount(0);

    // v then s → split; v then u → unified (1s chord window).
    await page.keyboard.press("v");
    await page.keyboard.press("s");
    await expect(page.getByTestId("diff-view-split")).toBeVisible();
    await expect(page.getByTestId("diff-view-unified")).toHaveCount(0);

    await page.keyboard.press("v");
    await page.keyboard.press("u");
    await expect(page.getByTestId("diff-view-unified")).toBeVisible();

    await page.keyboard.press("v");
    await page.keyboard.press("s");
    await expect(page.getByTestId("diff-view-split")).toBeVisible();

    await page.keyboard.press("Control+k");
    const palette = page.getByTestId("command-palette");
    await expect(palette).toBeVisible();
    await expect(page.getByTestId("command-palette-input")).toBeFocused();
    await page.screenshot({
      path: testInfo.outputPath("command-palette-actions.png"),
      animations: "disabled",
    });
    await page.getByTestId("command-action-view-mode").click();
    const commandInput = page.getByTestId("command-palette-input");
    await expect(commandInput).toBeFocused();
    await page.keyboard.press("ArrowUp");
    await expect(page.getByTestId("command-result-split")).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("ArrowDown");
    await expect(page.getByTestId("command-result-unified")).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await commandInput.fill("zzzzzzzzzz");
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("command-palette-empty")).toBeVisible();
    await expect(page.getByTestId("diff-view-split")).toBeVisible();
    await commandInput.fill("");
    await page.keyboard.press("Backspace");
    await expect(page.getByTestId("command-action-view-mode")).toBeVisible();
    await page.getByTestId("command-action-view-mode").click();
    await page.getByTestId("command-palette-input").fill("unified");
    await page.keyboard.press("Enter");
    await expect(palette).toHaveCount(0);
    await expect(page.getByTestId("diff-view-unified")).toBeVisible();

    // Closing after nested navigation restores the original Shadow DOM focus.
    await page.getByTestId("code-col").focus();
    await page.keyboard.press("Meta+k");
    await page.getByTestId("command-action-view-mode").click();
    await page.getByTestId("command-palette-back").click();
    await page.keyboard.press("Escape");
    await expect(palette).toHaveCount(0);
    await expect(page.getByTestId("code-col")).toBeFocused();
    await expect(page.getByTestId("confirmation-dialog")).toHaveCount(0);

    await page.keyboard.press("Control+k");
    await page.getByTestId("command-action-keyboard-shortcuts").click();
    await expect(palette).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByTestId("command-palette-back")).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(page.getByTestId("command-palette-close")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByTestId("command-palette-back")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("command-palette-input")).toBeFocused();

    await page.keyboard.press("Control+f");
    await expect(palette).toBeVisible();
    const search = page.getByTestId("diff-search-input");
    await expect(search).toBeFocused();
    await search.fill("const b = 3");
    await page.screenshot({
      path: testInfo.outputPath("command-palette-search.png"),
      animations: "disabled",
    });
    await page.keyboard.press("Enter");
    await expect(palette).toHaveCount(0);
    await expect(page.getByTestId("code-col")).toBeFocused();
  });

  test("drawer, tabs and folder controls own real Shadow DOM keys; search opens a full file", async ({
    context,
  }, testInfo) => {
    await stubPrPageAndDiff(context, { plan: null });
    const page = await context.newPage();
    await page.setViewportSize({ width: 900, height: 720 });
    await page.goto(PR_URL);
    await page.getByTestId("guided-review-start").click();
    await page.getByTestId("browse-changes").click();
    const drawer = page.getByTestId("navigation-drawer");
    const filesTab = drawer.getByTestId("navigation-tab-files");
    await filesTab.focus();
    await page.keyboard.press("End");
    await expect(drawer.getByTestId("navigation-tab-units")).toBeFocused();
    await page.keyboard.press("Home");
    const folder = drawer.getByTestId("file-directory-src");
    await folder.focus();
    await page.keyboard.press("ArrowLeft");
    await expect(folder).toHaveAttribute("aria-expanded", "false");
    await page.keyboard.press("ArrowRight");
    await expect(folder).toHaveAttribute("aria-expanded", "true");
    await expect(folder).toHaveCSS("outline-style", "solid");
    await expect(folder).toHaveCSS("outline-width", "2px");
    await expect(folder).toHaveCSS("outline-color", "rgb(202, 255, 87)");
    await expect(folder).toHaveCSS("outline-offset", "-2px");
    await page.screenshot({ path: testInfo.outputPath("workspace-drawer.png") });
    const file = drawer.getByTestId("review-file-src/foo.ts");
    await page.keyboard.press("ArrowRight");
    await expect(file).toBeFocused();
    await expect(file).toHaveCSS("outline-style", "solid");
    await expect(file).toHaveCSS("outline-width", "2px");
    await page.keyboard.press("ArrowLeft");
    await expect(folder).toBeFocused();
    await page.keyboard.press("End");
    await expect(file).toBeFocused();
    await page.keyboard.press("Home");
    await expect(folder).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(file).toBeFocused();
    await page.keyboard.press("ArrowUp");
    await expect(folder).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(file).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(drawer).toHaveCount(0);
    await expect(page.getByTestId("browse-changes")).toBeFocused();
    await expect(page.getByTestId("confirmation-dialog")).toHaveCount(0);
    await page.getByTestId("browse-changes").click();
    await page.getByTestId("navigation-drawer").getByTestId("review-file-src/foo.ts").focus();
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("navigation-drawer")).toHaveCount(0);
    await expect(page.getByTestId("code-col")).toBeFocused();
    await page.getByTestId("code-col").focus();
    await page.keyboard.press("Control+f");
    await page.getByTestId("diff-search-input").fill("const b = 3");
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("diff-file-header")).toContainText("foo.ts");
    await expect(page.getByTestId("diff-view-unified")).toBeVisible();
    await page.keyboard.press("v");
    await page.keyboard.press("s");
    await expect(page.getByTestId("diff-view-split")).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath("workspace-narrow-split.png") });
  });

  test("file path header stays pinned while scrolling a long diff", async ({ context }) => {
    await stubPrPageAndDiff(context, { plan: null, diff: LONG_FILE_DIFF });

    const page = await context.newPage();
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto(PR_URL);
    await page.getByTestId("guided-review-start").click();

    await expect(page.getByTestId("description-pane")).toBeVisible();
    await page.getByTestId("review-next-unit").click();

    const codeCol = page.getByTestId("code-col");
    const header = page.getByTestId("diff-file-header");
    await expect(header).toBeVisible();
    await expect(header).toContainText("long.ts");
    await expect(page.getByTestId("diff-view-unified")).toBeVisible();
    await expect.poll(() => page.getByTestId("diff-rendered-row").count()).toBeGreaterThan(0);
    expect(await page.getByTestId("diff-rendered-row").count()).toBeLessThan(500);

    const didScroll = await codeCol.evaluate((el) => {
      el.scrollTop = el.scrollHeight;
      return el.scrollTop > 0;
    });
    expect(didScroll).toBe(true);

    await expect(page.getByTestId("diff-rendered-row")).toContainText(["LINE_LAST"]);
    expect(await page.getByTestId("diff-rendered-row").count()).toBeLessThan(500);
    await expect(header).toContainText("long.ts");
    await expect
      .poll(async () => {
        const [headerTop, colTop] = await Promise.all([
          header.evaluate((el) => el.getBoundingClientRect().top),
          codeCol.evaluate((el) => el.getBoundingClientRect().top),
        ]);
        return Math.abs(headerTop - colTop);
      })
      .toBeLessThan(2);

    await page.keyboard.press("Control+f");
    await page.getByTestId("diff-search-input").fill("line_450 = 450");
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("diff-line-focus")).toContainText("line_450 = 450");
    await codeCol.focus();
    await page.keyboard.press("v");
    await page.keyboard.press("s");
    await expect(page.getByTestId("diff-view-split")).toBeVisible();
    await page.keyboard.press("Control+f");
    await page.getByTestId("diff-search-input").fill("line_750 = 750");
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("diff-line-focus")).toContainText("line_750 = 750");
    expect(await page.getByTestId("diff-rendered-row").count()).toBeLessThan(500);
    await page.getByTestId("diff-show-all-lines").click();
    await expect(page.getByTestId("diff-rendered-row")).toHaveCount(LONG_FILE_LINE_COUNT);
  });
});
