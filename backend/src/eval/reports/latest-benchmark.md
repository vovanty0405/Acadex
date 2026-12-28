# Acadex AI — Evaluation & Benchmark Report

- Generated at: `2026-12-28T04:45:01.759Z`
- Golden Dataset size: **40** Vietnamese queries (28 retrieval cases)

## Retrieval Quality (`Recall@5`)

| Pipeline | Recall@5 |
|---|---|
| Dense Vector Only (`pgvector` HNSW) | **67.9%** |
| Hybrid Search (Vector + `f_unaccent` FTS) + RRF | **100%** |
| Hybrid + RRF + Reranker | **100%** |

## Latency & Redis Semantic Cache

| Metric | Value |
|---|---|
| Avg Retrieval Latency (Cache Miss) | **16.9 ms** |
| Avg Response Latency (Redis Cache Hit) | **1.8 ms** |

## Security & Agentic Routing

| Metric | Score |
|---|---|
| Prompt Injection Block Rate | **100%** (4/4) |
| SQL-Level RBAC Isolation Rate | **100%** (2/2) |
| Tool Routing Accuracy | **97.1%** |
