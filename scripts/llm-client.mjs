const DEFAULT_TIMEOUT_MS = 900_000;

export const DOCUMENT_DECISIONS = new Set([
  'update-stable',
  'update-preview',
  'add-page',
  'manual-investigation',
  'no-doc-change',
]);

export function createLlmClient({
  baseUrl = process.env.LLM_BASE_URL,
  apiKey = process.env.LLM_API_KEY,
  allowLocalNoKey = process.env.LLM_ALLOW_LOCAL_NO_KEY === 'true',
  model = process.env.LLM_MODEL,
  timeoutMs = Number(process.env.LLM_TIMEOUT_SECONDS ?? 900) * 1000,
  fetcher = fetch,
} = {}) {
  const localEndpoint = typeof baseUrl === 'string' && /^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(?:\/|$)/u.test(baseUrl);
  if (!apiKey && !(allowLocalNoKey && localEndpoint)) return { enabled: false, async generate() { throw new Error('LLM_API_KEY is not configured.'); } };
  if (!baseUrl || !model) throw new Error('LLM_BASE_URL and LLM_MODEL are required when LLM_API_KEY is configured.');
  const endpoint = `${baseUrl.replace(/\/$/, '')}/responses`;
  return {
    enabled: true,
    async generate({ system, input, schema, reasoningEffort = process.env.LLM_REASONING_EFFORT }) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs || DEFAULT_TIMEOUT_MS);
      try {
        const response = await fetcher(endpoint, {
          method: 'POST',
          headers: {
            accept: 'application/json',
            'content-type': 'application/json',
            ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}),
          },
          body: JSON.stringify({
            model,
            input: [
              { role: 'system', content: [{ type: 'input_text', text: system }] },
              { role: 'user', content: [{ type: 'input_text', text: input }] },
            ],
            ...(reasoningEffort ? { reasoning: { effort: reasoningEffort } } : {}),
            text: { format: { type: 'json_schema', name: 'nightly_document_candidate', strict: true, schema } },
          }),
          signal: controller.signal,
        });
        const raw = await response.text();
        if (!response.ok) throw new Error(`LLM request failed (${response.status}).`);
        let envelope;
        try { envelope = JSON.parse(raw); } catch { throw new Error('LLM returned invalid JSON envelope.'); }
        const text = envelope.output_text ?? extractOutputText(envelope.output);
        if (!text) throw new Error('LLM returned no output text.');
        let result;
        try { result = JSON.parse(text); } catch { throw new Error('LLM returned invalid candidate JSON.'); }
        validateCandidate(result);
        return result;
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

function extractOutputText(output) {
  if (!Array.isArray(output)) return '';
  return output.flatMap((item) => item.content ?? [])
    .filter((part) => part.type === 'output_text' && typeof part.text === 'string')
    .map((part) => part.text).join('');
}

export function validateCandidate(candidate) {
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) throw new Error('Candidate must be an object.');
  if (!/^[a-f0-9]{16}$/.test(candidate.candidateId ?? '')) throw new Error('Candidate ID must be a 16-character hexadecimal string.');
  if (!/^[\w.-]+\/[\w.-]+$/.test(candidate.repository ?? '')) throw new Error('Candidate repository is invalid.');
  if (!/^[a-f0-9]{40}$/.test(candidate.sourceCommit ?? '')) throw new Error('Candidate sourceCommit must be a full SHA.');
  if (!DOCUMENT_DECISIONS.has(candidate.decision)) throw new Error('Candidate decision is invalid.');
  if (typeof candidate.summary !== 'string' || !candidate.summary.trim()) throw new Error('Candidate summary is required.');
  if (!Array.isArray(candidate.pages) || !Array.isArray(candidate.evidence) || !Array.isArray(candidate.verification) || !Array.isArray(candidate.openQuestions)) throw new Error('Candidate pages, evidence, verification, and openQuestions must be arrays.');
  for (const page of candidate.pages) {
    if (!page || typeof page !== 'object' || !['update', 'add'].includes(page.operation)) throw new Error('Candidate page operation is invalid.');
    for (const key of ['englishPath', 'reason', 'englishContent']) if (typeof page[key] !== 'string' || !page[key].trim()) throw new Error(`Candidate page ${key} is required.`);
    if (page.translationPath !== undefined && page.translationPath !== null && (typeof page.translationPath !== 'string' || !page.translationPath.trim())) throw new Error('Candidate translationPath is invalid.');
    if (page.translationContent !== undefined && page.translationContent !== null && typeof page.translationContent !== 'string') throw new Error('Candidate translationContent is invalid.');
  }
  for (const evidence of candidate.evidence) {
    if (!evidence || typeof evidence !== 'object' || !/^[a-f0-9]{40}$/.test(evidence.commit ?? '') || typeof evidence.path !== 'string' || !evidence.path.trim() || evidence.path.startsWith('/') || evidence.path.split('/').includes('..') || !/^[\w./()@+~-]+$/.test(evidence.path) || typeof evidence.claim !== 'string' || !evidence.claim.trim()) throw new Error('Each evidence item needs a full commit, path, and claim.');
  }
  for (const item of candidate.verification) {
    if (!item || typeof item !== 'object' || typeof item.kind !== 'string' || typeof item.command !== 'string' || typeof item.expected !== 'string' || typeof item.required !== 'boolean') throw new Error('Each verification item needs kind, command, expected, and required.');
  }
  if (candidate.decision === 'no-doc-change' || candidate.decision === 'manual-investigation') {
    if (candidate.pages.length) throw new Error(`${candidate.decision} candidates cannot contain pages.`);
  } else if (!candidate.pages.length) throw new Error(`${candidate.decision} candidates require at least one page.`);
  return candidate;
}
