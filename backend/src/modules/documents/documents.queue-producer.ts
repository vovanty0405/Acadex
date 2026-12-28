import {
  getDlqQueue,
  getIngestionQueue,
  type DlqJobData,
  type IngestionJobData,
} from '../../config/queues';
import { NotFoundError } from '../../shared/errors/app-error';

export interface DlqJobDto {
  jobId: string;
  name: string;
  data: DlqJobData;
  timestamp: number;
}

export interface IngestionQueueProducer {
  enqueueDocument(data: IngestionJobData): Promise<string>;
  listDlqJobs(limit?: number): Promise<DlqJobDto[]>;
  retryDlqJob(jobId: string, triggeredBy: string): Promise<{ newJobId: string; documentId: string }>;
}

export class BullMqIngestionQueueProducer implements IngestionQueueProducer {
  async enqueueDocument(data: IngestionJobData): Promise<string> {
    const job = await getIngestionQueue().add('ingest-document', data);
    return job.id ?? `${data.documentId}:v${data.version}`;
  }

  async listDlqJobs(limit = 50): Promise<DlqJobDto[]> {
    const jobs = await getDlqQueue().getJobs(['waiting', 'delayed', 'failed', 'active'], 0, limit - 1, false);
    return jobs.map((job) => ({
      jobId: job.id ?? 'unknown',
      name: job.name,
      data: job.data,
      timestamp: job.timestamp,
    }));
  }

  async retryDlqJob(
    jobId: string,
    triggeredBy: string,
  ): Promise<{ newJobId: string; documentId: string }> {
    const dlqJob = await getDlqQueue().getJob(jobId);
    if (!dlqJob) {
      throw new NotFoundError(`DLQ job "${jobId}" not found`);
    }

    const newJob = await getIngestionQueue().add('ingest-document', {
      documentId: dlqJob.data.documentId,
      version: dlqJob.data.version,
      triggeredBy,
    });

    await dlqJob.remove();

    return {
      newJobId: newJob.id ?? `${dlqJob.data.documentId}:retry`,
      documentId: dlqJob.data.documentId,
    };
  }
}
