import type { QuestionItem } from '../types/bank';
import type { AiAnalysisCacheEntry, AiSettings } from '../types/settings';
import { getEffectivePromptTemplate } from './aiSettings';
import { questionKey } from './dedup';
import { simpleHash } from './hash';
import {
  clearAiAnalysisCacheStore,
  countAiAnalysisCache,
  getAiAnalysisCache,
  putAiAnalysisCache,
} from './idb';

/** 内存缓存：同一页面来回切题时避免反复读 IndexedDB */
const memory = new Map<string, AiAnalysisCacheEntry>();

function normalizeIds(ids: string[]) {
  return [...ids].sort().join(',');
}

/**
 * 缓存键 = 题目内容 + 用户所选 + 正确答案 + 模型 + 思考深度 + 生效提示词。
 * 任一配置变化都会自然产生新键，避免改配置后误用旧解析。
 */
export function buildAiAnalysisCacheKey(
  question: QuestionItem,
  selected: string[],
  settings: AiSettings,
) {
  const promptHash = simpleHash(getEffectivePromptTemplate(settings));
  return simpleHash(
    [
      questionKey(question),
      normalizeIds(selected),
      normalizeIds(question.answer),
      settings.model,
      settings.reasoningEffort,
      promptHash,
    ].join('|'),
  );
}

export async function loadAiAnalysis(
  question: QuestionItem,
  selected: string[],
  settings: AiSettings,
): Promise<AiAnalysisCacheEntry | undefined> {
  const key = buildAiAnalysisCacheKey(question, selected, settings);
  const inMemory = memory.get(key);
  if (inMemory) return inMemory;

  const stored = await getAiAnalysisCache(key);
  if (stored) memory.set(key, stored);
  return stored;
}

export async function saveAiAnalysis(params: {
  question: QuestionItem;
  selected: string[];
  settings: AiSettings;
  content: string;
}): Promise<AiAnalysisCacheEntry> {
  const entry: AiAnalysisCacheEntry = {
    key: buildAiAnalysisCacheKey(
      params.question,
      params.selected,
      params.settings,
    ),
    questionKey: questionKey(params.question),
    content: params.content,
    model: params.settings.model,
    createdAt: Date.now(),
  };
  memory.set(entry.key, entry);
  await putAiAnalysisCache(entry);
  return entry;
}

export function countCachedAiAnalyses() {
  return countAiAnalysisCache();
}

export async function clearCachedAiAnalyses() {
  memory.clear();
  await clearAiAnalysisCacheStore();
}
