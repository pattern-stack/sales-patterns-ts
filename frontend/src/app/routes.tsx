import type { ReactNode } from "react";
import { OverviewPage } from "../pages/OverviewPage";
import { EventsPage } from "../pages/EventsPage";
import { JobsPage } from "../pages/JobsPage";
import { ComingSoonPage } from "../pages/ComingSoonPage";
import { ShowcasePage } from "../pages/_ShowcasePage";
import { CorrelationTraceDrawerMount } from "../organisms/CorrelationTraceDrawerMount";
import {
  IntegrationsIndexPage,
  IntegrationDetailPage,
  OAuthCallbackPage,
} from "../features/auth";
import { SettingsPage } from "../features/settings/pages/SettingsPage";

interface RouteEntry {
  path: string;
  component: ReactNode;
}

/**
 * Every route wraps its page in a fragment that also mounts the correlation
 * drawer. The drawer reads `?corr=<uuid>` from the URL and opens as an
 * overlay on any route — globally deep-linkable.
 *
 * A1 ships `CorrelationTraceDrawerMount` as a null-returning stub; A3 fills
 * it in without touching this file or `main.tsx`.
 *
 * Note: `/` is owned by the pkg factory's `<Route index>` — we do NOT
 * register a route at `/`. Users land on `/overview` via nav click. The
 * pkg's DefaultHome is the index landing; we could replace it via a pkg
 * API if/when one is exposed (follow-up — see PR body).
 */
export const routes: RouteEntry[] = [
  // Dev-only design vocabulary showcase — zero cost in production builds
  ...(import.meta.env.DEV
    ? [{ path: "/_showcase", component: <ShowcasePage /> }]
    : []),
  {
    path: "/overview",
    component: (
      <>
        <OverviewPage />
        <CorrelationTraceDrawerMount />
      </>
    ),
  },
  {
    path: "/events",
    component: (
      <>
        <EventsPage />
        <CorrelationTraceDrawerMount />
      </>
    ),
  },
  {
    path: "/jobs",
    component: (
      <>
        <JobsPage />
        <CorrelationTraceDrawerMount />
      </>
    ),
  },
  {
    path: "/pools",
    component: (
      <>
        <ComingSoonPage title="Pools" />
        <CorrelationTraceDrawerMount />
      </>
    ),
  },
  {
    path: "/bridge",
    component: (
      <>
        <ComingSoonPage title="Bridge" />
        <CorrelationTraceDrawerMount />
      </>
    ),
  },
  {
    path: "/settings",
    component: (
      <>
        <SettingsPage />
        <CorrelationTraceDrawerMount />
      </>
    ),
  },
  {
    path: "/settings/integrations",
    component: (
      <>
        <IntegrationsIndexPage />
        <CorrelationTraceDrawerMount />
      </>
    ),
  },
  {
    path: "/settings/integrations/:id",
    component: (
      <>
        <IntegrationDetailPage />
        <CorrelationTraceDrawerMount />
      </>
    ),
  },
  {
    path: "/auth/callback/:provider",
    component: (
      <>
        <OAuthCallbackPage />
        <CorrelationTraceDrawerMount />
      </>
    ),
  },
];
