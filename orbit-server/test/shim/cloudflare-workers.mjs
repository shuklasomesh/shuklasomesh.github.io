// Stand-in for the 'cloudflare:workers' module when the Worker runs under Node in tests.
export class WorkflowEntrypoint { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }
