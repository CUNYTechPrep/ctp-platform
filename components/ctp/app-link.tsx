"use client";

import Link from "next/link";
import { createContext, useContext, type ComponentProps } from "react";

const InExample = createContext(false);

/** Around made-up examples: their links go to people and homework that don't exist, so nothing is loaded for them ahead of time. */
export const ExampleLinks = ({ children }: { children: React.ReactNode }) => <InExample value={true}>{children}</InExample>;

/** `next/link`, for a component that the design system page shows with made-up people or homework. */
export function AppLink({ href, ...rest }: Omit<ComponentProps<typeof Link>, "href"> & { href: string }) {
  return useContext(InExample) ? <a href={href} {...rest} /> : <Link href={href} {...rest} />;
}
