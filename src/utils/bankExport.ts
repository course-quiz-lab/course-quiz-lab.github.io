import type { Bank, QuestionItem } from '../types/bank';

/** 题库导出使用的 schema 地址（与导入校验共用） */
export const BANK_EXPORT_SCHEMA_URL =
  'https://course-quiz-lab.github.io/json-schema/v1/bank.schema.json';

/** 字母标签 → 数字索引: A→0, B→1, ... */
function labelToIndex(label: string): number {
  return label.toUpperCase().charCodeAt(0) - 65;
}

/** 将内部题目转换为符合 schema 的题目对象（不含内部 id） */
export function questionToSchema(q: QuestionItem): Record<string, unknown> {
  const base: Record<string, unknown> = {
    type: q.type,
    stem: q.stem,
    analysis: q.analysis,
    difficulty: q.difficulty,
  };

  // options: 对象数组 → 字符串数组（判断题不输出此字段）
  if (q.type !== 'judge') {
    base.options = q.options.map((o) => o.text);
  }

  // answer: 字母标签 → schema 格式
  if (q.type === 'judge') {
    base.answer = q.answer.includes('T');
  } else if (q.type === 'single') {
    const idx = q.answer.length > 0 ? labelToIndex(q.answer[0]) : 0;
    base.answer = idx;
  } else {
    // multiple / indeterminate
    base.answer = q.answer.map((label) => labelToIndex(label));
  }

  return base;
}

/**
 * 将内部 Bank 格式转换为符合 schema 的导出格式（不含 $schema）。
 * 转换要点：
 *  - meta → metadata
 *  - options: {id,text,index}[] → string[]
 *  - answer: 字母标签数组 → 数字索引 / 布尔值
 */
export function bankToSchemaFormat(bank: Bank) {
  const { meta, questions, ...rest } = bank;
  // 排除仅内部使用的字段：id（题库标识）、total（导入时会自动重新计算）
  const { id: _id, total: _total, ...metadata } = meta;
  return {
    ...rest,
    metadata,
    questions: questions.map(questionToSchema),
  };
}
