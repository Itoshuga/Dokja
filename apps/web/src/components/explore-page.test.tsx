import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ExplorePage } from "@/components/explore-page";

const mocks = vi.hoisted(() => ({
  replace: vi.fn(),
  push: vi.fn(),
  useQuery: vi.fn(),
  mutate: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mocks.replace, push: mocks.push }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@tanstack/react-query", () => ({
  useQuery: mocks.useQuery,
  useMutation: () => ({
    mutate: mocks.mutate,
    isPending: false,
    isError: false,
  }),
}));

describe("ExplorePage", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mocks.replace.mockReset();
    mocks.useQuery.mockReset();
    mocks.useQuery.mockReturnValue({
      isPending: false,
      isError: false,
      data: { data: [] },
    });
  });

  it("debounces search and stores it in the URL", () => {
    render(<ExplorePage />);
    fireEvent.change(screen.getByRole("searchbox"), {
      target: { value: "solo" },
    });
    expect(mocks.replace).not.toHaveBeenCalledWith(
      "/explore?q=solo",
      expect.anything(),
    );
    act(() => vi.advanceTimersByTime(320));
    expect(mocks.replace).toHaveBeenCalledWith("/explore?q=solo", {
      scroll: false,
    });
  });

  it("does not rewrite an already synchronized URL", () => {
    vi.mocked(
      // Le mock de navigation retourne une nouvelle instance, comme Next.
      // La garde repose donc uniquement sur la valeur de q.
      mocks.useQuery,
    ).mockReturnValue({
      isPending: false,
      isError: false,
      data: { data: [] },
    });
    render(<ExplorePage />);
    act(() => vi.advanceTimersByTime(320));
    expect(mocks.replace).not.toHaveBeenCalled();
  });

  it("clears the search with Escape", () => {
    render(<ExplorePage />);
    const searchbox = screen.getByRole("searchbox");
    fireEvent.change(searchbox, { target: { value: "solo" } });
    fireEvent.keyDown(searchbox, { key: "Escape" });
    expect((searchbox as HTMLInputElement).value).toBe("");
  });
});
