"use client"

import { usePathname } from "next/navigation"
import { useTheme } from "next-themes"
import { useEffect } from "react"
import { toast as sonner, Toaster as Sonner, type ExternalToast } from "sonner"

/** The error on the page. There's one at a time, and what worked after it takes it away. */
let shown: string | number | undefined

function clearError() {
  // Without an id, sonner would take every toast away.
  if (shown !== undefined) sonner.dismiss(shown)
  shown = undefined
}

/**
 * What a save says. "It worked" goes away by itself. An error stays until someone closes it, because it's often the only
 * place that says that nothing was saved. Always use this one, and not sonner's own.
 */
export const toast = {
  success(message: string, options?: ExternalToast) {
    clearError()
    return sonner.success(message, options)
  },
  error(message: string, options?: ExternalToast) {
    // A new one each time, so the same error twice is seen and read out twice.
    clearError()
    shown = sonner.error(message, { duration: Infinity, closeButton: true, ...options })
    return shown
  },
  /** For when they try again, and the last error isn't true anymore. */
  clearError,
}

type ToasterProps = React.ComponentProps<typeof Sonner>

const Toaster = ({ ...props }: ToasterProps) => {
  const { theme = "system" } = useTheme()
  const pathname = usePathname()
  // An error is about the page it happened on. As a cleanup, it leaves alone what the next page says when it opens.
  useEffect(() => clearError, [pathname])

  return (
    <Sonner
      theme={theme as ToasterProps["theme"]}
      className="toaster group"
      // An open window turns the mouse off for the rest of the page.
      style={{ pointerEvents: "auto" }}
      toastOptions={{
        classNames: {
          toast:
            "group toast group-[.toaster]:bg-background group-[.toaster]:text-foreground group-[.toaster]:border-border group-[.toaster]:shadow-lg",
          description: "group-[.toast]:text-muted-foreground",
          actionButton:
            "group-[.toast]:bg-primary group-[.toast]:text-primary-foreground",
          cancelButton:
            "group-[.toast]:bg-muted group-[.toast]:text-muted-foreground",
        },
      }}
      {...props}
    />
  )
}

export { Toaster }
