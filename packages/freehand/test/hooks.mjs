/** Resolve the DSH and Schemastery imports of `lib/index.js` to local stubs. */
export async function resolve(specifier, context, nextResolve) {
  if (specifier === '@deepseek-ai/schemastery') {
    return { url: new URL('./stubs/schemastery.mjs', import.meta.url).href, shortCircuit: true }
  }
  if (specifier === '@deepseek-ai/dsh-llm') {
    return { url: new URL('./stubs/dsh-llm.mjs', import.meta.url).href, shortCircuit: true }
  }
  return nextResolve(specifier, context)
}
