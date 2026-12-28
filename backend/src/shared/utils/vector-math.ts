export function l2Normalize(vector: number[]): number[] {
  let sumSquares = 0;
  for (const value of vector) {
    if (!Number.isFinite(value)) {
      throw new Error('Vector contains non-finite numeric value');
    }
    sumSquares += value * value;
  }

  const norm = Math.sqrt(sumSquares);
  if (norm === 0) {
    return vector.map(() => 0);
  }

  return vector.map((value) => value / norm);
}

export function toPgVectorLiteral(vector: number[], expectedDimensions?: number): string {
  if (expectedDimensions !== undefined && vector.length !== expectedDimensions) {
    throw new Error(
      `Vector dimension mismatch: expected ${expectedDimensions}, received ${vector.length}`,
    );
  }

  const formatted: string[] = new Array(vector.length);
  for (let i = 0; i < vector.length; i++) {
    const value = vector[i];
    if (value === undefined || !Number.isFinite(value)) {
      throw new Error(`Vector contains non-finite value at index ${i}`);
    }
    formatted[i] = value.toString();
  }

  return `[${formatted.join(',')}]`;
}

/**
 * Deterministic token estimate tailored for mixed Vietnamese + English technical text.
 */
export function estimateTokenCount(text: string): number {
  const trimmed = text.trim();
  if (trimmed.length === 0) return 0;
  return Math.max(1, Math.ceil(trimmed.length / 3.5));
}
