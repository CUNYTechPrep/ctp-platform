# Our rules for .github/workflows. How to add one: docs/deployment-checks.md
# zizmor already knows the mistakes that everyone makes. Here are the ones about how we deploy.
package workflows

# What starts it. "on" without quotes means yes in YAML, so it arrives here as "true".
on := object.get(input, "true", object.get(input, "on", {}))

only_by_hand if on == "workflow_dispatch"

only_by_hand if on == ["workflow_dispatch"]

only_by_hand if {
	is_object(on)
	object.keys(on) == {"workflow_dispatch"}
}

# Without this, a workflow gets whatever the repository's settings give.
deny contains "Say what this workflow may do, with \"permissions\" at the top. Most only need \"contents: read\"." if {
	not input.permissions
}

deny contains "\"write-all\" lets a workflow change everything. Name what it needs." if {
	some permissions in array.concat([input.permissions], [job.permissions | some job in input.jobs])
	permissions == "write-all"
}

# A secret in an environment is for main only. One outside it is for every branch (docs/deploys.md).
deny contains msg if {
	some name, job in input.jobs
	uses_secrets(job)
	not job.environment
	msg := sprintf("The job %q uses a secret and has no \"environment\". Keep the secret in one that only main can use.", [name])
}

deny contains "A secret in \"env\" at the top goes to every job. Give it to the job that needs it." if {
	uses_secrets(input.env)
}

# GITHUB_TOKEN isn't one of ours. GitHub makes a new one for each run.
uses_secrets(part) if {
	text := regex.replace(json.marshal(part), `(?i)secrets\.GITHUB_TOKEN\b`, "")

	# The word "secrets" between ${{ and }}
	regex.match(`(?i)\$\{\{([^}]|}[^}])*\bsecrets\b`, text)
}

uses_secrets(job) if job.secrets == "inherit"

# Production waits for a person to start it, and never follows a push.
deny contains msg if {
	some name, job in input.jobs
	environment(job) == "production"
	not only_by_hand
	msg := sprintf("The job %q goes to production, so only \"workflow_dispatch\" may start this workflow.", [name])
}

# The rules above only know a name that's written out. An expression could turn out to be production.
deny contains msg if {
	some name, job in input.jobs
	contains(environment(job), "${{")
	msg := sprintf("The job %q gets the name of its \"environment\" from an expression. Write the name out, with a job for each environment.", [name])
}

environment(job) := lower(job.environment) if is_string(job.environment)

environment(job) := lower(job.environment.name) if is_object(job.environment)
