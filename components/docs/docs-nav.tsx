import { SideMenu, type Section } from "@/components/ctp/side-menu";
import type { MenuGroup } from "@/lib/docs/menu";

/** The menu of the help pages, or of the development help. */
export const DocsNav = ({ development = false, ...props }: { menu: MenuGroup[]; current: string; /** The parts of this page, for a page long enough to need them in the menu. */ sections?: Section[]; development?: boolean }) => <SideMenu label={development ? "Development help" : "Help pages"} folded={development ? "All pages" : "All help pages"} {...props} />;
