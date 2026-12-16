import { cva, type VariantProps } from "class-variance-authority";
import type { ButtonHTMLAttributes } from "react";

import { cn } from "@/lib/utils";

/** Objetivos táctiles de 44 px como mínimo (CLAUDE.md, UI y diseño). */
const button = cva(
  "inline-flex items-center justify-center gap-2 rounded-lg text-sm font-medium transition select-none active:scale-[0.98] disabled:pointer-events-none disabled:opacity-45",
  {
    variants: {
      variant: {
        primary: "bg-primary text-primary-foreground",
        accent: "bg-accent text-accent-foreground",
        outline: "border border-white/10 bg-white/[0.02] text-foreground",
        ghost: "text-foreground/80",
        destructive: "border border-destructive/40 bg-destructive/10 text-destructive",
      },
      size: {
        md: "min-h-11 px-4",
        sm: "min-h-9 px-3 text-xs",
        icon: "size-11",
        block: "min-h-12 w-full px-4",
      },
    },
    defaultVariants: { variant: "outline", size: "md" },
  },
);

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof button>;

export function Button({ className, variant, size, type = "button", ...props }: ButtonProps) {
  return <button type={type} className={cn(button({ variant, size }), className)} {...props} />;
}
