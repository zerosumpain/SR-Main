---
name: jkai-canvas
description: "Inspect and amend current Canvas workflows with scoped tools, preserving node IDs and saved runs."
---

# jkai-canvas

Use `workflow_list` and `workflow_inspect` to locate the saved workflow and
read its node IDs, edges and version. A conversation ID alone is not evidence
that the chat belongs to a canvas. Respect the workflow scope supplied by tools.

Discover supported nodes through `workflow_list_node_types` and
`workflow_describe_node`; their current schemas are authoritative. Do not invent
node types or restore retired nodes from an old saved graph.

To make a workflow, call `workflow_generate` with the request in the user's own
words. It builds the steps, tests them, compares the result with the request,
mends it up to twice, and switches it on only if it passes. Give it a
`workflowId` to change what an existing workflow does: it edits, it never
rebuilds. Use `workflow_build_from_spec` only when the user gave the exact steps.

For an exact change you already know, use `workflow_amend` (several steps or
edges at once) or `workflow_update_node` (one step). Either way the change is
tried on a copy first and saved only if the workflow is no worse for it.

`switchedOn` in the reply says whether the workflow will run by itself. One that
did not pass is saved and left off: say what is missing, mend it, then call
`workflow_finish` with the user's request to test it again and switch it on.

A workflow has one schedule. `workflow_inspect` returns `decisions`: who
last chose when it runs, and why. Do not change a time the user chose unless they
ask, and then pass their words as `hisWords`. For something with an end ("today
only", "until Friday"), set `until`.

Run `workflow_lint` after changes to side effects, wiring or template references.
Inspect the returned graph and errors. Starting a workflow can send messages or
change external state: execute only when that behavior is authorized. Use
`workflow_get_run` to verify a started run and report its actual state.
