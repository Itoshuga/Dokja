import { BookOpen } from "lucide-react";
import Image from "next/image";

import { cn } from "@/lib/utils";

export function CoverImage({
  src,
  alt,
  className,
  priority = false,
  sizes = "(max-width: 640px) 30vw, 180px",
}: {
  src: string | null | undefined;
  alt: string;
  className?: string;
  priority?: boolean;
  sizes?: string;
}) {
  return (
    <div className={cn("relative overflow-hidden bg-secondary", className)}>
      {src ? (
        <Image
          alt={alt}
          className="object-cover"
          fill
          priority={priority}
          sizes={sizes}
          src={src}
        />
      ) : (
        <div className="grid size-full place-items-center text-muted-foreground">
          <BookOpen aria-hidden="true" className="size-8" />
          <span className="sr-only">Couverture indisponible</span>
        </div>
      )}
    </div>
  );
}
