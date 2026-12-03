import { pathToFileURL } from 'node:url';
import { createLlmClient } from './llm-client.mjs';
import { candidateSchema } from './nightly-schema.mjs';

export async function probeModel(client = createLlmClient()) {
  const sample = {
    candidateId: '0'.repeat(16), repository: 'example/probe', sourceCommit: '0'.repeat(40),
    stableRelease: null, decision: 'no-doc-change', summary: 'OK', pages: [],
    evidence: [], verification: [], openQuestions: [],
  };
  await client.generate({ system: 'Return the supplied synthetic candidate unchanged.', input: JSON.stringify(sample), schema: candidateSchema });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await probeModel();
    console.log('Model preflight passed.');
  } catch (error) {
    console.error('::error::Model preflight failed. ' + error.message.replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A'));
    process.exitCode = 1;
  }
}
