import type { Paper } from '../types/quiz';

/**
 * 单题的来源题库名：优先使用组卷时固化的逐题来源。
 * 旧试卷缺少 `questionSources` 时，只有单一题库的试卷才能确定归属。
 */
export function paperQuestionBankName(
  paper: Paper,
  questionId: string,
): string | undefined {
  const stored = paper.questionSources?.[questionId]?.bankName;
  if (stored) return stored;
  if (paper.bankNames?.length === 1) return paper.bankNames[0];
  return undefined;
}

/** 试卷是否由多个题库合并生成（逐题来源与试卷级来源合并判断） */
export function paperHasMultipleBanks(paper: Paper): boolean {
  const names = new Set<string>(paper.bankNames ?? []);
  for (const question of paper.questions) {
    const stored = paper.questionSources?.[question.id]?.bankName;
    if (stored) names.add(stored);
    if (names.size > 1) return true;
  }
  return false;
}
