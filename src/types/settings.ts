import type { Bank, BankMetaEntry } from './bank';
import type { Paper, PaperAttempt } from './quiz';

// ── AI 配置 ──────────────────────────────────────────────

export type AiReasoningEffort = 'low' | 'medium' | 'high';

export interface AiSettings {
  /** OpenAI 兼容接口的基础地址，如 https://api.openai.com/v1 */
  baseUrl: string;
  apiKey: string;
  model: string;
  /** 思考深度，映射到请求体 reasoning_effort */
  reasoningEffort: AiReasoningEffort;
  /** 自定义提示词模板；空字符串表示使用内置默认 */
  promptTemplate: string;
}

export interface AiConfigStatus {
  configured: boolean;
  missingFields: string[];
}

// ── AI 解析缓存 ──────────────────────────────────────────

export interface AiAnalysisCacheEntry {
  key: string;
  questionKey: string;
  content: string;
  model: string;
  createdAt: number;
}

// ── 用户数据备份 ────────────────────────────────────────

export interface BackupThemeSettings {
  primary?: string;
  /** 与 vueuse 存储一致，auto 表示跟随系统 */
  colorMode?: 'light' | 'dark' | 'auto';
}

export interface UserDataBackup {
  app: 'quiz-lab';
  version: 1;
  exportedAt: string;
  banks: { bankId: string; bank: Bank }[];
  bankMetas: BankMetaEntry[];
  papers: Paper[];
  paperAttempts: PaperAttempt[];
  settings?: {
    ai?: Omit<AiSettings, 'apiKey'>;
    theme?: BackupThemeSettings;
  };
}

export interface BackupSummary {
  fileName: string;
  exportedAt: string;
  bankCount: number;
  questionCount: number;
  paperCount: number;
  attemptCount: number;
}

export type BackupImportMode = 'merge' | 'replace';
