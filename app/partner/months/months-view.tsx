import { PartnerFrame, type ViewProps } from "../partner-frame";
import { MonthList } from "./month-list";

/** What the account used in the months that are over. */
export const PartnerMonthsView = ({ page }: ViewProps<"months">) => (
  <PartnerFrame page={page} part="months" title="Past usage" description="How many tokens everyone on your account used each month.">
    {({ months }) => <MonthList months={months} />}
  </PartnerFrame>
);
