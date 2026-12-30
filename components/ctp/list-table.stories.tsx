import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { AppLink } from "@/components/ctp/app-link";
import { ListTable, ListTableBody, ListTableCell, ListTableHead, ListTableHeader, ListTableRow, ListTableRowHead, opensRow } from "@/components/ctp/list-table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

const people: { id: string; name: string; suspended?: boolean; email: string; cohort: string; turnedIn: number }[] = [
  { id: "maya", name: "Maya Okafor", email: "maya@example.com", cohort: "C12", turnedIn: 5 },
  { id: "omar", name: "Omar Reyes", suspended: true, email: "omar@example.com", cohort: "C12", turnedIn: 2 },
];
const meta = { title: "CTP/ListTable", component: ListTable } satisfies Meta<typeof ListTable>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  parameters: { about: "Make the window as narrow as a phone to see each row as a block." },
  render: () => (
    <div className="rounded-lg border border-border">
      <ListTable>
        <ListTableHeader>
          <ListTableRow>
            <ListTableHead>Name</ListTableHead>
            <ListTableHead>Email</ListTableHead>
            <ListTableHead>Cohort</ListTableHead>
            <ListTableHead>Turned in</ListTableHead>
            <ListTableHead><span className="sr-only">Change</span></ListTableHead>
          </ListTableRow>
        </ListTableHeader>
        <ListTableBody>
          {people.map(({ id, name, suspended, email, cohort, turnedIn }) => (
            <ListTableRow key={id}>
              <ListTableRowHead place="first">
                <AppLink href={`/people/${id}`} className={`text-link underline-offset-4 hover:underline ${opensRow}`}>{name}</AppLink>
                {suspended && <Badge variant="destructive" className="ml-2">Suspended</Badge>}
              </ListTableRowHead>
              <ListTableCell place="line">{email}</ListTableCell>
              <ListTableCell place="more">{cohort}</ListTableCell>
              <ListTableCell place="more" label="Turned in">{turnedIn}</ListTableCell>
              <ListTableCell place="end" className="text-right"><Button variant="outline" size="sm">Change<span className="sr-only"> {name}</span></Button></ListTableCell>
            </ListTableRow>
          ))}
        </ListTableBody>
      </ListTable>
    </div>
  ),
};

/** Still a table with its rows and headings for a screen reader, and the whole block is the link. */
export const OnAPhone: Story = {
  ...Default,
  globals: { viewport: { value: "mobile1" } },
  tags: ["!design-system"],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("table")).toBeVisible();
    await expect(canvas.getAllByRole("columnheader").map(({ textContent }) => textContent)).toEqual(["Name", "Email", "Cohort", "Turned in", "Change"]);
    const row = canvas.getByRole("row", { name: /^Maya Okafor/ });
    await expect(getComputedStyle(row).display).toBe("block");
    await expect(within(row).getAllByRole("cell")).toHaveLength(4);
    const at = (x: number, y: number) => document.elementFromPoint(x, y);
    const box = row.getBoundingClientRect();
    await expect(at(box.left + 6, box.bottom - 6)).toBe(within(row).getByRole("link", { name: "Maya Okafor" }));
    // The button is on top of it.
    const button = within(row).getByRole("button", { name: "Change Maya Okafor" });
    const spot = button.getBoundingClientRect();
    await expect(button.contains(at(spot.left + 10, spot.top + 10))).toBe(true);
    await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth);
  },
};
