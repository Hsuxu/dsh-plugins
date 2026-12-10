/**
 * Schemastery stand-in: the Host module only chains `.default()`,
 * `.description()` and `.volatile()` on its fields. Nothing here validates.
 */

/** One chainable field node. */
function field() {
  const node = {}
  node.default = () => node
  node.description = () => node
  node.volatile = () => node
  return node
}

const z = {
  string: field,
  boolean: field,
  number: field,
  array: field,
  union: field,
  object: shape => ({ shape }),
}

export default z
