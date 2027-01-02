# Browsers send how long a page took, by kind of page

- **Status:** Proposed
- **Date:** 2027-01-02

## Context

The [platform dashboard](../platform-dashboard.md) shows how long the server takes for a page. Nobody sees what comes after that: when the first text is there, when the main part of the page is, and how long the screen takes to change after a click.

Only the browser knows those. [Observability on Cloudflare](2026-12-27-observability-on-cloudflare.md) chose no script in the browser, and turned down Cloudflare Web Analytics because it counts by real address, with each profile's id in it. That reason is still good, so what we send has no address in it.

## Decision

A small script of our own measures each page that a browser loads, and sends three times with the pattern of the page, like `/people/[id]`. This changes "no script in the browser" in the earlier record. Everything else there stays.

- **The server says the pattern.** The Worker puts it in a `Server-Timing` header on the page, and the browser sends it back. So the browser never works it out from an address, and never sends one.
- **Nothing in it says who it was.** The request goes without cookies, and the Worker answers it before the app. It's the same for someone who isn't signed in.
- **The Worker only counts what fits:** one of our own patterns, with up to three times, from a page of ours. There's a limit for each kind of page.
- **The counts go where the others are,** in Analytics Engine, with a kind of their own.
- **No header, no measuring.** Only a deployed Worker has what it takes to count, so nothing is sent on your own computer or in the page-error gate.

How it works and what's counted: [observability.md](../observability.md#how-long-pages-take-in-the-browser).

## Consequences

### Positive

- We see what people wait for, and not only what the server does.
- A new page is measured without any code in it.
- No new vendor and no new package.

### Negative

- Every page has about 1 KB more script, and sends one small request when someone leaves it.
- A page that someone opens from another page here isn't measured, because browsers only measure a page that they load from the start.
- An older browser doesn't measure everything, so the times lean toward newer ones.
- The times come from browsers, so they're a sign of where to look and not a proof. Nothing else goes by them.
- A version of the platform from before this can't read the counts once they have these in them. After going back to one, `/platform` says that Cloudflare didn't answer.

### Follow-ups

- None.

## Alternatives considered

- **Cloudflare Web Analytics.** It still counts by real address.
- **The list of patterns in the browser.** It would send every page's pattern to everyone, and the browser would have to read its own address.
- **The `web-vitals` package.** It handles more cases, like a page that comes back with the Back button. We need three numbers, once, and that fits in one file.
- **Part of the page views only.** At our size that would leave too few for a page that's rarely opened.
