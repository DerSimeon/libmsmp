/** @type {import("@commitlint/types").UserConfig} */
export default {
  extends: ["@commitlint/config-conventional"],
  rules: {
    // Allow the package names as scopes plus common ones.
    "scope-enum": [
      1,
      "always",
      ["core", "nuxt", "ci", "deps", "release", "repo", "docs"],
    ],
  },
};
