import { defineConfig } from "vitest/config";

const exclude = ["**/node_modules/**", "**/dist/**", "e2e/**"];

/** `*.test.ts` checks rules and data in Node. `*.test.tsx` draws components in a simulated browser. */
export default defineConfig({
  test: {
    coverage: {
      provider: "v8",
      include: ["packages/{model,screens,station-client,widget-sdk}/src/**", "apps/hmi/src/**"],
      exclude: ["**/*.css", "**/*.d.ts", "packages/model/src/testing.ts"],
      reporter: ["text-summary", "html", "lcov"],
    },
    projects: [
      {
        test: {
          name: "logic",
          environment: "node",
          include: ["packages/**/*.test.ts", "apps/**/*.test.ts"],
          exclude,
        },
      },
      {
        define: { __APP_VERSION__: JSON.stringify("9.9.9") },
        test: {
          name: "ui",
          environment: "jsdom",
          include: ["packages/**/*.test.tsx", "apps/**/*.test.tsx"],
          exclude,
          setupFiles: ["./testing/setup.ts"],
          unstubGlobals: true,
          restoreMocks: true,
        },
      },
    ],
  },
});
