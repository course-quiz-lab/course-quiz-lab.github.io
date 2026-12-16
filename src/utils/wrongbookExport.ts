import type { Bank } from '../types/bank';
import type { QuestionType } from '../types/core';
import type { WrongBookItem } from './wrongbook';

export interface WrongBookExportOptions {
  /** 导出名称：作为新题库的名称 */
  name: string;
  /** 课程范围：空数组表示全部课程 */
  courses: string[];
  /** 题型范围：空数组表示全部题型 */
  types: QuestionType[];
  /** 最小累计答错次数：达到该值的错题才导出，不传按 1 次处理 */
  minWrongCount?: number;
}

/** 按课程、题型与错误次数范围筛选要导出的错题（课程/题型空选不限） */
export function filterWrongBookForExport(
  items: WrongBookItem[],
  options: Pick<
    WrongBookExportOptions,
    'courses' | 'types' | 'minWrongCount'
  >,
) {
  const minWrongCount = options.minWrongCount ?? 1;
  return items.filter((item) => {
    if (item.wrongCount < minWrongCount) return false;
    if (
      options.courses.length > 0 &&
      !options.courses.includes(item.source.course)
    ) {
      return false;
    }
    if (
      options.types.length > 0 &&
      !options.types.includes(item.question.type)
    ) {
      return false;
    }
    return true;
  });
}

const toQuestions = (items: WrongBookItem[]) =>
  items.map((item, index) => ({
    ...item.question,
    // 错题来自不同题库时题目 id 会撞车，转换为新题库后统一重新编号
    id: `q-${index + 1}`,
  }));

/**
 * 将筛选后的错题转换为内部题库结构。
 * metadata：名称取导出名称，课程取所选错题涉及的课程；题目重新编号保证唯一。
 */
export function buildWrongBookBank(
  items: WrongBookItem[],
  options: WrongBookExportOptions,
): Bank {
  const selected = filterWrongBookForExport(items, options);
  const courses = Array.from(
    new Set(selected.map((item) => item.source.course)),
  );
  const questions = toQuestions(selected);

  return {
    meta: {
      name: options.name.trim() || '错题本',
      course: courses.join('、') || '错题本导入',
      author: '刷题小站',
      source: '错题本导出',
      total: questions.length,
    },
    questions,
  };
}

/** 默认导出名称：错题本 - YYYY-MM-DD */
export function defaultWrongBookExportName() {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, '0');
  return `错题本 - ${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}
