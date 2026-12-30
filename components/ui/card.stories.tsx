import type { Meta, StoryObj } from "@storybook/react-vite";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";

const meta = {
  title: "UI/Card",
  component: Card,
} satisfies Meta<typeof Card>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  render: () => (
    <Card className="max-w-md">
      <CardHeader>
        <CardTitle>Fellows, TAs, instructors, staff, mentors and alumni</CardTitle>
        <CardDescription>Sign in with your GitHub account.</CardDescription>
      </CardHeader>
      <CardContent>
        <p className="text-sm">Your invitation must name your GitHub login or a verified email.</p>
      </CardContent>
      <CardFooter>
        <Button className="w-full">Continue with GitHub</Button>
      </CardFooter>
    </Card>
  ),
};
