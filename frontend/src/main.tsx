import { createReactApp } from "@pattern-stack/frontend-patterns";
import "@pattern-stack/frontend-patterns/styles";
import "./app/theme-chalky-primary.css";
import "./app/theme-chalkboard.css";
import { navigation } from "./app/navigation";
import { routes } from "./app/routes";
import { ReauthShell } from "./features/auth";

/**
 * Auth config note: the pkg's `AppLayout` invokes `useAuth` unconditionally,
 * so `enableAuth: false` throws "useAuth must be used within an AuthProvider"
 * in `0.2.0-alpha.11`. Workaround: keep auth enabled but set mode to 'none'
 * — this wraps the tree in `NoAuthProvider` (pass-through). Follow-up:
 * upstream issue to either honor `enableAuth: false` without the useAuth
 * call, or make `NoAuthProvider` the default when auth isn't configured.
 */
// AppHeader: branded chrome via @pattern-stack/frontend-patterns@0.2.0-alpha.12's
// consumer-overridable header config. DESIGN-7 (#69 — TopBar) will replace this
// with a fully custom topbar (entity search + time-range pill + live indicator);
// until then this gives us correct branding and an entity-search placeholder.
const app = createReactApp({
  title: "Sales Patterns — Jobs & Events",
  description: "Observability viewer for jobs, events, and correlations",
  theme: "chalky-primary",
  auth: { mode: "none" },
  navigation,
  header: {
    branding: { title: "Sales Patterns" },
    searchPlaceholder: "find by correlation / event / job id…",
    showConnectionStatus: false,
    showUserMenu: false,
  },
});

// AUTH-12: ReauthShell wraps every route so the broken-integration banner +
// reauth-toast subscriber are global. When DESIGN-7 (TopBar) lands the
// shell sits BELOW the topbar and ABOVE the route content — for now the
// pkg owns the topbar slot and we wrap at the route-content boundary.
for (const { path, component } of routes) {
  app.addRoutes(path, <ReauthShell>{component}</ReauthShell>);
}

app.mount("root");
