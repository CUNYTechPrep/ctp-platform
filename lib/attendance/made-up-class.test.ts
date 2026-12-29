import { expect, it } from "vitest";

import { samplesEnv } from "../staging/samples";
import { madeUpClassOn } from "./made-up-class";

const LOCAL = { BETTER_AUTH_URL: "http://localhost:8787", DATABASE_URL: "postgresql://ctp:ctp@localhost:5432/ctp_dev" };
const deployed = (name: string) => ({ WORKER_NAME: name, BETTER_AUTH_URL: `https://${name}.example.workers.dev`, BETTER_AUTH_SECRET: "x".repeat(40), DATABASE_URL: "postgresql://a:b@db.example.neon.tech/ctp", SAMPLE_PEOPLE: "1" });

it("is there on this computer and for a made-up person on staging, and nowhere else", async () => {
  expect(madeUpClassOn(LOCAL)).toBe(true);
  expect(madeUpClassOn(await samplesEnv(deployed("ctp-platform-staging")))).toBe(true);
  // Whoever really is signed in to staging doesn't have it, and production never does.
  for (const name of ["ctp-platform-staging", "ctp-platform-production"]) expect(madeUpClassOn(deployed(name))).toBe(false);
  expect(madeUpClassOn({})).toBe(false);
});
