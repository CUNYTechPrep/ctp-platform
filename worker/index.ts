// What Cloudflare runs: vinext's handler, with one header on every answer.

import handler from "vinext/server/fetch-handler";

import { keepOutOfSearch } from "@/lib/robots";

export * from "vinext/server/fetch-handler";

const worker: typeof handler = {
  ...handler,
  fetch: async (...args: Parameters<typeof handler.fetch>) => keepOutOfSearch(await handler.fetch(...args)),
};

export default worker;
