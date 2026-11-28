# Test-knowledge Skill review and OpenCode trial

2026-11-27: retain one `test-knowledge-orchestrator` entry, including repository access. Prioritize binding selection, execution boundaries, and host usability; do not add a generic scheduling framework.

## Official practices and review criteria

| Criterion | Practice adopted | Finding and change |
|---|---|---|
| Correct activation | Agent Skills requires a description of the task and when to use it [1] | Add case, graph, NV/AT/MML, and codedoc keywords plus exclusions |
| On-demand context | The official PDF Skill separates branches such as forms into references [3] | Add a need-to-reference table; resolve installed paths from the Skill root |
| Deterministic fragile decisions | Anthropic adjusts freedom to task fragility [2] | Keep binding checks in the resolver; fix duplicate operations and access-mode mismatches returning ready |
| Stopping and result rules | Adapt workflow and feedback guidance [2] | Separate planning from execution; add default budgets, retry limits, status meanings, and examples |
| Real task evaluation | Official guidance calls for evaluation with actual tasks and models [2] | Add positive/negative triggers, dependencies, failures, scope, and evidence cases without claiming model evaluation has run |
| Actual host loading | OpenCode V1 directory, permission, and skill-tool contracts [4] | Add installation and trial guidance; check native discovery instead of treating file copying as loading proof |

These are project review criteria, not a ranking of Skills. Official examples inform structure; they do not establish measured superiority on our tasks.

## Specific fixes

1. Two bindings for the same resource and operation previously produced two ready results. Both are now blocked, while distinct operations retain independent valid bindings.
2. An MCP resource incorrectly referencing a Skill could be ready. Resource mode, binding mode, and entry kind must now agree; the reverse mismatch is also blocked.
3. The entry lacked an explicit plan-only branch and a usable OpenCode trial. Planning now reads map metadata without external retrieval or repository acquisition.

`ready` still means configuration validation only; installation, permissions, and actual retrieval are separate checks. No standalone repository Skill or orchestrator RunbookSet entry was added.

## Evaluation and evidence layers

- Resolver and catalog regressions: `node --test examples/knowledge-map/access.test.cjs`.
- Live directory queries: `node examples/knowledge-map/workspace.cjs verify`, using the existing local UModel without restarting the memory service.
- Host installation: compare every file hash and confirm name/location with `opencode debug skill`.
- Model behavior: [skill-evals.json](../../../examples/knowledge-map/skill-evals.json) contains 14 scenarios covering dedicated setup instructions, platform fallback, failed session reload, and content relevance. Fix the model, fixtures, and versions; run isolated sessions and retain tool traces. Currently marked not run.
- Real upstream integration: case MCP, graph MCP, manual Skill, and repository remain placeholders. Do not report successful Wiki/RAG/code retrieval.

Static and deterministic checks do not establish activation accuracy, end-to-end success rate, or latency gains. Run scenarios with the actual OpenCode model and improve from observed failures rather than only adding rules.

Validation on 2026-11-27 passed: 22 Node tests, 8 live directory queries, Skill format validation, 91 local links, and paired English/Chinese code blocks. All 8 installed files match source hashes; native OpenCode discovery found exactly the intended location. Running the installed resolver from a temporary directory also correctly blocked the placeholder repository. The original OpenCode configuration hash is unchanged.

Model behavior evaluation and real upstream retrieval were not run. `make guard` / `make test-service` were not run because public APIs, service boundaries, Query Service, the MCP server, and Web UI were unchanged. Existing unrelated dirty files were preserved; `git diff --check` passed.

## Installation and first trial

2026-11-28 update: tool declarations contain complete MCP connection metadata and dedicated installation instructions; the same RunbookSet includes a directly readable setup guide. Orchestration prefers tool-specific information, falls back to the shared platform, and rediscovers/verifies capabilities after setup. Plan-only mode does not install. Descriptions, topics, and scope drive resource selection; transport and installation status do not establish relevance.

This update passed 38 Node tests, 12 live catalog queries (including inline guide text and metadata read-back), Skill validation, 153 native example validations, and paired code-block checks. The second workspace apply produced zero writes. OpenCode 1.19.5 discovered the updated Skill; all 9 installed files match source hashes and the configuration hash is unchanged. Backups and verification records are in `.run/knowledge-map/tool-setup-20261128/`. Real MCP/Skill installation, upstream retrieval, and model behavior evaluation were not run: endpoints, packages, and platform details remain placeholders. Core API, service, query, and MCP implementations were unchanged, so service-level guard/tests were not run.

The installed OpenCode version was measured as 1.19.5; use V1 discovery rules. The global target is `~/.config/opencode/skills/test-knowledge-orchestrator/`. Copy the full directory without changing providers, models, permissions, or MCP configuration.

See the [OpenCode reference](../../../skills/test-knowledge-orchestrator/references/opencode.md) for commands and a copyable trial prompt. Where the local configuration has no UModel MCP, explicitly supply the local REST address and workspace to verify discovery, resource selection, dependencies, and placeholder blocking.

Maintain the repository source. After updates, synchronize the full Skill and verify discovery selects the intended copy; preserve a recoverable backup before replacing an existing same-name installation. Installation does not configure real upstream access.

## Research sources

Primary sources reviewed on 2026-11-27:

1. [Agent Skills Specification](https://agentskills.io/specification): activation descriptions, package layout, progressive loading, and validation.
2. [Anthropic Skill authoring best practices](https://platform.claude.com/docs/en/agents-and-tools/agent-skills/best-practices): degrees of freedom, workflows, feedback, and evaluation.
3. [Anthropic PDF Skill](https://github.com/anthropics/skills/blob/main/skills/pdf/SKILL.md): concrete activation and branch-reference examples.
4. [OpenCode V1 Agent Skills](https://opencode.ai/v1/docs/skills/): discovery, frontmatter, the skill tool, and permissions.

Design background: [test-knowledge orchestration](../architecture/test-knowledge-orchestrator.md).
