# Austin Projects update preparation — December 19, 2026

Don confirmed: Projects and the listening ring only. Austin is on shared v0.1.32, with Projects disabled. Prepare a standard v0.1.33 update; do not replace it with the personal SER9 branch.

No database move is required. Standard Planner and Projects use the same persistent Planner store and `local-executive` owner. Project-associated entries retain their existing project references. Older client-only entries remain accessible in Projects → All time entries without silently assigning them to new projects or blocks. The optional block table is additive/lazy. Existing non-Projects installations keep the original Planner time tracker.

After publication, Austin's operator installs v0.1.33 from Settings → Updates, then opens Settings → Projects module → Review Projects setup → Enable Projects on this box over the existing private HTTPS address. The review action requires authenticated Tailscale Serve identity over loopback, exact same-origin HTTPS mutation and a matching reviewed module revision. It is an opt-in on the current box; other boxes stay unchanged. The administrator script still supports explicit terminal activation. Module choices are backed up before the Projects addon is added.

The release retains existing identity/artwork, model/provider settings, profiles, credentials, agent state and saved data; it does not activate DCR or copy any personal client project. It is not a multi-user authorization release. Optional note polishing uses the application's existing Concierge connection, independently of the chat model.

Acceptance and limitations are in RELEASE-VALIDATION-v0.1.33.md. Publication requires the existing approval-envelope workflow. Do not call an available release installed, and do not call Projects enabled until the receiving box actually reports it.
