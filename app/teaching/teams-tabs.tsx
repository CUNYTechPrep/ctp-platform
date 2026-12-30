import { PageTabs } from "@/components/ctp/page-tabs";
import { siteMenu } from "@/lib/nav/site-menu";

/** The pages about teams for whoever looks after them, which share one entry of the menu. */
export const TeamsTabs = async ({ current }: { current: string }) => <PageTabs label="Teams" pages={(await siteMenu()).teams} current={current} />;
