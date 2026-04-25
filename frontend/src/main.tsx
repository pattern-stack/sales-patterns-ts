import { createReactApp } from "@pattern-stack/frontend-patterns";
import "@pattern-stack/frontend-patterns/styles";
import "./app/theme-chalky-primary.css";
import "./app/theme-chalkboard.css";
import { navigation } from "./app/navigation";
import { routes } from "./app/routes";

/**
 * Auth config note: the pkg's `AppLayout` invokes `useAuth` unconditionally,
 * so `enableAuth: false` throws "useAuth must be used within an AuthProvider"
 * in `0.2.0-alpha.11`. Workaround: keep auth enabled but set mode to 'none'
 * — this wraps the tree in `NoAuthProvider` (pass-through). Follow-up:
 * upstream issue to either honor `enableAuth: false` without the useAuth
 * call, or make `NoAuthProvider` the default when auth isn't configured.
 */
// TODO(upstream-frontend-patterns): AppHeader's "Frontend Template / Trial Mode" badge
// and "Search models, tests, jobs, components..." global search are hardcoded with no
// consumer-overridable props. Fix requires upstream @pattern-stack/frontend-patterns change.
// Tracked in Pass D audit — pattern-stack/sales-patterns-ts#47.
const app = createReactApp({
  title: "Dealbrain — Jobs & Events",
  description: "Observability viewer for jobs, events, and correlations",
  theme: "chalky-primary",
  auth: { mode: "none" },
  navigation,
});

for (const { path, component } of routes) {
  app.addRoutes(path, component);
}

app.mount("root");
