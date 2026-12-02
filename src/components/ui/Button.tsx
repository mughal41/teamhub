import * as React from "react"
import { cn } from "@/src/lib/utils"

export const Button = React.forwardRef<HTMLButtonElement, React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'ghost' | 'outline' }>(
  ({ className, variant = 'primary', ...props }, ref) => {
    const variants = {
      primary: "bg-[#0E4D41] hover:bg-[#0B3C32] text-white shadow-xs",
      secondary: "border border-[#DCE2E0] bg-white hover:bg-[#F7F9F8] text-[#203430]",
      outline: "border border-[#DCE2E0] bg-white hover:bg-[#F7F9F8] text-[#203430]",
      ghost: "hover:bg-[#F4F6F5] text-[#63716E] hover:text-[#203430]",
    }
    return (
      <button
        ref={ref}
        className={cn(
          "inline-flex items-center justify-center rounded-xl px-4 py-2 text-xs sm:text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0E4D41]/30 disabled:pointer-events-none disabled:opacity-50 cursor-pointer",
          variants[variant],
          className
        )}
        {...props}
      />
    )
  }
)
