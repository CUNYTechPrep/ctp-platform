"use client";

import { createContext, useContext, useState, type ReactNode } from "react";

import { DialogTrigger } from "@/components/ui/dialog";

type MenuWindow = { open: boolean; setOpen: (open: boolean) => void; onCloseAutoFocus?: (event: Event) => void };

/** Around a window that a ChangeMenu opened. It's open from the start, and closing it goes back to the menu's button. */
export const InMenu = createContext<MenuWindow | null>(null);

/** Whether a window is open. In a ChangeMenu the menu keeps that, and anywhere else the window does, with a button of its own. `onCloseAutoFocus` is for the DialogContent. */
export function useMenuWindow(): MenuWindow {
  const menu = useContext(InMenu);
  const [open, setOpen] = useState(false);
  return menu ?? { open, setOpen };
}

/** The button that opens a window, where no menu does. */
export function WindowTrigger({ children }: { children: ReactNode }) {
  return useContext(InMenu) ? null : <DialogTrigger asChild>{children}</DialogTrigger>;
}
