# Worked example — building a workflow from chat

One turn. What he asks for is authorised, so build it; there is no design to
approve first.

**John:** Build me a simple workflow that checks the weather and the temp in my
house, and sends a WhatsApp when the difference is greater than 8 degrees.

```
workflow_generate({
  prompt: "Check the weather and the temp in my house, and send me a WhatsApp when the difference is greater than 8 degrees."
})
```

Pass his own words. Add only facts you had to look up, such as which sensor is
the one in the living room. The workflow is judged against this text, so a
detail you invent becomes something it has to do.

The build writes the steps, runs them with sends held back, compares what came
out with what he asked, mends it up to twice, and switches it on if it passes.

**It passed** (`verification.passed` and `switchedOn` both true):

> It's on. Every 15 minutes it compares the living room with the forecast and
> messages you when they're more than 8°C apart. In the test the gap was 5.2°C,
> so it wouldn't have sent anything.

**It did not pass** (`switchedOn` false): say what is missing, mend it, and
finish it.

```
workflow_amend({ workflowId, reason: "The sensor name was wrong", ops: [ … ] })
workflow_finish({ workflowId, request: "<the same words as before>" })
```

Notes that hold regardless of this example:

- `workflow_build_from_spec` is for steps he dictated. It goes through the same
  test and comparison, so pass his words as `request`.
- To change a workflow that already exists, give `workflow_generate` its
  `workflowId` and the change in his words. It edits; it never rebuilds.
- Never add steps one at a time and then set a schedule: that skips the test.
- Edge ids are per-workflow. Read them with `workflow_inspect`; never carry them
  over from an earlier chat.
