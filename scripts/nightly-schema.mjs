export const candidateSchema = {
  type: 'object', additionalProperties: false,
  required: ['candidateId', 'repository', 'sourceCommit', 'stableRelease', 'decision', 'summary', 'pages', 'evidence', 'verification', 'openQuestions'],
  properties: {
    candidateId: { type: 'string', pattern: '^[a-f0-9]{16}$' }, repository: { type: 'string' }, sourceCommit: { type: 'string', pattern: '^[a-f0-9]{40}$' }, stableRelease: { type: ['string', 'null'] }, decision: { type: 'string', enum: ['update-stable', 'update-preview', 'add-page', 'manual-investigation', 'no-doc-change'] }, summary: { type: 'string' },
    pages: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['englishPath', 'translationPath', 'operation', 'reason', 'englishContent', 'translationContent'], properties: { englishPath: { type: 'string' }, translationPath: { type: ['string', 'null'] }, operation: { type: 'string', enum: ['update', 'add'] }, reason: { type: 'string' }, englishContent: { type: 'string' }, translationContent: { type: ['string', 'null'] } } } },
    evidence: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['commit', 'path', 'claim', 'sourceUrl'], properties: { commit: { type: 'string' }, path: { type: 'string' }, claim: { type: 'string' }, sourceUrl: { type: 'string' } } } },
    verification: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['kind', 'command', 'expected', 'required'], properties: { kind: { type: 'string' }, command: { type: 'string' }, expected: { type: 'string' }, required: { type: 'boolean' } } } }, openQuestions: { type: 'array', items: { type: 'string' } },
  },
};
