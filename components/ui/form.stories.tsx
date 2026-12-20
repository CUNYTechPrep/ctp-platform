import type { Meta, StoryObj } from "@storybook/react-vite";
import { useEffect } from "react";
import { useForm } from "react-hook-form";

import { Button } from "@/components/ui/button";
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";

type Values = { headline: string };

// Shows one field. `error` is set on mount, the way a server-side field error arrives.
function HeadlineForm({ error }: { error?: string }) {
  const form = useForm<Values>({ defaultValues: { headline: "" } });
  useEffect(() => {
    if (error) form.setError("headline", { type: "server", message: error });
  }, [error, form]);
  return (
    <Form {...form}>
      <form className="grid max-w-md gap-4" noValidate onSubmit={form.handleSubmit(() => undefined)}>
        <FormField
          control={form.control}
          name="headline"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Headline</FormLabel>
              <FormControl>
                <Input {...field} />
              </FormControl>
              <FormDescription>One line that describes you.</FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />
        <Button type="submit" className="w-fit">
          Save
        </Button>
      </form>
    </Form>
  );
}

const meta = {
  title: "UI/Form",
  component: HeadlineForm,
} satisfies Meta<typeof HeadlineForm>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  render: () => <HeadlineForm />,
};

export const WithFieldError: Story = {
  render: () => <HeadlineForm error="Headline must be 120 characters or fewer." />,
};
