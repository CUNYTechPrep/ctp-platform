"use client"

import { useTheme } from "next-themes"
import { toast as sonner, Toaster as Sonner, type ExternalToast } from "sonner"

/** One error at a time, and what worked after it takes it away. */
const ERROR = "error"

/**
 * What a save says. "It worked" goes away by itself. An error stays until someone closes it, because it's often the only
 * place that says that nothing was saved. Always use this one, and not sonner's own.
 */
export const toast = {
  success(message: string, options?: ExternalToast) {
    sonner.dismiss(ERROR)
    return sonner.success(message, options)
  },
  error(message: string, options?: ExternalToast) {
    return sonner.error(message, { id: ERROR, duration: Infinity, closeButton: true, ...options })
  },
}

type ToasterProps = React.ComponentProps<typeof Sonner>

const Toaster = ({ ...props }: ToasterProps) => {
  const { theme = "system" } = useTheme()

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
