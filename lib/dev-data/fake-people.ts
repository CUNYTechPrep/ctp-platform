// A deterministic cohort of fake people for the dev database (prisma/seed.ts).
//
// Fellows build and test against this data, never against real people. Every
// person here is invented: names are drawn from fixed lists, every email is at
// example.com, every GitHub login starts with "example-". The same seed number
// always gives the same people, so a fresh database looks the same on every
// laptop, in CI and in staging.
//
// Pure: no database access. prisma/seed.ts writes these rows.

import type { Role } from "../roles";

export type FakeTrack = "WEB_DEV" | "DATA_SCIENCE";
export type FakeVisibility = "PUBLIC" | "PLATFORM" | "PRIVATE";

export type FakePerson = {
  name: string;
  email: string;
  githubLogin: string | null;
  role: Role;
  /** Cohort slug and the role and track held in it, when the person belongs to a cohort. */
  cohort: { slug: string; role: Role; track: FakeTrack | null; /** Only for someone who switched after fall. */ fallTrack?: FakeTrack; /** Nobody decided their spring track yet, so `track` is the one of fall. */ undecided?: true } | null;
  /** Organization slug and job title, when the person works at a seeded organization. */
  organization: { slug: string; title: string } | null;
  profile: {
    headline: string;
    bio: string;
    pronouns: string;
    location: string;
    skills: string[];
    visibility: FakeVisibility;
  };
};

export type FakeCounts = {
  webDevFellows: number;
  dataScienceFellows: number;
  mentors: number;
  alumni: number;
  staff: number;
  eplPartners: number;
};

export const DEFAULT_COUNTS: FakeCounts = {
  webDevFellows: 44,
  dataScienceFellows: 16,
  mentors: 12,
  alumni: 10,
  staff: 3,
  eplPartners: 4,
};

export const CURRENT_COHORT_SLUG = "c12";
export const PAST_COHORT_SLUG = "c11";
/** The semester with the example homework, which has the name of its folder. */
export const HOMEWORK_SEMESTER_SLUG = "spring-2027";
/** Organizations the generated partners work at. prisma/seed.ts creates them. */
export const FAKE_ORGANIZATIONS = [
  { slug: "northside-software", name: "Northside Software", kind: "EMPLOYER" },
  { slug: "harbor-health-tech", name: "Harbor Health Tech", kind: "EMPLOYER" },
  { slug: "riverside-partners", name: "Riverside Partners", kind: "EPL_PARTNER" },
  { slug: "bridgeline-labs", name: "Bridgeline Labs", kind: "EPL_PARTNER" },
] as const;

const FIRST_NAMES = [
  "Aaliyah", "Abdul", "Adaeze", "Aiden", "Alejandra", "Amara", "Anika", "Arjun", "Ayesha", "Bao",
  "Bianca", "Camila", "Chidi", "Darnell", "Deja", "Diego", "Elif", "Emeka", "Esperanza", "Farah",
  "Fatima", "Gabriel", "Hana", "Hassan", "Imani", "Ines", "Jamal", "Jia", "Kai", "Kemal",
  "Kenji", "Lakshmi", "Leila", "Luis", "Malik", "Mariana", "Mei", "Mohammed", "Nadia", "Nikhil",
  "Noor", "Olu", "Paulina", "Quan", "Rafael", "Rania", "Rohan", "Samira", "Santiago", "Shreya",
  "Sofia", "Tariq", "Thao", "Tomasz", "Valentina", "Wei", "Xiomara", "Yara", "Yusuf", "Zainab",
];

const LAST_NAMES = [
  "Abara", "Acosta", "Ahmed", "Alvarez", "Baptiste", "Begum", "Chen", "Cruz", "Diallo", "Dominguez",
  "Edwards", "Fernandez", "Gomez", "Gupta", "Haddad", "Hernandez", "Hossain", "Ibrahim", "Jackson", "Kaur",
  "Kim", "Kowalski", "Lee", "Liu", "Mendoza", "Mensah", "Morales", "Nguyen", "Novak", "Okeke",
  "Ortiz", "Osei", "Patel", "Pierre", "Ramirez", "Rahman", "Reyes", "Rivera", "Rodriguez", "Saleh",
  "Santos", "Shah", "Silva", "Singh", "Tan", "Torres", "Tran", "Uddin", "Vargas", "Wang",
  "Williams", "Wu", "Yilmaz", "Zhang",
];

const PRONOUNS = ["she/her", "he/him", "they/them", "she/they", "he/they", ""];
const BOROUGHS = ["Bronx, NY", "Brooklyn, NY", "Manhattan, NY", "Queens, NY", "Staten Island, NY"];
const CAMPUSES = [
  "Baruch", "Brooklyn College", "City College", "Hunter", "John Jay", "Lehman", "Medgar Evers",
  "Queens College", "College of Staten Island", "York College",
];

const WEB_SKILLS = [
  "TypeScript", "JavaScript", "React", "Next.js", "Node.js", "Express", "SQL", "Postgres",
  "Prisma", "Tailwind CSS", "HTML", "CSS", "Git", "REST APIs", "Cloudflare Workers", "Testing",
];
const DATA_SKILLS = [
  "Python", "pandas", "NumPy", "scikit-learn", "SQL", "Jupyter", "Statistics", "Data visualization",
  "Matplotlib", "PyTorch", "A/B testing", "Regression",
];
const PROJECT_IDEAS = [
  "a study-group finder for CUNY students",
  "a food pantry inventory tracker",
  "a transit delay notifier",
  "a volunteer shift scheduler",
  "a used-textbook exchange",
  "a tenant repair-request tracker",
  "a campus event calendar",
  "a budgeting app for first-year students",
  "a club membership manager",
  "a recipe planner that cuts food waste",
];
const MENTOR_TITLES = ["Software engineer", "Senior software engineer", "Staff engineer", "Engineering manager", "Data scientist"];
const MENTOR_TOPICS = ["code review", "system design", "interview prep", "testing habits", "career growth", "SQL and data modeling"];

/** mulberry32: a small seeded PRNG, so the data is the same on every run. */
export function createRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(random: () => number, items: readonly T[]): T {
  return items[Math.floor(random() * items.length)];
}

function pickSome<T>(random: () => number, items: readonly T[], min: number, max: number): T[] {
  const count = min + Math.floor(random() * (max - min + 1));
  const pool = [...items];
  const chosen: T[] = [];
  while (chosen.length < count && pool.length > 0) {
    chosen.push(pool.splice(Math.floor(random() * pool.length), 1)[0]);
  }
  return chosen;
}

function pickVisibility(random: () => number): FakeVisibility {
  const roll = random();
  if (roll < 0.4) return "PUBLIC";
  if (roll < 0.85) return "PLATFORM";
  return "PRIVATE";
}

function toSlugPart(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

/**
 * Generates the fake people. Names are unique within one call; emails, GitHub
 * logins carry a two-digit number so they never collide with
 * the hand-written seed users.
 */
export function generateFakePeople(seed = 2027, counts: FakeCounts = DEFAULT_COUNTS): FakePerson[] {
  const random = createRandom(seed);
  const usedNames = new Set<string>();
  const people: FakePerson[] = [];
  let serial = 0;

  const nextIdentity = () => {
    let name = "";
    for (let attempt = 0; attempt < 1000; attempt += 1) {
      name = `${pick(random, FIRST_NAMES)} ${pick(random, LAST_NAMES)}`;
      if (!usedNames.has(name)) break;
    }
    usedNames.add(name);
    serial += 1;
    const number = String(serial).padStart(2, "0");
    const base = toSlugPart(name);
    return {
      name,
      email: `${base.replace(/-/g, ".")}.${number}@example.com`,
      githubLogin: `example-${base}-${number}`,
    };
  };

  const addFellow = (track: FakeTrack, index: number) => {
    const id = nextIdentity();
    const campus = pick(random, CAMPUSES);
    const skills = pickSome(random, track === "WEB_DEV" ? WEB_SKILLS : DATA_SKILLS, 2, 5);
    people.push({
      name: id.name,
      email: id.email,
      githubLogin: id.githubLogin,
      role: "FELLOW",
      cohort: { slug: CURRENT_COHORT_SLUG, role: "FELLOW", track, ...(index % 12 === 7 ? { fallTrack: track === "WEB_DEV" ? "DATA_SCIENCE" : "WEB_DEV" } : index % 12 === 10 ? { undecided: true } : {}) },
      organization: null,
      profile: {
        headline: `${track === "WEB_DEV" ? "Web development" : "Data science"} fellow, ${campus}`,
        bio: `Building ${pick(random, PROJECT_IDEAS)}.`,
        pronouns: pick(random, PRONOUNS),
        location: pick(random, BOROUGHS),
        skills,
        visibility: pickVisibility(random),
      },
    });
  };

  for (let i = 0; i < counts.webDevFellows; i += 1) addFellow("WEB_DEV", i);
  for (let i = 0; i < counts.dataScienceFellows; i += 1) addFellow("DATA_SCIENCE", i);

  for (let i = 0; i < counts.mentors; i += 1) {
    const id = nextIdentity();
    const title = pick(random, MENTOR_TITLES);
    people.push({
      name: id.name,
      email: id.email,
      githubLogin: random() < 0.7 ? id.githubLogin : null,
      role: "MENTOR",
      cohort: { slug: CURRENT_COHORT_SLUG, role: "MENTOR", track: null },
      organization: null,
      profile: {
        headline: `${title} and CTP mentor`,
        bio: `Happy to help with ${pickSome(random, MENTOR_TOPICS, 1, 2).join(" and ")}.`,
        pronouns: pick(random, PRONOUNS),
        location: pick(random, BOROUGHS),
        skills: pickSome(random, [...WEB_SKILLS, ...DATA_SKILLS], 2, 4),
        visibility: random() < 0.6 ? "PUBLIC" : "PLATFORM",
      },
    });
  }

  const employers = FAKE_ORGANIZATIONS.filter((org) => org.kind === "EMPLOYER");
  const partners = FAKE_ORGANIZATIONS.filter((org) => org.kind === "EPL_PARTNER");

  for (let i = 0; i < counts.alumni; i += 1) {
    const id = nextIdentity();
    const track: FakeTrack = random() < 0.75 ? "WEB_DEV" : "DATA_SCIENCE";
    const employer = random() < 0.5 ? pick(random, employers) : null;
    people.push({
      name: id.name,
      email: id.email,
      githubLogin: id.githubLogin,
      role: "ALUMNI",
      cohort: { slug: PAST_COHORT_SLUG, role: "FELLOW", track },
      organization: employer ? { slug: employer.slug, title: "Junior developer" } : null,
      profile: {
        headline: employer ? `Junior developer at ${employer.name}` : "CTP alum",
        bio: "Finished the program last year.",
        pronouns: pick(random, PRONOUNS),
        location: pick(random, BOROUGHS),
        skills: pickSome(random, track === "WEB_DEV" ? WEB_SKILLS : DATA_SKILLS, 2, 5),
        visibility: random() < 0.7 ? "PUBLIC" : "PLATFORM",
      },
    });
  }

  for (let i = 0; i < counts.staff; i += 1) {
    const id = nextIdentity();
    people.push({
      name: id.name,
      email: id.email,
      githubLogin: id.githubLogin,
      role: "STAFF",
      cohort: { slug: CURRENT_COHORT_SLUG, role: "STAFF", track: null },
      organization: null,
      profile: {
        headline: pick(random, ["Career coach", "Program manager", "Instructor"]),
        bio: "Works with this year's cohort.",
        pronouns: pick(random, PRONOUNS),
        location: "Manhattan, NY",
        skills: [],
        visibility: "PLATFORM",
      },
    });
  }

  const addPartner = () => {
    const id = nextIdentity();
    const org = pick(random, partners);
    const title = "Partnerships lead";
    people.push({
      name: id.name,
      email: id.email,
      githubLogin: null,
      role: "EPL_PARTNER",
      cohort: null,
      organization: { slug: org.slug, title },
      profile: {
        headline: `${title} at ${org.name}`,
        bio: "",
        pronouns: pick(random, PRONOUNS),
        location: "New York, NY",
        skills: [],
        visibility: "PLATFORM",
      },
    });
  };

  // The next four names were recruiters once. Passing over them keeps the partners the people they were.
  const before = people.length;
  for (let i = 0; i < 4; i += 1) addPartner();
  people.length = before;
  for (let i = 0; i < counts.eplPartners; i += 1) addPartner();

  return people;
}
