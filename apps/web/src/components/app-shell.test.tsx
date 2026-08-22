import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AppShell } from "@/components/app-shell";

const mocks = vi.hoisted(() => ({
  pathname: vi.fn(),
  notificationBell: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  usePathname: mocks.pathname,
}));
vi.mock("@/components/notification-bell", () => ({
  NotificationBell: () => {
    mocks.notificationBell();
    return <a href="/notifications">Notifications</a>;
  },
}));

describe("AppShell", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.pathname.mockReturnValue("/home");
  });

  it("keeps four primary destinations and leaves notifications in the header", () => {
    render(
      <AppShell>
        <p>Home content</p>
      </AppShell>,
    );

    for (const name of ["Accueil", "Bibliothèque", "Explorer", "Profil"]) {
      expect(screen.getAllByRole("link", { name })).toHaveLength(2);
    }
    expect(screen.queryByRole("link", { name: "Notifications" })).toBeNull();
    expect(mocks.notificationBell).not.toHaveBeenCalled();
  });

  it("shows the global notification bell outside Home", () => {
    mocks.pathname.mockReturnValue("/library");
    render(<AppShell>Library content</AppShell>);

    expect(screen.getByRole("link", { name: "Notifications" })).toBeTruthy();
    expect(mocks.notificationBell).toHaveBeenCalledOnce();
  });
});
