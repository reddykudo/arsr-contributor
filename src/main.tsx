/// <reference types="vite/client" />

// Keep public profiles and checkout independent of dashboard sessions and styles.
const path = location.pathname.replace(/\/$/, "");
if (
  /^\/contributor\/(login|dashboard|profile|bank|password|transactions(?:\/[^/]+)?)$/.test(
    path,
  )
) {
  document.title = "ARSR Contributor Dashboard";
  void import("./features/dashboard/main");
} else {
  void import("./public");
}
