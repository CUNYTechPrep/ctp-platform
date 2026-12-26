import type { Meta, StoryObj } from "@storybook/react-vite";

import { ProfileCard } from "@/components/ctp/profile-card";

const meta = {
  title: "CTP/ProfileCard",
  component: ProfileCard,
  args: {
    profile: {
      publicId: "5b0c6f0e-3d1a-4c57-9a52-0f6a2d7e8b11",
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
      publicId: "2f9a5e6c-7b48-4d1e-a0c3-9d2b7f6e1044",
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
      publicId: "6d5e4c3b-2a19-4807-b6f5-e4d3c2b1a088",
      headline: null,
      location: null,
      pronouns: null,
      avatarKey: null,
      skills: [],
      user: { name: "Jordan Lee", roles: ["FELLOW"] },
    },
  },
};
