import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { OAuthCallbackPage } from "../../../../features/auth/pages/OAuthCallbackPage";

// Capture navigation calls without pulling in the real router stack.
const navigateSpy = vi.fn();
vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual<typeof import("react-router-dom")>(
    "react-router-dom",
  );
  return {
    ...actual,
    useNavigate: () => navigateSpy,
  };
});

function renderAt(initialEntry: string) {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route
          path="/auth/callback/:provider"
          element={<OAuthCallbackPage />}
        />
        <Route path="*" element={<div data-testid="other-route" />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("OAuthCallbackPage", () => {
  beforeEach(() => {
    navigateSpy.mockReset();
  });

  afterEach(() => {
    // Always restore real timers in case a test opted into fake ones.
    vi.useRealTimers();
  });

  it("renders PENDING state when ?status is missing", () => {
    renderAt("/auth/callback/hubspot-crm");
    const page = screen.getByTestId("oauth-callback-page");
    expect(page).toHaveAttribute("data-status", "pending");
    expect(screen.getByTestId("oauth-callback-heading")).toHaveTextContent(
      "Connecting to HubSpot",
    );
  });

  it("renders PENDING with explicit ?status=pending", () => {
    renderAt("/auth/callback/salesforce-crm?status=pending");
    expect(screen.getByTestId("oauth-callback-page")).toHaveAttribute(
      "data-status",
      "pending",
    );
    expect(screen.getByTestId("oauth-callback-heading")).toHaveTextContent(
      "Connecting to Salesforce",
    );
  });

  it("renders SUCCESS and auto-redirects after 1.5s", () => {
    vi.useFakeTimers();
    renderAt("/auth/callback/hubspot-crm?status=success");
    expect(screen.getByTestId("oauth-callback-heading")).toHaveTextContent(
      "HubSpot connected",
    );
    expect(
      screen.getByTestId("oauth-callback-success-body"),
    ).toBeInTheDocument();

    expect(navigateSpy).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(1500);
    });
    expect(navigateSpy).toHaveBeenCalledTimes(1);
    expect(navigateSpy).toHaveBeenCalledWith("/settings/integrations");
  });

  it("cancels the redirect timer on unmount", () => {
    vi.useFakeTimers();
    const { unmount } = renderAt("/auth/callback/hubspot-crm?status=success");
    unmount();
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(navigateSpy).not.toHaveBeenCalled();
  });

  it("renders ERROR with sanitized message + working buttons", async () => {
    const user = userEvent.setup();
    renderAt(
      "/auth/callback/hubspot-crm?status=error&error=token%20refresh%20failed",
    );
    expect(screen.getByTestId("oauth-callback-heading")).toHaveTextContent(
      "Connection failed",
    );
    expect(screen.getByTestId("oauth-callback-error")).toHaveTextContent(
      "token refresh failed",
    );

    await user.click(screen.getByTestId("oauth-callback-retry"));
    expect(navigateSpy).toHaveBeenCalledWith(
      "/auth/oauth/start?provider=hubspot-crm",
    );

    navigateSpy.mockReset();
    await user.click(screen.getByTestId("oauth-callback-back"));
    expect(navigateSpy).toHaveBeenCalledWith("/settings/integrations");
  });

  it("strips control chars from ?error and collapses whitespace", () => {
    // Build the noisy string from char codes so the source file stays free
    // of literal control bytes.
    const NUL = String.fromCharCode(0);
    const NEWLINE = String.fromCharCode(10);
    const TAB = String.fromCharCode(9);
    const noisy = `evil${NUL}message${NEWLINE}with${TAB}tabs`;
    renderAt(
      `/auth/callback/hubspot-crm?status=error&error=${encodeURIComponent(noisy)}`,
    );
    const text =
      screen.getByTestId("oauth-callback-error").textContent ?? "";
    expect(text).not.toContain(NUL);
    expect(text).not.toContain(NEWLINE);
    expect(text).not.toContain(TAB);
    expect(text).toBe("evil message with tabs");
  });

  it("falls back to ERROR for unknown provider", () => {
    renderAt("/auth/callback/not-a-real-provider?status=success");
    expect(screen.getByTestId("oauth-callback-page")).toHaveAttribute(
      "data-status",
      "error",
    );
    expect(screen.getByTestId("oauth-callback-error")).toHaveTextContent(
      "Unknown provider",
    );
    // No "Try again" button when the provider is unknown — there's nothing
    // to retry to.
    expect(screen.queryByTestId("oauth-callback-retry")).toBeNull();
    expect(screen.getByTestId("oauth-callback-back")).toBeInTheDocument();
  });

  it("ignores junk ?status values and treats as PENDING", () => {
    renderAt("/auth/callback/hubspot-crm?status=garbage");
    expect(screen.getByTestId("oauth-callback-page")).toHaveAttribute(
      "data-status",
      "pending",
    );
  });
});
