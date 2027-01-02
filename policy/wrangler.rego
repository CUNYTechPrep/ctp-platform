# Our rules for wrangler.jsonc, the Cloudflare settings. How to add one: docs/deployment-checks.md
package wrangler

# The settings of each deployed Worker, by environment.
deployed := object.get(input, "env", {})

# The same, with the top level of the file, which is for your own computer and CI.
everywhere := object.union({"local": input}, deployed)

# Cloudflare can give every uploaded version an address of its own. Nobody watches those.
deny contains msg if {
	some place, settings in deployed
	not settings.preview_urls == false
	msg := sprintf("%s: set \"preview_urls\" to false. Otherwise each version of the Worker gets an address of its own.", [place])
}

# Two environments with the same storage mix made-up people with real ones, and with the same rate limit they count together.
# For each kind of storage, this is the field that says which one it is.
storage := {
	"kv_namespaces": "id",
	"r2_buckets": "bucket_name",
	"vectorize": "index_name",
	"analytics_engine_datasets": "dataset",
	"ratelimits": "namespace_id",
}

deny contains msg if {
	some kind, field in storage
	some place, settings in everywhere
	some other, other_settings in everywhere
	place < other
	some mine in settings[kind]
	some theirs in other_settings[kind]
	mine[field] == theirs[field]
	msg := sprintf("%s and %s share %q in \"%s\". Give each environment its own.", [place, other, mine[field], kind])
}

# Two environments with the same Worker name deploy over each other.
deny contains msg if {
	some place, settings in everywhere
	some other, other_settings in everywhere
	place < other
	settings.name == other_settings.name
	msg := sprintf("%s and %s have the same Worker name, %q. A deploy of one would replace the other.", [place, other, settings.name])
}

# This repository is public, and so is everything in "vars".
deny contains msg if {
	some place, settings in everywhere
	some name, _ in settings.vars
	regex.match(`(?i)secret|token|password|key|database_url`, name)
	msg := sprintf("%s: %s looks like a secret. Set it with \"wrangler secret put\", and never in this file.", [place, name])
}

# The dev outbox shows sign-in links on a page.
deny contains msg if {
	some place, settings in deployed
	settings.vars.DEV_OUTBOX
	msg := sprintf("%s: DEV_OUTBOX is only for your own computer.", [place])
}

# Cloudflare's own request logs save each address, and ours can have something private in them.
# They're on by themselves as soon as logs are, so "off" has to be written out.
deny contains msg if {
	some place, settings in everywhere
	logs_on(settings.observability)
	not settings.observability.logs.invocation_logs == false
	msg := sprintf("%s: set \"invocation_logs\" to false under \"observability\", \"logs\". Cloudflare saves the address of every request otherwise.", [place])
}

logs_on(observability) if observability.enabled == true

logs_on(observability) if observability.logs.enabled == true
