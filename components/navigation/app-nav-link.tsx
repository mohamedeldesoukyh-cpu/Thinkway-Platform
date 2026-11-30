import Link from "next/link";
import type { ComponentProps } from "react";

type AppNavLinkProps = ComponentProps<typeof Link>;

/**
 * Dashboard navigation link.
 * Load destinations on navigation, not simply because a menu is visible.
 * Full-route prefetch executes expensive reports on the shared database.
 */
export function AppNavLink({ prefetch, ...props }: AppNavLinkProps) {
  const resolvedPrefetch =
    prefetch ?? false;
  return <Link prefetch={resolvedPrefetch} {...props} />;
}
