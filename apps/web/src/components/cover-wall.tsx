"use client";

import { useQuery } from "@tanstack/react-query";
import type { CSSProperties } from "react";

import { CoverImage } from "@/components/cover-image";
import { getLandingCovers, queryKeys } from "@/lib/api";

type CoverDepth = "back" | "middle" | "front";

type CoverPosition = Readonly<{
  x: number;
  bottom: number;
  rotate: number;
  scale: number;
  layer: number;
  depth: CoverDepth;
}>;

type CoverSlot = Readonly<{
  desktop: CoverPosition;
  tablet?: CoverPosition;
  mobile?: CoverPosition;
}>;

type FanRow = Readonly<{
  bottom: number;
  lift: number;
  scale: number;
  layer: number;
  depth: CoverDepth;
}>;

type FanLayout = Readonly<{
  maxCovers: number;
  rowCapacity: number;
  stepX: number;
  angle: number;
  rows: readonly FanRow[];
}>;

type CoverVariables = CSSProperties & {
  "--cover-x": string;
  "--cover-bottom": string;
  "--cover-rotate": string;
  "--cover-scale": string;
  "--cover-layer": string;
  "--cover-tablet-x"?: string;
  "--cover-tablet-bottom"?: string;
  "--cover-tablet-rotate"?: string;
  "--cover-tablet-scale"?: string;
  "--cover-tablet-layer"?: string;
  "--cover-mobile-x"?: string;
  "--cover-mobile-bottom"?: string;
  "--cover-mobile-rotate"?: string;
  "--cover-mobile-scale"?: string;
  "--cover-mobile-layer"?: string;
};

const desktopFan: FanLayout = {
  maxCovers: 24,
  rowCapacity: 8,
  stepX: 13.8,
  angle: 10,
  rows: [
    { bottom: -62, lift: 30, scale: 1, layer: 30, depth: "front" },
    { bottom: 4, lift: 24, scale: 0.92, layer: 20, depth: "middle" },
    { bottom: 54, lift: 18, scale: 0.84, layer: 10, depth: "back" },
  ],
};

const tabletFan: FanLayout = {
  maxCovers: 16,
  rowCapacity: 8,
  stepX: 14.8,
  angle: 9,
  rows: [
    { bottom: -55, lift: 24, scale: 1, layer: 30, depth: "front" },
    { bottom: 20, lift: 18, scale: 0.88, layer: 20, depth: "middle" },
  ],
};

const mobileFan: FanLayout = {
  maxCovers: 8,
  rowCapacity: 8,
  stepX: 14.8,
  angle: 9,
  rows: [{ bottom: -14, lift: 26, scale: 1, layer: 30, depth: "front" }],
};

function createFan(count: number, layout: FanLayout) {
  const visibleCount = Math.min(count, layout.maxCovers);
  const positions: CoverPosition[] = [];
  let remaining = visibleCount;

  for (const row of layout.rows) {
    const rowCount = Math.min(remaining, layout.rowCapacity);
    if (rowCount === 0) break;

    const center = (rowCount - 1) / 2;
    const fullRowRadius = (layout.rowCapacity - 1) / 2;

    for (let index = 0; index < rowCount; index += 1) {
      const fanPosition = (index - center) / fullRowRadius;
      const arc = 1 - fanPosition ** 2;

      positions.push({
        x: 50 + (index - center) * layout.stepX,
        bottom: row.bottom + Math.round(arc * row.lift),
        rotate: fanPosition * layout.angle,
        scale: row.scale,
        layer: row.layer + Math.round(arc * 4),
        depth: row.depth,
      });
    }

    remaining -= rowCount;
  }

  return positions;
}

function createSlots(count: number): readonly CoverSlot[] {
  const desktop = createFan(count, desktopFan);
  const tablet = createFan(count, tabletFan);
  const mobile = createFan(count, mobileFan);

  return desktop.map((position, index) => ({
    desktop: position,
    ...(tablet[index] ? { tablet: tablet[index] } : {}),
    ...(mobile[index] ? { mobile: mobile[index] } : {}),
  }));
}

function uniqueByCoverUrl<T extends { coverUrl: string }>(
  covers: readonly T[],
) {
  const urls = new Set<string>();

  return covers.filter((cover) => {
    const url = cover.coverUrl.trim();
    if (urls.has(url)) return false;
    urls.add(url);
    return true;
  });
}

const fallbackColors = [
  "#ece8e2",
  "#e3e0da",
  "#eeeae6",
  "#ddd9d2",
  "#e9e4f4",
  "#e7e3dd",
] as const;

export function CoverWall() {
  const covers = useQuery({
    queryKey: queryKeys.landingCovers,
    queryFn: getLandingCovers,
    retry: false,
    staleTime: 5 * 60_000,
  });
  const uniqueCovers = uniqueByCoverUrl(covers.data?.data ?? []).slice(
    0,
    desktopFan.maxCovers,
  );
  const count = uniqueCovers.length || mobileFan.maxCovers;
  const slots = createSlots(count);

  return (
    <div
      aria-hidden="true"
      className="landing-cover-wall pointer-events-none absolute inset-x-0 bottom-0 z-10"
      data-testid="landing-cover-wall"
    >
      {slots.map((slot, index) => {
        const cover = uniqueCovers[index];
        const style: CoverVariables = {
          "--cover-x": `${slot.desktop.x}%`,
          "--cover-bottom": `${slot.desktop.bottom}px`,
          "--cover-rotate": `${slot.desktop.rotate}deg`,
          "--cover-scale": String(slot.desktop.scale),
          "--cover-layer": String(slot.desktop.layer),
          ...(slot.tablet
            ? {
                "--cover-tablet-x": `${slot.tablet.x}%`,
                "--cover-tablet-bottom": `${slot.tablet.bottom}px`,
                "--cover-tablet-rotate": `${slot.tablet.rotate}deg`,
                "--cover-tablet-scale": String(slot.tablet.scale),
                "--cover-tablet-layer": String(slot.tablet.layer),
              }
            : {}),
          ...(slot.mobile
            ? {
                "--cover-mobile-x": `${slot.mobile.x}%`,
                "--cover-mobile-bottom": `${slot.mobile.bottom}px`,
                "--cover-mobile-rotate": `${slot.mobile.rotate}deg`,
                "--cover-mobile-scale": String(slot.mobile.scale),
                "--cover-mobile-layer": String(slot.mobile.layer),
              }
            : {}),
        };

        return (
          <div
            className="landing-cover-card absolute overflow-hidden rounded-xl border border-black/10 bg-white shadow-[0_10px_30px_rgba(31,27,23,0.12)]"
            data-depth={slot.desktop.depth}
            data-mobile={slot.mobile ? "true" : "false"}
            data-source={cover ? "catalog" : "fallback"}
            data-tablet={slot.tablet ? "true" : "false"}
            key={cover?.id ?? index}
            style={style}
          >
            {cover ? (
              <CoverImage
                alt=""
                className="size-full rounded-[inherit]"
                sizes="(max-width: 639px) 144px, (max-width: 1279px) 176px, 288px"
                src={cover.coverUrl}
              />
            ) : (
              <AbstractCover index={index} />
            )}
          </div>
        );
      })}
    </div>
  );
}

function AbstractCover({ index }: { index: number }) {
  return (
    <div
      className="flex size-full flex-col justify-between p-3"
      data-testid="landing-cover-fallback"
      style={{ backgroundColor: fallbackColors[index % fallbackColors.length] }}
    >
      <span className="h-1 w-5 rounded-full bg-foreground/25" />
      <span className="mx-auto grid size-10 place-items-center rounded-full border border-foreground/15 text-xs font-bold text-foreground/50">
        D{String(index + 1).padStart(2, "0")}
      </span>
      <span className="space-y-1">
        <span className="block h-1.5 w-4/5 rounded-full bg-foreground/20" />
        <span className="block h-1.5 w-1/2 rounded-full bg-foreground/10" />
      </span>
    </div>
  );
}
