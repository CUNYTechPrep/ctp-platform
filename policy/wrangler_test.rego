package wrangler_test

import data.wrangler

# Settings that follow every rule. Each test changes one thing.
good := {
	"name": "app-local",
	"kv_namespaces": [{"binding": "KV", "id": "0"}],
	"r2_buckets": [{"binding": "FILES", "bucket_name": "files-local"}],
	"env": {
		"staging": {
			"name": "app-staging",
			"preview_urls": false,
			"kv_namespaces": [{"binding": "KV", "id": "1"}],
			"r2_buckets": [{"binding": "FILES", "bucket_name": "files-staging"}],
			"vectorize": [{"binding": "SEARCH", "index_name": "search-staging"}],
		},
		"production": {
			"name": "app",
			"preview_urls": false,
			"kv_namespaces": [{"binding": "KV", "id": "2"}],
			"r2_buckets": [{"binding": "FILES", "bucket_name": "files"}],
			"vectorize": [{"binding": "SEARCH", "index_name": "search"}],
		},
	},
}

# What the rules say about `good` after one change. The path is where, for example "/env/staging/name".
after(path, value) := found if {
	found := wrangler.deny with input as json.patch(good, [{"op": "add", "path": path, "value": value}])
}

test_good_settings_pass if count(wrangler.deny) == 0 with input as good

test_preview_urls_on if count(after("/env/staging/preview_urls", true)) == 1

test_preview_urls_left_out if {
	found := wrangler.deny with input as json.remove(good, ["/env/production/preview_urls"])
	count(found) == 1
}

test_staging_with_productions_kv if count(after("/env/staging/kv_namespaces/0/id", "2")) == 1

test_production_with_a_local_bucket if count(after("/env/production/r2_buckets/0/bucket_name", "files-local")) == 1

test_one_vectorize_index_for_both if count(after("/env/staging/vectorize/0/index_name", "search")) == 1

test_one_analytics_dataset_for_both if {
	found := wrangler.deny with input as json.patch(good, [
		{"op": "add", "path": "/env/staging/analytics_engine_datasets", "value": [{"binding": "USAGE", "dataset": "usage"}]},
		{"op": "add", "path": "/env/production/analytics_engine_datasets", "value": [{"binding": "USAGE", "dataset": "usage"}]},
	])
	count(found) == 1
}

test_one_rate_limit_for_both if {
	found := wrangler.deny with input as json.patch(good, [
		{"op": "add", "path": "/env/staging/ratelimits", "value": [{"name": "LIMIT", "namespace_id": "1"}]},
		{"op": "add", "path": "/env/production/ratelimits", "value": [{"name": "LIMIT", "namespace_id": "1"}]},
	])
	count(found) == 1
}

test_a_second_binding_is_checked_too if count(after("/env/staging/kv_namespaces/-", {"binding": "MORE", "id": "2"})) == 1

test_one_worker_name_for_both if count(after("/env/staging/name", "app")) == 1

test_secrets_in_vars if {
	every name in ["BETTER_AUTH_SECRET", "ROUTER_KEY", "api_token", "DATABASE_URL"] {
		count(after("/env/production/vars", {name: "x"})) == 1
	}
}

test_an_ordinary_var_is_fine if count(after("/env/production/vars", {"LOG_LEVEL": "info"})) == 0

test_dev_outbox_deployed if count(after("/env/staging/vars", {"DEV_OUTBOX": "1"})) == 1

test_dev_outbox_locally_is_fine if count(after("/vars", {"DEV_OUTBOX": "1"})) == 0

test_logs_with_request_logs if {
	every settings in [
		{"enabled": true},
		{"enabled": true, "logs": {"enabled": true}},
		{"logs": {"enabled": true, "invocation_logs": true}},
	] {
		count(after("/env/production/observability", settings)) == 1
		count(after("/observability", settings)) == 1
	}
}

test_logs_without_request_logs if {
	every settings in [
		{"enabled": true, "logs": {"enabled": true, "invocation_logs": false}},
		{"enabled": false},
	] {
		count(after("/env/production/observability", settings)) == 0
	}
}
