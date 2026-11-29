import { validateBenchmarks, validateCodingAgents } from '../../shared/benchmark-schema.mjs';
import { createSnapshotService } from './snapshotService';

export const benchmarkService = createSnapshotService({
  file: 'benchmarks.json', cacheKey: 'ai-radar_benchmarks_v1', validate: validateBenchmarks
});

export const codingAgentService = createSnapshotService({
  file: 'coding-agents.json', cacheKey: 'ai-radar_coding_agents_v1', validate: validateCodingAgents
});
