// Node module hook: resolve 'cloudflare:workers' to the stand-in above.
export async function resolve(specifier, context, next) {
  if (specifier === 'cloudflare:workers') return { url: new URL('./cloudflare-workers.mjs', import.meta.url).href, shortCircuit: true };
  return next(specifier, context);
}
