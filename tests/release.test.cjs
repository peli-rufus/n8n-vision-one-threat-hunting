const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');

const names = ['alert-triage', 'schema-kb-ingestion'];
const read = name => readFileSync(join(__dirname, '..', 'workflows', name + '.json'), 'utf8');
const [triage, ingest] = names.map(name => JSON.parse(read(name)));
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;

test('both exports are inactive, portable and syntactically valid', () => {
  for (const [index, wf] of [triage, ingest].entries()) {
    assert.equal(wf.active, false);
    assert.deepEqual(wf.pinData, {});
    assert.equal(wf.settings.availableInMCP, false);
    const nodeNames = new Set(wf.nodes.map(node => node.name));
    assert.equal(nodeNames.size, wf.nodes.length);
    for (const [from, ports] of Object.entries(wf.connections)) {
      assert.ok(nodeNames.has(from), from);
      for (const links of Object.values(ports).flat(2)) {
        assert.ok(nodeNames.has(links.node), links.node);
      }
    }
    for (const node of wf.nodes) {
      assert.equal(node.credentials, undefined);
      assert.equal(node.webhookId, undefined);
      for (const header of node.parameters.headerParameters?.parameters ?? []) {
        assert.doesNotMatch(header.name, /authorization|api[-_ ]?key|secret|token|cookie/i);
      }
      if (node.type === 'n8n-nodes-base.code') {
        assert.doesNotThrow(() => new AsyncFunction(node.parameters.jsCode), node.name);
      }
    }
    assert.ok(!/cloud\.qdrant\.io|hooks\.slack\.com\/services\/|github_pat_|\bgh[pousr]_[a-z0-9]{20,}|\bxox[baprs]-|BEGIN [A-Z ]*PRIVATE KEY/i.test(read(names[index])));
  }
});

test('ingestion has no delete, scheduled rebuild or live point-count endpoint', () => {
  assert.equal(ingest.nodes.filter(n => n.type === 'n8n-nodes-base.manualTrigger').length, 1);
  assert.ok(ingest.nodes.every(n => !/scheduleTrigger|points\/delete/.test(n.type + n.parameters.url)));
  assert.ok(ingest.nodes.every(n => !['DELETE', 'PUT'].includes(n.parameters.method)));
  const verification = ingest.nodes.find(n => n.name === 'verify Qdrant point count');
  assert.equal(verification.disabled, true);
  assert.match(verification.parameters.url, /^https:\/\/qdrant\.example\.invalid\//);
  assert.equal(verification.parameters.genericAuthType, 'httpHeaderAuth');
  const vectorNodes = [triage, ingest].map(wf => wf.nodes.find(n => n.type.endsWith('vectorStoreQdrant')));
  assert.equal(vectorNodes[0].parameters.qdrantCollection.value, vectorNodes[1].parameters.qdrantCollection.value);
  const slack = triage.nodes.find(n => n.type === 'n8n-nodes-base.slack');
  assert.equal(slack.disabled, true);
  assert.equal(slack.parameters.user.value, '');
});

test('publisher gate denies by default and permits only a configured HTTPS host', async () => {
  const { parameters } = triage.nodes.find(n => n.name === 'Extract Google Alert Article Links');
  const build = source => new AsyncFunction('$input', '$', source);
  const run = async (source, destination, useText=false) => {
    const link = 'https://www.google.com/url?rct=j&url=' + encodeURIComponent(destination);
    const input = useText ? { text: link } : { html: '<a href="' + link + '">Public alert</a>' };
    return build(source)({ first: () => ({ json: input }) }, () => ({ first: () => ({ json: input }) }));
  };
  const defaultSource = parameters.jsCode;
  const configured = defaultSource.replace("// 'www.example.com',", "'www.example.com',");
  for (const bad of ['http://www.example.com/news', 'https://www.example.com.evil.invalid/news',
    'https://www.example.com@evil.invalid/', 'https://127.0.0.1/', 'https://www.example.com:443/',
    'https://www.example.com\\@evil.invalid/', 'https://www.example.com/x\n']) {
    const items = await run(configured, bad.trim() === bad ? bad : bad + 'y');
    assert.equal(items.some(i => i.json.url), false, bad);
  }
  const article = 'https://www.example.com/news';
  assert.equal((await run(defaultSource, article)).some(i => i.json.url), false);
  assert.equal((await run(configured, article)).some(i => i.json.url === article), true);
  assert.equal((await run(configured, article, true)).some(i => i.json.url === article), true);
});
