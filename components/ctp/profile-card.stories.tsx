import type { Meta, StoryObj } from "@storybook/react-vite";

import { ProfileCard } from "@/components/ctp/profile-card";

const meta = {
  title: "CTP/ProfileCard",
  component: ProfileCard,
  args: {
    profile: {
      slug: "maya-okafor",
      headline: "Web development fellow",
      location: "Queens, NY",
      pronouns: "she/her",
      avatarKey: null,
      skills: ["TypeScript", "React", "SQL"],
      user: { name: "Maya Okafor", roles: ["FELLOW"] },
    },
  },
} satisfies Meta<typeof ProfileCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const ManySkills: Story = {
  args: {
    profile: {
      slug: "carlos-benitez",
      headline: "Platform mentor",
      location: null,
      pronouns: null,
      avatarKey: null,
      skills: ["Postgres", "Prisma", "Cloudflare", "Testing", "Accessibility", "Hiring"],
      user: { name: "Carlos Benitez", roles: ["MENTOR"] },
    },
  },
};

export const NoDetails: Story = {
  args: {
    profile: {
      slug: "jordan-lee",
      headline: null,
      location: null,
      pronouns: null,
      avatarKey: null,
      skills: [],
      user: { name: "Jordan Lee", roles: ["FELLOW"] },
    },
  },
};
