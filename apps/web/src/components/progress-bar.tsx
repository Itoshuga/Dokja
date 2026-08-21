import { cn } from "@/lib/utils";

export function ProgressBar({
  value,
  className,
}: {
  value: number;
  className?: string;
}) {
  return (
    <div
      aria-label={`${value}% lu`}
      aria-valuemax={100}
      aria-valuemin={0}
      aria-valuenow={value}
      className={cn(
        "h-1.5 overflow-hidden rounded-full bg-secondary",
        className,
      )}
      role="progressbar"
    >
      <div
        className="h-full rounded-full bg-primary transition-[width] duration-200"
        style={{ width: `${Math.min(100, Math.max(0, value))}%` }}
      />
    </div>
  );
}
