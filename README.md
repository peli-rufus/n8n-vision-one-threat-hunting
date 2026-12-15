# n8n Vision One Threat Hunting

Two n8n workflows that turn public threat reporting into draft Trend Vision One hunts for analyst review. One builds a searchable schema reference in Qdrant. The other reads Google Alerts, extracts and validates threat intelligence, then optionally sends a draft report to Slack. Neither workflow runs hunts in Vision One.

| Workflow | What it does |
| --- | --- |
| [Schema knowledge-base ingestion](workflows/schema-kb-ingestion.json) | Manually pulls public Trend Vision One schema documentation, chunks it, embeds it, and writes it to Qdrant. |
| [Alert triage and hunt drafting](workflows/alert-triage.json) | Polls Google Alerts in Gmail, fetches approved publishers through Firecrawl, checks MITRE ATT&CK references, and drafts schema-grounded hunt queries. Slack delivery is opt-in. |

## Setup

1. Import both JSON files into a test n8n instance. Leave the triage workflow inactive. Install the Firecrawl community node (`@mendable/n8n-nodes-firecrawl`) only after reviewing and approving it for that instance. See [n8n workflow import](https://docs.n8n.io/workflows/export-import/).
2. In Qdrant, create a **new, empty** collection named `vision_one_schema_kb` with a 768-dimensional vector and cosine distance. Both workflows use [all-mpnet-base-v2](https://huggingface.co/sentence-transformers/all-mpnet-base-v2). If you change the embedding model, rebuild in a separate collection and update both workflows to use it. The schema source is [Trend Micro's public repository](https://github.com/trendmicro/tm-v1-schema); its contents are not bundled here.
3. Bind Hugging Face and a Qdrant credential with write access in the ingestion workflow. Run it manually once against the empty collection. Confirm the point count in Qdrant. If you want the optional **verify Qdrant point count** node, replace the reserved example endpoint, bind an n8n [Header Auth credential](https://docs.n8n.io/integrations/builtin/credentials/httprequest/) named for the `api-key` header, then enable the node. Save the key in n8n Credentials, not in node parameters or these files. Use read-only access for verification and retrieval when available.
4. In triage, bind Gmail OAuth, Firecrawl, Groq (all five model nodes), Hugging Face, and Qdrant read credentials. Verify that the configured Groq models are available in your account. Use a dedicated mailbox for public alerts. In **Extract Google Alert Article Links**, add exact publisher hostnames to `TRUSTED_PUBLISHERS`. The empty default blocks scraping. This checks the initial link only; configure your fetch service and network to block private destinations and enforce redirect restrictions.
5. Test with one known public article before activating the Gmail trigger. Inspect the relevance result, ATT&CK evidence, query, and Slack preview in the last formatting node. To opt in to delivery, bind a Slack credential, select your test recipient and enable the Slack node. Then activate polling only when you're comfortable with the results and cost.

## Operating notes

- Rebuild into a fresh collection, verify it, and then switch the triage workflow over. Ingestion appends; repeated runs against the same collection can create duplicate chunks. This release has no scheduled purge, collection delete, or live-workflow credentials.
- The external services receive the data you configure the workflows to send. Use public, non-sensitive content only. Treat article text and model output as untrusted. Review the source evidence, supported fields and syntax, and likely false positives before using a proposed hunt. A validator result is not proof a query works on your tenant.
- Treat workflow exports as sensitive by default. Check inline headers, credential references, destinations, pinned data, and node code before sharing. If a key has been exposed, [rotate or revoke it](https://qdrant.tech/documentation/cloud/authentication/#rotate-and-revoke-keys).

## Verification

Run `node --test tests/release.test.cjs` with Node.js 18 or newer. The checks parse both workflows, verify their connections, compile Code-node JavaScript, check release safety defaults, and exercise the article-link gate with synthetic inputs. They do not connect to n8n or any live service.

## License

[MIT](LICENSE) for this repository's workflow templates and guide. Third-party software and upstream schema documentation remain subject to their own terms. This is an independent project and is not affiliated with Trend Micro, n8n, or the other services referenced here.
