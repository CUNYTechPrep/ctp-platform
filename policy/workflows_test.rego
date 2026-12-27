package workflows_test

import data.workflows

# A workflow that follows every rule. Each test changes one thing.
good := {
	"true": {"workflow_dispatch": null},
	"permissions": {"contents": "read"},
	"jobs": {
		"check": {"steps": [{"run": "pnpm test", "env": {"TOKEN": "${{ secrets.GITHUB_TOKEN }}"}}]},
		"deploy": {
			"environment": "production",
			"env": {"TOKEN": "${{ secrets.CLOUDFLARE_API_TOKEN }}"},
		},
	},
}

# What the rules say about `good` after one change. The path is where, for example "/jobs/check/env".
after(path, value) := found if {
	found := workflows.deny with input as json.patch(good, [{"op": "add", "path": path, "value": value}])
}

test_a_good_workflow_passes if count(workflows.deny) == 0 with input as good

test_no_permissions if {
	found := workflows.deny with input as json.remove(good, ["/permissions"])
	count(found) == 1
}

test_empty_permissions_are_fine if count(after("/permissions", {})) == 0

test_write_all_at_the_top if count(after("/permissions", "write-all")) == 1

test_write_all_in_a_job if count(after("/jobs/check/permissions", "write-all")) == 1

test_a_secret_without_an_environment if {
	every value in ["${{ secrets.KEY }}", "${{ secrets['KEY'] }}", "${{ toJSON(secrets) }}", "${{ format('{0}', secrets.KEY) }}", "${{ secrets.GITHUB_TOKEN }} ${{ secrets.KEY }}"] {
		count(after("/jobs/check/env", {"KEY": value})) == 1
	}
}

test_the_word_outside_an_expression_is_fine if {
	count(after("/jobs/check/name", "${{ matrix.os }}: are the secrets set?")) == 0
}

test_every_secret_handed_on if count(after("/jobs/check/secrets", "inherit")) == 1

test_a_secret_for_every_job if count(after("/env", {"KEY": "${{ secrets.KEY }}"})) == 1

test_production_after_a_push if {
	every start in [{"push": {"branches": ["main"]}}, {"workflow_dispatch": null, "push": null}, ["push", "workflow_dispatch"], "push"] {
		count(after("/true", start)) == 1
	}
}

test_on_in_quotes if {
	found := workflows.deny with input as json.patch(good, [
		{"op": "remove", "path": "/true"},
		{"op": "add", "path": "/on", "value": {"push": null}},
	])
	count(found) == 1
}

test_by_hand_in_its_short_forms if {
	every start in ["workflow_dispatch", ["workflow_dispatch"]] {
		count(after("/true", start)) == 0
	}
}

test_production_by_its_long_name if {
	found := workflows.deny with input as json.patch(good, [
		{"op": "add", "path": "/jobs/deploy/environment", "value": {"name": "Production"}},
		{"op": "add", "path": "/true", "value": "push"},
	])
	count(found) == 1
}

test_an_environment_from_an_expression if {
	chosen := "${{ github.ref == 'refs/heads/main' && 'production' || 'staging' }}"
	every environment in [chosen, {"name": chosen}, {"name": "${{ inputs.where }}", "url": "https://example.org"}, "prod${{ 'uction' }}"] {
		found := workflows.deny with input as json.patch(good, [
			{"op": "add", "path": "/jobs/deploy/environment", "value": environment},
			{"op": "add", "path": "/true", "value": {"push": null}},
		])
		count(found) == 1
	}
}

test_an_expression_in_the_address_is_fine if {
	environment := {"name": "production", "url": "${{ steps.deploy.outputs.url }}"}
	count(after("/jobs/deploy/environment", environment)) == 0
}

test_staging_after_a_push_is_fine if {
	found := workflows.deny with input as json.patch(good, [
		{"op": "add", "path": "/jobs/deploy/environment", "value": "staging"},
		{"op": "add", "path": "/true", "value": {"push": null}},
	])
	count(found) == 0
}
