import { readFileSync } from "node:fs";
import { defineConfig } from "vite";
import { configDefaults } from "vitest/config";
import react from "@vitejs/plugin-react";

// @ts-expect-error process is a nodejs global
const host = process.env.TAURI_DEV_HOST;

// https://vite.dev/config/
// The name in index.html, for the moment before the app can read its language
// files (and for a web engine too old to start it): from the English file, as
// every place that cannot read the language files has it.
const appNameInHtml = {
  name: 'app-name-in-html',
  transformIndexHtml: {
    order: 'pre' as const,
    handler: (html: string) =>
      html.replaceAll(
        '%APP_NAME%',
        (JSON.parse(readFileSync('languages/en.json', 'utf-8')) as Record<string, string>)['app.name']
      ),
  },
};

export default defineConfig(async () => ({
  plugins: [react(), appNameInHtml],

  // guessit-js reads process.env.DEBUG_* debug flags, which do not exist in a
  // webview — the bare reference throws "process is not defined" on the first
  // parse. It is only ever read for those flags (no other process usage in the
  // bundle), so an empty object is a complete substitute.
  //
  // Must be `{}` and not `({})`: esbuild requires a define value to be a JS
  // literal or an entity name and rejects the parenthesised form outright with
  // "Invalid define value". `vite dev` never validates it, so the parenthesised
  // version worked in development while `vite build` — and therefore
  // `tauri build` — could not produce a bundle at all.
  define: {
    'process.env': '{}',
  },

  // guessit-js tells its rules apart by class name (`constructor.name`). A
  // minifier that renames classes makes the built app read names differently
  // from the tests (the words after `S01E05` became the show's name). Applies
  // to the parse worker's build too; `scripts/check-parser-build.mjs` checks it.
  esbuild: {
    keepNames: true,
  },

  // The parse worker (src/library/parse.worker.ts) is a module worker so it
  // can load guessit with a dynamic import. Vite's default worker format,
  // iife, cannot split code and fails the build on exactly that.
  worker: {
    format: 'es',
  },

  // Claude Code's worktrees live under .claude/ — whole copies of the
  // project, each with its own tests. Left in, `vitest run` ran every copy's
  // tests as well as these (over a thousand files instead of a few hundred).
  test: {
    // notes/ is a separate, private clone: its review scripts are not this project's tests.
    // scripts/**/*.test.mjs run under `node --test`, not vitest.
    exclude: [...configDefaults.exclude, '.claude/**', 'notes/**', 'scripts/**'],
  },

  // Vite options tailored for Tauri development and only applied in `tauri dev` or `tauri build`
  //
  // 1. prevent Vite from obscuring rust errors
  clearScreen: false,
  // 2. tauri expects a fixed port, fail if that port is not available
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: "ws",
          host,
          port: 1421,
        }
      : undefined,
    watch: {
      // 3. tell Vite to ignore watching `src-tauri`, and Claude Code's
      //    worktrees (whole copies of the project under .claude/)
      ignored: ["**/src-tauri/**", "**/.claude/**"],
    },
  },
}));
