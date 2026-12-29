import type React from "react";

/** Heading entry exported as `toc` by each MDX page. */
export type TocEntry = { id: string; label: string; level: 2 | 3 };

export type DocsPage = {
  /** Unique content slug. Defaults to /docs; the empty slug is the docs index. */
  slug: string;
  title: string;
  /** Optional search title; keep manual navigation labels concise. */
  seoTitle?: string;
  /** Meta description and social card text. Full sentence. */
  description: string;
  /** ISO date for TechArticle metadata and sitemap freshness. */
  lastModified: string;
  /** Short, dry blurb for the docs index listing. Sentence fragment. */
  blurb?: string;
  /** Sidebar group heading. Pages sharing a section must be adjacent. */
  section: string;
  /**
   * MDX loader for the content route. The index page has none — `app/docs/page.tsx`
   * imports `content/help/index.mdx` directly.
   */
  load?: () => Promise<{ default: React.ComponentType; toc?: TocEntry[] }>;
};

/**
 * Every docs page, in sidebar and prev/next order. This is the only place the
 * content table of contents is written down: sidebar, breadcrumbs, pager, route
 * generation, page metadata, and the index listing all read from here.
 */
export const DOCS_PAGES: DocsPage[] = [
  {
    slug: "",
    section: "Getting Started",
    title: "Introduction",
    description:
      "Learn what Guided Review does across GitHub pull requests and local git diffs, how it creates an ordered walkthrough, and where to start.",
    lastModified: "2026-09-06",
  },
  {
    slug: "why",
    section: "Getting Started",
    title: "Why",
    seoTitle: "Why AI-generated code still needs a human review | Guided Review",
    description:
      "What changes when an agent wrote the diff, and what Guided Review does not do for you.",
    lastModified: "2026-10-21",
    blurb: "why reading code matters more when AI writes it",
    load: () => import("@web/content/help/why.mdx"),
  },
  {
    slug: "install",
    section: "Getting Started",
    title: "Install",
    description:
      "Install Guided Review for GitHub pull requests or local git diffs, then choose the Chrome extension or CLI workflow that fits your review.",
    lastModified: "2026-10-22",
    blurb: "CLI or Chrome extension — same engine, pick a host",
    load: () => import("@web/content/help/install.mdx"),
  },
  {
    slug: "chrome-extension",
    section: "Apps",
    title: "Chrome Extension",
    seoTitle: "GitHub pull request review extension | Guided Review",
    description:
      "Start Guided Review on a github.com PR. Your key, your provider. Draft comments and submit from the overlay.",
    lastModified: "2026-10-08",
    blurb: "Install from the Web Store, then Start Guided Review on a PR",
    load: () => import("@web/content/help/chrome-extension.mdx"),
  },
  {
    slug: "cli",
    section: "Apps",
    title: "CLI",
    seoTitle: "Review Git branches and commit changes | Guided Review CLI",
    description:
      "Show changes and changed files in a Git commit with git show, then review the patch in Guided Review CLI. Branch and working-tree scopes, setup, and flags.",
    lastModified: "2026-11-25",
    blurb: "npx @guided-review/cli for local branch, commit, or working-tree diffs",
    load: () => import("@web/content/help/cli.mdx"),
  },
  {
    slug: "configure-provider",
    section: "Setup",
    title: "Configure AI provider",
    description:
      "Configure Anthropic, OpenAI, or Grok for Guided Review, add your API key in the extension or CLI, choose a model, and understand usage costs.",
    lastModified: "2026-10-28",
    blurb: "API keys for extension and CLI, models, and usage cost",
    load: () => import("@web/content/help/configure-provider.mdx"),
  },
  {
    slug: "connect-github",
    section: "Setup",
    title: "Connect GitHub",
    seoTitle: "GitHub OAuth permissions and connection | Guided Review",
    description:
      "Connect Guided Review to GitHub, understand repo and read:user OAuth scopes, and learn how Disconnect differs from revoking access on GitHub.",
    lastModified: "2026-11-27",
    blurb: "optional GitHub auth, OAuth permissions, and revoking access",
    load: () => import("@web/content/help/connect-github.mdx"),
  },
  {
    slug: "first-review",
    section: "Product",
    title: "Your first review",
    seoTitle: "How to review a GitHub pull request | Guided Review",
    description:
      "Review a GitHub pull request: inspect Files changed, verify behavior, then use Guided Review’s overlay to follow review units, draft comments, and submit.",
    lastModified: "2026-11-19",
    blurb: "from a PR page to walking and searching units",
    load: () => import("@web/content/help/first-review.mdx"),
  },
  {
    slug: "reading-the-overlay",
    section: "Product",
    title: "Reading the overlay",
    seoTitle: "How to read a unified diff and split view | Guided Review",
    description:
      "Read a unified diff with a worked Git patch example, understand hunk headers and line numbers, and choose unified or split view in Guided Review.",
    lastModified: "2026-11-24",
    blurb: "layout of the review UI for extension and CLI",
    load: () => import("@web/content/help/reading-the-overlay.mdx"),
  },
  {
    slug: "how-it-works",
    section: "Product",
    title: "How a review plan works",
    seoTitle: "Code walkthrough: example and review plan | Guided Review",
    description:
      "Learn what a code walkthrough is, trace a pagination example, and see how Guided Review builds review units from real diffs while you decide what to approve.",
    lastModified: "2026-11-30",
    blurb: "units, chunking, no-AI fallback, and what the model may invent",
    load: () => import("@web/content/help/how-it-works.mdx"),
  },
  {
    slug: "images-and-binaries",
    section: "Product",
    title: "Images & binary files",
    seoTitle: "GitHub image diffs and binary file reviews | Guided Review",
    description:
      "Compare image changes on GitHub with 2-up, swipe, and onion skin, then review assets, previews, and binary files in Guided Review.",
    lastModified: "2026-11-22",
    blurb: "GitHub image comparison, overlay previews, and binary file review",
    load: () => import("@web/content/help/images-and-binaries.mdx"),
  },
  {
    slug: "leave-comments",
    section: "Product",
    title: "Leave line comments",
    seoTitle: "Code review comments: examples and drafting | Guided Review",
    description:
      "Write code review comments with examples and a copyable template. Learn GitHub suggested changes, then draft and submit feedback in Guided Review.",
    lastModified: "2026-12-09",
    blurb: "comment examples, a copyable template, and line drafts",
    load: () => import("@web/content/help/leave-comments.mdx"),
  },
  {
    slug: "generate-prompt",
    section: "Product",
    title: "Generate Prompt",
    description:
      "Turn local Guided Review notes into a focused coding-agent prompt, copy it from the CLI, and keep review decisions in human hands.",
    lastModified: "2026-10-28",
    blurb: "clipboard prompt from local notes for a coding agent",
    load: () => import("@web/content/help/generate-prompt.mdx"),
  },
  {
    slug: "submit-review",
    section: "Product",
    title: "Submit a review",
    seoTitle: "Approve or request changes on GitHub | Guided Review",
    description:
      "How to approve a GitHub pull request, request changes, or comment. Includes Guided Review submission steps and why a review may not unblock merging.",
    lastModified: "2026-11-18",
    blurb: "Comment / Approve / Request Changes from the extension",
    load: () => import("@web/content/help/submit-review.mdx"),
  },
  {
    slug: "keyboard-shortcuts",
    section: "Product",
    title: "Keyboard shortcuts",
    description:
      "Keyboard-first shortcuts for review navigation, diff search, unified/split view, comments, submit, and the local CLI UI.",
    lastModified: "2026-10-28",
    blurb: "navigate, search, comment, submit, and CLI extras",
    load: () => import("@web/content/help/keyboard-shortcuts.mdx"),
  },
  {
    slug: "troubleshooting",
    section: "Help",
    title: "Troubleshooting",
    seoTitle: "Git diff missing files and provider errors | Guided Review",
    description:
      "Find untracked files missing from git diff, inspect new files without staging, and fix Guided Review provider, GitHub connection, and local CLI errors.",
    lastModified: "2026-11-29",
    blurb: "common failures and fixes for extension and CLI",
    load: () => import("@web/content/help/troubleshooting.mdx"),
  },
  {
    slug: "faq",
    section: "Help",
    title: "FAQ",
    description:
      "Answers about Guided Review setup, privacy, provider costs, GitHub access, the Chrome extension, local CLI, and what the AI does.",
    lastModified: "2026-10-22",
    blurb: "free, cost, tracking, extension vs CLI, what the AI does",
    load: () => import("@web/content/help/faq.mdx"),
  },
  {
    slug: "privacy-and-data",
    section: "Trust",
    title: "Privacy & data",
    seoTitle: "Code review tool that does not upload your diff | Guided Review",
    description:
      "No product backend. Diffs and keys go to your AI provider and, for the extension, GitHub. Not stored by Guided Review.",
    lastModified: "2026-10-28",
    blurb: "what leaves your machine, what stays, and how to clear it",
    load: () => import("@web/content/help/privacy-and-data.mdx"),
  },
];

/** Path for a docs slug (`""` → `/docs`). */
export function docsPath(slug: string): string {
  return slug ? `/docs/${slug}` : "/docs";
}

export function findDocsPage(slug: string): DocsPage | undefined {
  return DOCS_PAGES.find((page) => page.slug === slug);
}
