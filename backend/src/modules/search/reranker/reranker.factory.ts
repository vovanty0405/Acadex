import { env } from '../../../config/env';
import { CohereRerankerProvider } from './cohere.provider';
import { JinaRerankerProvider } from './jina.provider';
import { NoopRerankerProvider } from './noop.provider';
import type { RerankerProvider } from './reranker.interface';

export function createRerankerProvider(
  provider: 'jina' | 'cohere' | 'none' = env.RERANKER_PROVIDER,
): RerankerProvider {
  if (provider === 'jina') {
    // Avoid failing + logging warnings on every query when the optional Jina key is not configured
    return env.JINA_API_KEY.trim() ? new JinaRerankerProvider() : new NoopRerankerProvider();
  }
  if (provider === 'cohere') {
    return env.COHERE_API_KEY.trim() ? new CohereRerankerProvider() : new NoopRerankerProvider();
  }
  return new NoopRerankerProvider();
}
