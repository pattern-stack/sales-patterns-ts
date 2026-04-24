import "@testing-library/jest-dom/vitest";
import { beforeEach, vi } from "vitest";

// jsdom doesn't implement these; atoms/organisms call them unguardedly.
if (!Element.prototype.scrollIntoView) {
  Element.prototype.scrollIntoView = vi.fn();
}

beforeEach(() => {
  document.documentElement.dataset.theme = "chalky-primary";

  if (!navigator.clipboard) {
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: vi.fn(() => Promise.resolve()) },
      writable: true,
      configurable: true,
    });
  }
});
