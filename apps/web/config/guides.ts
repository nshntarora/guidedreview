import type { Article } from "@web/config/articles";

export const GUIDES: Article[] = [
  {
    slug: "pull-request-description",
    coverImage: "/assets/guides/pull-request-description/cover.svg",
    path: "/guides/pull-request-description",
    title: "Pull request description: template and example",
    seoTitle: "Pull request description template | Guided Review",
    description:
      "Copy a pull request description template, adapt a worked example, and add it to GitHub. Give reviewers intent, test evidence, and specific questions to check.",
    lastModified: "2026-11-21",
    load: () => import("@web/content/guides/pull-request-description.mdx"),
  },
  {
    slug: "code-review-prompt",
    coverImage: "/assets/guides/code-review-prompt/cover.webp",
    path: "/guides/code-review-prompt",
    title: "Code review prompt for AI-assisted pull request reviews",
    seoTitle: "Code review prompt with a worked example | Guided Review",
    description:
      "A copyable AI code review prompt with context fields, evidence requirements, a worked retry example, and checks for verifying the response before acting.",
    lastModified: "2026-11-16",
    load: () => import("@web/content/guides/code-review-prompt.mdx"),
  },
  {
    slug: "code-review-checklist",
    coverImage: "/assets/guides/code-review-checklist/cover.webp",
    path: "/guides/code-review-checklist",
    title: "Code review checklist for pull requests",
    seoTitle: "Code review checklist for pull requests | Guided Review",
    description:
      "A copyable pull request review checklist for correctness, tests, maintainability, security, and rollout, with examples of the evidence to check before approving.",
    lastModified: "2026-11-16",
    load: () => import("@web/content/guides/code-review-checklist.mdx"),
  },
  {
    slug: "code-review-checklist-security-best-practices",
    coverImage: "/assets/guides/code-review-checklist-security-best-practices/cover.webp",
    path: "/guides/code-review-checklist-security-best-practices",
    title: "Code review checklist: security best practices for pull requests",
    description:
      "A secure code review checklist for pull requests. Trace permissions, inputs, secrets, and failure paths, with practical examples and links to OWASP guidance.",
    lastModified: "2026-11-16",
    load: () => import("@web/content/guides/code-review-checklist-security-best-practices.mdx"),
  },
  {
    slug: "review-large-ai-generated-prs",
    coverImage: "/assets/guides/review-large-ai-generated-prs/cover.webp",
    path: "/guides/review-large-ai-generated-prs",
    title: "How to review a large AI-generated PR",
    description:
      "Review a large AI-generated PR across contracts, callers, and tests. Use git diff to ignore whitespace for one pass, then verify the full patch.",
    lastModified: "2026-11-28",
    load: () => import("@web/content/guides/review-large-ai-generated-prs.mdx"),
  },
  {
    slug: "guided-review-for-teams",
    coverImage: "/assets/guides/guided-review-for-teams/cover.webp",
    path: "/guides/guided-review-for-teams",
    title: "Using Guided Review in a team review workflow",
    seoTitle: "Team code review: draft PR to approval | Guided Review",
    description:
      "Move from a GitHub draft pull request to ready for review, then an independent reviewer pass. Keep test evidence and human approval decisions explicit.",
    lastModified: "2026-11-26",
    load: () => import("@web/content/guides/guided-review-for-teams.mdx"),
  },
  {
    slug: "keyboard-first-code-review",
    coverImage: "/assets/guides/keyboard-first-code-review/cover.webp",
    path: "/guides/keyboard-first-code-review",
    title: "A keyboard-first code review workflow",
    description:
      "Navigate review units, search the real diff, switch diff views, and draft comments with Guided Review keyboard shortcuts on GitHub or local git changes.",
    lastModified: "2026-10-27",
    load: () => import("@web/content/guides/keyboard-first-code-review.mdx"),
  },

  {
    slug: "review-ai-generated-pull-request",
    coverImage: "/assets/guides/review-ai-generated-pull-request/cover.webp",
    path: "/guides/review-ai-generated-pull-request",
    title: "How to review an AI-generated pull request",
    description:
      "Review AI-generated PRs by tracing intent, callers, and tests. Use Git word diffs to inspect a rename, then verify units and compatibility before approving.",
    lastModified: "2026-12-11",
    load: () => import("@web/content/guides/review-ai-generated-pull-request.mdx"),
  },
  {
    slug: "review-local-changes-before-pr",
    coverImage: "/assets/guides/review-local-changes-before-pr/cover.webp",
    path: "/guides/review-local-changes-before-pr",
    title: "Review local git changes before opening a PR",
    seoTitle: "Review local Git changes before a PR | Guided Review",
    description:
      "Compare Git diffs between branches with two dots or three, inspect staged and uncommitted changes, and review the right scope before opening a PR.",
    lastModified: "2026-11-23",
    load: () => import("@web/content/guides/review-local-changes-before-pr.mdx"),
  },
  {
    slug: "github-pr-review-extension",
    coverImage: "/assets/guides/github-pr-review-extension/cover.webp",
    path: "/guides/github-pr-review-extension",
    title: "A Chrome extension to review GitHub pull requests",
    description:
      "Follow a GitHub PR across types, callers, and tests in a Chrome overlay. Your provider key, the real diff, and comments you choose to submit.",
    lastModified: "2026-11-10",
    load: () => import("@web/content/guides/github-pr-review-extension.mdx"),
  },
  {
    slug: "byo-key-code-review",
    coverImage: "/assets/guides/byo-key-code-review/cover.webp",
    path: "/guides/byo-key-code-review",
    title: "Bring your own key to code review",
    description:
      "Your key tells you who pays for inference. Follow where Guided Review sends the diff, what stays local, and which actions make a model call.",
    lastModified: "2026-10-27",
    load: () => import("@web/content/guides/byo-key-code-review.mdx"),
  },
  {
    slug: "code-review-without-auto-approve",
    coverImage: "/assets/guides/code-review-without-auto-approve/cover.webp",
    path: "/guides/code-review-without-auto-approve",
    title: "AI code review that does not auto-approve",
    description:
      "A summary says invalid input is rejected. Which input? Read the condition and its test before choosing whether to approve.",
    lastModified: "2026-10-27",
    load: () => import("@web/content/guides/code-review-without-auto-approve.mdx"),
  },
];
