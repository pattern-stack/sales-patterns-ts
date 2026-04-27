import type { NavigationConfig } from "@pattern-stack/frontend-patterns";

export const navigation: NavigationConfig = {
  logo: "Jobs & Events",
  defaultExpanded: true,
  items: [
    {
      value: "overview",
      label: "Overview",
      path: "/overview",
      icon: "Layout",
      category: 1,
    },
    {
      value: "events",
      label: "Events",
      path: "/events",
      icon: "Activity",
      category: 5,
    },
    {
      value: "jobs",
      label: "Jobs",
      path: "/jobs",
      icon: "Clock",
      category: 8,
    },
    {
      value: "pools",
      label: "Pools",
      path: "/pools",
      icon: "Database",
      category: 2,
    },
    {
      value: "bridge",
      label: "Bridge",
      path: "/bridge",
      icon: "Share",
      category: 3,
    },
    {
      value: "settings",
      label: "Settings",
      path: "/settings",
      icon: "Settings",
      category: 9,
    },
  ],
};
