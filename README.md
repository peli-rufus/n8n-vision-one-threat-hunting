# n8n Vision One Threat Hunting

Turn public threat reports into **draft Trend Vision One hunting queries** for an analyst to review. You don't need to connect a Vision One tenant to try these workflows. Neither workflow runs a hunt or changes anything in Vision One.

## Start here: why there are two workflows

1. **[Build the schema reference](workflows/schema-kb-ingestion.json).** This workflow reads Trend Micro's public schema documentation, breaks it into smaller passages, and stores them in Qdrant. Think of it as building a searchable reference for which fields Vision One uses.
2. **[Draft a hunt from an alert](workflows/alert-triage.json).** This workflow checks Gmail for Google Alerts, fetches articles from publishers you approve, checks the selected MITRE ATT&CK references, and looks up relevant schema passages. It uses those passages to draft and validate a query. You decide whether to use it. Posting to Slack is optional and starts off disabled.

For example, if a public article reports an unusual PowerShell process, the triage workflow can turn that behavior into a draft hunt and look up which fields describe a process and its command line. You still check that the article supports the behavior, that your tenant has the right telemetry, and that the query doesn't flood you with ordinary activity.

## See the workflows

### Schema reference ingestion

![Published ingestion path: manual start, fetch public schema, embed the text, write to Qdrant, then verify the collection](docs/images/schema-ingestion.svg)

This diagram shows the published template. There is no schedule or step that clears the collection.

#### Full ingestion canvas (earlier version)

![Redacted view of the original n8n schema-ingestion canvas](docs/images/schema-ingestion-canvas-redacted.png)

[View the full-size ingestion canvas](docs/images/schema-ingestion-canvas-redacted.png). This is the earlier layout, with private endpoint text masked. It shows a schedule and a clear-points step that are **not** in the downloadable workflow. Use the summary diagram above for the current setup.

### Draft a hunt from an alert

![Alert-to-hunt workflow: Gmail alert, approved article fetch, ATT&CK checks, Qdrant schema lookup, query validation, and an analyst report](docs/images/alert-to-hunt.svg)

The workflow stops short of running a hunt in Vision One. Review the source evidence and the draft query before you use it. The report can stay in n8n; Slack delivery is optional and disabled by default.

#### Full n8n canvas

![n8n canvas showing Gmail on the left, article and schema checks in the middle, and Slack formatting on the right](docs/images/alert-triage.png)

[Open the full-size screenshot](docs/images/alert-triage.png) to see the individual nodes. It shows the original layout.


## What you need

| Service | What it does | When you need it |
| --- | --- | --- |
| n8n | Runs the workflows. Each box on the canvas is a **node**, or one step. | Both workflows |
| Qdrant | Stores and searches your schema reference. A **collection** is the container for those records. | Both workflows |
| Hugging Face | Turns text into **embeddings**, numerical representations that let Qdrant find passages with related meanings. | Both workflows |
| Gmail and Google Alerts | Supply the public article links. | Alert triage only |
| Firecrawl | Fetches the approved article and returns its text. | Alert triage only |
| Groq or another compatible chat-model provider | Runs the models that classify articles, extract evidence, and draft or check hunts. | Alert triage only |
| Slack | Receives the final report if you enable delivery. | Optional |

Use a test n8n instance and a dedicated mailbox for public alerts. Check provider usage limits and costs before turning on unattended runs.

## 1. Import both workflows

1. Open each JSON file above and download its **raw** contents, not the GitHub preview page.
2. Open a blank workflow in n8n and choose **Import from File**. Import one JSON per workflow. See the [n8n import guide](https://docs.n8n.io/workflows/export-import/) if your editor looks different.
3. Leave the alert triage workflow inactive. If **Extract Web Content** shows up as an unknown node, your instance needs the Firecrawl community package, `@mendable/n8n-nodes-firecrawl`. Review it before installing it on an instance you control.

A **credential** in n8n is a saved login or API key. Open a node, select an existing credential or create one, and enter the secret only in the credential dialog. The templates don't come with working credentials. Don't paste keys into Code nodes, inline HTTP headers, screenshots, or GitHub.

## 2. Build the schema reference first

1. In Qdrant, create a **new, empty** collection called `vision_one_schema_kb`. Set vector size to **768** and distance to **Cosine**. Both workflows use [all-mpnet-base-v2](https://huggingface.co/sentence-transformers/all-mpnet-base-v2); the collection settings must match the model's output. See [Qdrant collections](https://qdrant.tech/documentation/concepts/collections/).
2. In the ingestion workflow, open **Embeddings HuggingFace Inference** and select your Hugging Face credential. Open **Qdrant Vector Store1**, select a Qdrant credential with write access, and confirm it points to the new collection.
3. Run the workflow once from **Manual Trigger**. It fetches the [public Trend Micro schema files](https://github.com/trendmicro/tm-v1-schema), splits the text into passages, and writes those passages to Qdrant.
4. Open the collection in Qdrant. **You're ready for triage when the point count is above zero.** A point is one stored record. If the run fails partway through, inspect the failed node and the collection before retrying: a failed run may already have written records.

You can leave **verify Qdrant point count** disabled and use the Qdrant dashboard. To enable the node, replace its example URL with your cluster's collection endpoint and select an n8n [Header Auth credential](https://docs.n8n.io/integrations/builtin/credentials/httprequest/) with header name `api-key`. Use a read-only key for that check where available.

**When you refresh the schema:** build into a fresh collection under a new name, verify it, then point triage at it. Ingestion adds records; running it repeatedly against the same collection can create duplicates. This template does not wipe the old collection or schedule a rebuild.

## 3. Configure alert triage

1. **Gmail Trigger:** connect the mailbox that actually receives your Google Alerts. The template filters for Google's alert sender; look at a real alert in your mailbox so you know what the trigger should match.
2. **Extract Google Alert Article Links:** in this Code node, find `TRUSTED_PUBLISHERS` and add the exact hostname of a publisher you trust, for example `'www.example.com',` (replace it with a real publisher). Enter only the hostname, without `https://` or a path. `example.com` and `www.example.com` are different entries. The empty list intentionally fetches nothing. This check covers the initial link only; apply redirect and private-network restrictions in your fetch service or network too.
3. **Extract Web Content:** select your Firecrawl credential.
4. **Groq Chat Model1–5:** bind a credential to all five model nodes. Check that the configured models are available from your provider.
5. **Retrieve Vision One KB Context** and **Qdrant Vector Store:** bind Hugging Face and a Qdrant read credential. Use the same embedding model and collection you used for ingestion.
6. Leave **Send Vision One Report to Slack** disabled for your first test.

### Optional: use a different LLM or run locally

**Choose your chat model.** Groq is the default, not a requirement. Add an n8n chat-model node for your preferred compatible provider, configure it, and wire it to the **Chat Model** input on whichever of the five AI steps you want to switch. Leave the output parsers connected. Test one step with a public article first: the replacement model must follow the prompt and return JSON that the attached parser accepts.

**Run the chat model locally.** Install Ollama, pull a model your machine can run, and use the [Ollama Chat Model node](https://docs.n8n.io/integrations/builtin/cluster-nodes/sub-nodes/n8n-nodes-langchain.lmchatollama/) with an [Ollama credential](https://docs.n8n.io/integrations/builtin/credentials/ollama/). Use an Ollama address reachable from n8n. If n8n runs in Docker, its `localhost` is the n8n container, not the host. Use the Ollama service name on the shared Docker network or your Docker setup's host address. Don't expose Ollama directly to the public internet.

**Host n8n locally.** Follow the [n8n Docker Compose guide](https://docs.n8n.io/deploy/host-n8n/install-options/install-using-docker-compose.md) and keep persistent storage for n8n. Then open your local editor and import the same JSON files. Running n8n or the chat model locally doesn't make the whole workflow local: the default still calls Gmail, Firecrawl, GitHub, MITRE ATT&CK, Hugging Face, Qdrant if cloud-hosted, and Slack if enabled. Swapping the chat model doesn't require reindexing Qdrant; changing the embedding model does.

## 4. Follow one alert through a test run

Use a real Google Alert containing a known public article from your allowlist. Use the Gmail trigger's test control and follow its prompt; if it's waiting for a new event, send or receive a new **matching** alert rather than assuming it will replay old mail. Inspect the execution in n8n by opening each node and reading its output.

| Checkpoint | What to look for |
| --- | --- |
| **Gmail Trigger** | The test alert appears as an input item. |
| **Extract Google Alert Article Links** | The article URL appears, and its hostname matches the allowlist. |
| **Article Relevance Classifier** | It identifies concrete behavior worth hunting. Some articles should stop here, like a generic news summary with no technical evidence. |
| **Qdrant Vector Store** | It returns relevant schema passages, not just any text from the collection. |
| **Validate Vision One Hunt Query** | The draft uses fields supported by the retrieved schema. Independently review the evidence, syntax, coverage and likely false positives. |
| **Format Vision One Report for Slack** | Review the final output in n8n without sending anything. |

Only after the preview looks right, add a Slack credential, select a test recipient, enable the Slack node, and verify one delivery. Activate Gmail polling only when you're happy with the results and provider costs. Treat article text and model output as untrusted and use only public, non-sensitive inputs. A validation pass is not proof the hunt works on your tenant.

## If you get stuck

| Symptom | Start here |
| --- | --- |
| Ingestion finishes but Qdrant shows zero points | Check the execution for an empty file list or a failure in the embedding or vector store node. Confirm you're viewing the collection that the workflow writes to. |
| Qdrant returns `403 Forbidden` | Verify that the key belongs to the intended cluster and allows the action. Ingestion needs write access; triage and point-count verification need read access. If using the optional HTTP verification node, check its separate Header Auth credential. |
| Qdrant reports the wrong vector size | Confirm that both workflows use the same model and that the collection expects 768 dimensions. Don't mix embeddings from different models. |
| Gmail delivered an alert but no article was fetched | Check the link extractor output and the exact allowlisted hostname. A blocked link or an irrelevant alert should not continue. |
| No draft hunt or Slack message appears | Follow the execution to the first node that stopped. A report can fail the evidence or validation checks, and Slack delivery is deliberately disabled on import. |

## Release checks and license

Run `node --test tests/release.test.cjs` with Node.js 18 or newer to check workflow structure, JavaScript syntax, safety defaults and URL filtering. These checks use no credentials and do not connect to n8n or any provider.

Before sharing an export, check inline headers, credential references, URLs, pinned data, and Code nodes again. If a key has been exposed, [rotate or revoke it](https://qdrant.tech/documentation/cloud/authentication/#rotate-and-revoke-keys).

[MIT](LICENSE) for these workflow templates and this guide. Third-party software and upstream schema documentation remain subject to their own terms. This independent project is not affiliated with the services it references.
