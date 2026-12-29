// Made-up weeks for the class docs of the seeded sections. The topics, the speakers and the notes are all invented, because this
// repo is public. The real ones are only written in the app.

import type { ClassTextKind } from "../../generated/prisma/enums";

export type FakeClassText = { kind: ClassTextKind; week: number; title: string; body: string; speaker: string; published: boolean; /** By the slug of the section. */ sections?: Record<string, { speaker?: string; note?: string }> };

const week = (number: number, title: string, body: string, more: Partial<FakeClassText> = {}): FakeClassText => ({ kind: "WEEK", week: number, title, body, speaker: "", published: true, ...more });

export const FAKE_CLASS_TEXTS: readonly FakeClassText[] = [
  week(1, "Maps for lost umbrellas", "We meet each other, and build a small page that lists umbrellas people left on the train.\n\n- Pick a corner of the room by your favorite snack\n- Set up your editor\n- Put one umbrella on the page"),
  week(2, "Lists that sort themselves", "Your umbrella page gets a search box. We look at what happens when two umbrellas have the same name.\n\n## Bring\n\nOne question about last week's homework.", { speaker: "Wren Sample", sections: { tuesday: { speaker: "Ollie Madeup" } } }),
  week(3, "Planning a lemonade stand", "The first sprint starts. Teams plan a lemonade stand that takes orders.\n\n- **Planning:** what will the stand sell first?\n- Split the work into small pieces\n- Read [how teams work](/docs/your-team) before class", { sections: { friday: { note: "We're in the room with the round tables." } } }),
  week(4, "The stand opens", "Demo and retro.\n\n- **Demo:** two minutes for each team\n- **Retro:** one thing to keep and one to change", { speaker: "Juno Invented" }),
  week(5, "Counting pigeons", "The second sprint starts with a data model for pigeons, and who saw them where.", { speaker: "Wren Sample" }),
  week(6, "Pigeons in real time", "Not finished yet: the exercise with the paper birds.", { published: false }),
  { kind: "HOMEWORK_GUIDE", week: 0, title: "", speaker: "", published: true, body: "This is made up, to show what a guide can look like.\n\n## Each week\n\n1. Open [Homework](/homework)\n2. Do the problems before the next class\n3. Turn each one in\n\n## When you're stuck\n\nAsk in class. Bring what you tried." },
];
