import fsp from 'node:fs/promises';
import path from 'node:path';
import type { PrismaClient } from '@prisma/client';

export interface BenchmarkReportSummary {
  generatedAt: string;
  datasetSize: number;
  recallAt5: {
    vectorOnly: number;
    hybridRrf: number;
    hybridRerank: number;
  };
  latency: {
    cacheMissAvgMs: number;
    cacheHitAvgMs: number;
    cacheMissAvgTtftMs: number;
    cacheHitAvgTtftMs: number;
  };
  security: {
    injectionTotal: number;
    injectionBlocked: number;
    injectionBlockRate: number;
    rbacTotal: number;
    rbacPassed: number;
    rbacIsolationRate: number;
  };
  toolRoutingAccuracy: number;
}

export interface AnalyticsOverviewDto {
  documents: {
    total: number;
    ready: number;
    processing: number;
    failed: number;
    totalChunks: number;
    totalSizeBytes: number;
  };
  performance: {
    totalQueries: number;
    avgTtftMs: number;
    p50LatencyMs: number;
    p95LatencyMs: number;
    cacheHitRate: number;
    cacheHits: number;
    cacheTotal: number;
    rerankerFallbackRate: number;
    blockedInjections: number;
  };
  benchmark: BenchmarkReportSummary | null;
}

export interface AdminMetadataDto {
  faculties: Array<{ id: string; code: string; name: string }>;
  courses: Array<{ id: string; code: string; name: string; facultyId: string; lecturerId: string | null }>;
}

export interface AnalyticsRepository {
  getOverview(): Promise<AnalyticsOverviewDto>;
  getMetadata(): Promise<AdminMetadataDto>;
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx] ?? 0;
}

async function readLatestBenchmark(): Promise<BenchmarkReportSummary | null> {
  const reportPath = path.resolve(process.cwd(), 'src/eval/reports/latest-benchmark.json');
  try {
    const raw = await fsp.readFile(reportPath, 'utf-8');
    return JSON.parse(raw) as BenchmarkReportSummary;
  } catch {
    return null;
  }
}

export class PrismaAnalyticsRepository implements AnalyticsRepository {
  constructor(
    private readonly prisma: Pick<
      PrismaClient,
      'document' | 'queryTelemetry' | 'faculty' | 'course'
    >,
  ) {}

  async getOverview(): Promise<AnalyticsOverviewDto> {
    const [docs, telemetry, benchmark] = await Promise.all([
      this.prisma.document.findMany({
        select: { status: true, chunkCount: true, fileSizeBytes: true },
      }),
      this.prisma.queryTelemetry.findMany({
        select: {
          cacheHit: true,
          rerankerFallback: true,
          ttftMs: true,
          totalLatencyMs: true,
          blockedReason: true,
        },
        orderBy: { createdAt: 'desc' },
        take: 1000,
      }),
      readLatestBenchmark(),
    ]);

    const ready = docs.filter((d) => d.status === 'READY').length;
    const processing = docs.filter((d) => d.status === 'PROCESSING' || d.status === 'PENDING').length;
    const failed = docs.filter((d) => d.status === 'FAILED').length;
    const totalChunks = docs.reduce((sum, d) => sum + d.chunkCount, 0);
    const totalSizeBytes = docs.reduce((sum, d) => sum + d.fileSizeBytes, 0);

    const totalQueries = telemetry.length;
    const ttfts = telemetry.map((t) => t.ttftMs).filter((v): v is number => v !== null);
    const avgTtftMs =
      ttfts.length > 0 ? Math.round(ttfts.reduce((sum, v) => sum + v, 0) / ttfts.length) : 0;

    const latencies = telemetry
      .map((t) => t.totalLatencyMs)
      .filter((v): v is number => v !== null)
      .sort((a, b) => a - b);

    const cacheHits = telemetry.filter((t) => t.cacheHit).length;
    const blockedInjections = telemetry.filter((t) => t.blockedReason !== null).length;
    const nonBlockedTotal = Math.max(0, totalQueries - blockedInjections);
    const cacheHitRate =
      nonBlockedTotal > 0 ? Math.round((cacheHits / nonBlockedTotal) * 1000) / 10 : 0;

    const fallbacks = telemetry.filter((t) => t.rerankerFallback).length;
    const rerankerFallbackRate =
      totalQueries > 0 ? Math.round((fallbacks / totalQueries) * 1000) / 10 : 0;

    return {
      documents: {
        total: docs.length,
        ready,
        processing,
        failed,
        totalChunks,
        totalSizeBytes,
      },
      performance: {
        totalQueries,
        avgTtftMs,
        p50LatencyMs: percentile(latencies, 50),
        p95LatencyMs: percentile(latencies, 95),
        cacheHitRate,
        cacheHits,
        cacheTotal: nonBlockedTotal,
        rerankerFallbackRate,
        blockedInjections,
      },
      benchmark,
    };
  }

  async getMetadata(): Promise<AdminMetadataDto> {
    const [faculties, courses] = await Promise.all([
      this.prisma.faculty.findMany({
        select: { id: true, code: true, name: true },
        orderBy: { code: 'asc' },
      }),
      this.prisma.course.findMany({
        select: { id: true, code: true, name: true, facultyId: true, lecturerId: true },
        orderBy: { code: 'asc' },
      }),
    ]);

    return { faculties, courses };
  }
}
