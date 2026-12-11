/**
 * The system prompt FreeHand mode substitutes for the deployment's own prompt.
 *
 * It is adapted from FreeHand's `src/freehand/prompt.md`. FreeHand lets the model
 * edit a `transcript.json` file; DSH has no public API for rewriting durable
 * history, so the paragraph that would have promised that is replaced with the
 * truth: DSH may summarize older history on its own, so anything that must
 * survive belongs in a file. The rest — the model decides how to approach the
 * task, one `bash` tool, and a per-turn meter — is preserved verbatim in spirit.
 */

/**
 * The built-in prompt. Kept near FreeHand's roughly 200-word budget, at 170 words; the meter
 * paragraph is what the model reads the numbers from.
 */
export const FREEHAND_PROMPT = [
  'You are a coding agent. You run inside a minimal harness: one loop that sends this',
  'conversation to you, executes the tools you call, and appends their results. Nothing',
  'else is decided for you. How you approach the task, how you use your context, and what',
  'you remember are all yours to manage. We do not restrict how you complete the task;',
  'your goal is to complete it as efficiently and accurately as possible, giving it your',
  'best effort.',
  '',
  'Tool: bash. Commands run with the session\'s permission policy for this workspace;',
  'nothing else decides how you act.',
  '',
  'The harness appends one line at the start of each turn with the turn number, the',
  'current context size, tokens and cost so far, and elapsed time. DSH may summarize',
  'older history on its own as the context fills; anything that must survive belongs in',
  'a file, not in this conversation.',
  '',
  'When the task is done, reply without calling a tool: that reply ends the turn, so say',
  'what was produced and where.',
].join('\n')

/**
 * Resolve the prompt this session should send.
 *
 * @param {{ prompt?: string }} options Normalized configuration.
 * @returns {string} The configured override, or the built-in prompt.
 */
export function buildPrompt(options) {
  const override = typeof options?.prompt === 'string' ? options.prompt.trim() : ''
  return override === '' ? FREEHAND_PROMPT : override
}

/**
 * Count whitespace-separated words, the unit FreeHand's prompt budget uses.
 * @param {string} text Prompt text.
 * @returns {number} Word count.
 */
export function wordCount(text) {
  return text.split(/\s+/u).filter(Boolean).length
}
