import type { AnchorHTMLAttributes } from "react";

// Storybook stand-in for next/link: a plain anchor. Navigation is not simulated.
type LinkProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & {
  href: string | { pathname?: string };
  prefetch?: boolean;
  replace?: boolean;
  scroll?: boolean;
};

export default function Link({ href, prefetch, replace, scroll, ...props }: LinkProps) {
  void prefetch;
  void replace;
  void scroll;
  const target = typeof href === "string" ? href : (href.pathname ?? "/");
  return <a href={target} {...props} />;
}
