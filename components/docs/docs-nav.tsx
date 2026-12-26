import { SideMenu, type Section } from "@/components/ctp/side-menu";
import type { MenuGroup } from "@/lib/docs/menu";

/** The help menu. */
export const DocsNav = (props: { menu: MenuGroup[]; current: string; /** The parts of this page, for a page long enough to need them in the menu. */ sections?: Section[] }) => <SideMenu label="Help pages" folded="All help pages" {...props} />;
