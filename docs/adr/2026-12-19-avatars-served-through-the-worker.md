# Avatars in R2, served through the Worker under the profile visibility rule

- **Status:** Accepted. The notes in a picture, like where it was taken, are removed before it's stored now ([profiles.md](../profiles.md)).
- **Date:** 2026-12-19

## Context

Profiles carry a picture. The visibility rule (`PUBLIC`, `PLATFORM`, `PRIVATE`,
see [Profile visibility, profile creation and 404 for hidden profiles](2026-12-19-profile-visibility-and-creation.md)) decides who may see a
profile, and the picture is part of the profile. Storage options on this stack:

- The `AVATARS` R2 binding (planned in `PLAN.md`, and enabled in `wrangler.jsonc`
  in this step).
- A public R2 bucket or a public custom domain, serving every object to anyone
  who knows its URL.
- Signed (presigned) R2 URLs, issued per request after a visibility check.

The Worker is already in the request path for every page, and the visibility
check needs the database. A public URL would publish the picture regardless of
the profile's visibility, and a changed visibility would not take effect for URLs
already in circulation.

## Decision

Avatars are stored in R2 under a random key and served by the Worker,
`GET /api/avatars/[...key]`, after the visibility rule runs.

- **Key.** `<random UUID>.<extension>`, unguessable and not derived from the user.
  `Profile.avatarKey` holds it. Keys are not reused.
- **Upload** checks the magic bytes (PNG, JPEG, WebP only) and a 2 MB limit. The
  declared type and the file name are not trusted.
- **Serve** finds the profile by key and checks `canViewProfile`. A hidden
  profile answers 404, the same as an unknown key.
- **Caching** is `private, max-age=0, must-revalidate` with the R2 ETag. The
  browser revalidates each time, so a visibility change takes effect at once. A
  matching `If-None-Match` answers 304 with no body.
- **Headers** on the image: the stored content type, `X-Content-Type-Options: nosniff`
  and `Content-Security-Policy: default-src 'none'; sandbox`.

## Consequences

### Positive

- Visibility is enforced on every view, and a change applies at once.
- No bucket is public, and no signed URL outlives a visibility change.
- The same code path works in `wrangler dev` (miniflare simulates R2) and in production.

### Negative

- Each image view costs a database lookup and a Worker invocation. At this
  program's scale that is acceptable. It would not be at a much larger scale.
- The Worker streams the bytes, so Workers bandwidth and time are used for
  images. R2 egress is free, but the Worker is still in the path.
- An upload is not decoded or re-encoded. A valid-looking JPEG with unusual
  content is stored as sent. The type is checked, the content is not.

### Follow-ups

- Image transformation (resizing, stripping metadata) through Cloudflare Images
  or a Queue, if the uploads grow. Not needed for 2 MB avatars.
- A cleanup job for orphaned objects (for example after a failed delete). Today a
  failed delete is logged by nothing and leaves an orphan; the profile no longer
  points at it.
- Production bucket creation and the `wrangler.jsonc` bucket name: see `docs/deploys.md`.

## Alternatives considered

- **Public bucket or public custom domain.** Publishes every picture to anyone with the URL, ignoring visibility. Rejected.
- **Presigned R2 URLs issued per request.** Enforces visibility at issue time, but a URL works until it expires after a visibility change. Rejected for the window it leaves.
- **Store avatars in Postgres.** Simple, but puts binary data in the database and in every backup. Rejected; R2 is already planned.
- **Use the GitHub avatar only.** Does not work for guests and magic-link users, and it is another party's image on the platform's pages. Rejected as the only source; the GitHub picture remains the header fallback for signed-in users.
