export const DASHBOARD_DAYS = [7, 30] as const;
export type DashboardDays = (typeof DASHBOARD_DAYS)[number];
export const toDashboardDays = (value: string | undefined): DashboardDays => DASHBOARD_DAYS.find((days) => String(days) === value) ?? 7;
