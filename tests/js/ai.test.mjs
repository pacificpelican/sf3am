import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.matchMedia = () => ({ matches: false });
const { ai } = await import('../../js/ai.js');
const { storage } = await import('../../js/storage.js');

test('server AI remains available to guest sessions', () => {
  const previous = { php: storage.php, user: storage.user, aiTier: storage.aiTier };
  try {
    storage.php = true;
    storage.aiTier = 'Cloud Provider';
    storage.user = null;
    assert.equal(ai.available, true);
  } finally {
    Object.assign(storage, previous);
  }
});

test('static mode still uses directly available local Ollama without an account', async () => {
  const previous = {
    php: storage.php,
    user: storage.user,
    aiTier: storage.aiTier,
    directOllama: storage.directOllama,
    ollamaModel: storage.ollamaModel,
  };
  const previousFetch = globalThis.fetch;
  try {
    storage.php = false;
    storage.user = null;
    storage.aiTier = 'Ollama (Local)';
    storage.directOllama = true;
    storage.ollamaModel = 'llama3.2';
    let request;
    globalThis.fetch = async (url, options) => {
      request = { url, options };
      return { json: async () => ({ message: { content: 'Local reply' }, model: 'llama3.2' }) };
    };

    assert.equal(ai.available, true);
    assert.deepEqual(await ai.chat({ messages: [{ role: 'user', content: 'Hello' }] }), {
      text: 'Local reply',
      tier: 'ollama',
      model: 'llama3.2',
    });
    assert.equal(request.url, 'http://localhost:11434/api/chat');
    assert.equal(request.options.credentials, undefined);
  } finally {
    Object.assign(storage, previous);
    globalThis.fetch = previousFetch;
  }
});
