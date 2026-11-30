import type {
  AiConfigStatus,
  AiReasoningEffort,
  AiSettings,
} from '../types/settings';

/** AI 配置在 localStorage 中的唯一存储键 */
export const AI_SETTINGS_STORAGE_KEY = 'quiz-ai-settings';

/** 内置解析提示词：设置页可覆盖，留空即回到这里 */
export const DEFAULT_AI_PROMPT = `你是一位耐心的课程辅导老师。请结合题目给出的知识点，解释这道选择题为什么选这个答案。
要求：
1. 先用一两句话给出核心结论；
2. 再逐项说明每个选项对错的原因，结合知识点讲清楚，不要只重复题干；
3. 如果用户选错了，指出他的选项容易和正确答案混淆的地方；
4. 语言简洁准确，不要编造题目里没有的知识点，总字数控制在 250 字以内。`;

export const AI_REASONING_EFFORT_OPTIONS: {
  value: AiReasoningEffort;
  label: string;
  description: string;
}[] = [
  { value: 'low', label: '低', description: '响应更快，适合简单题目' },
  { value: 'medium', label: '中', description: '速度与深度的平衡（推荐）' },
  { value: 'high', label: '高', description: '推理更充分，耗时与消耗更高' },
];

export const DEFAULT_AI_SETTINGS: AiSettings = {
  baseUrl: '',
  apiKey: '',
  model: '',
  reasoningEffort: 'medium',
  promptTemplate: '',
};

export function normalizeAiSettings(
  input: Partial<AiSettings> | null | undefined,
): AiSettings {
  const effort = input?.reasoningEffort;
  return {
    baseUrl: typeof input?.baseUrl === 'string' ? input.baseUrl.trim() : '',
    apiKey: typeof input?.apiKey === 'string' ? input.apiKey.trim() : '',
    model: typeof input?.model === 'string' ? input.model.trim() : '',
    reasoningEffort:
      effort === 'low' || effort === 'medium' || effort === 'high'
        ? effort
        : DEFAULT_AI_SETTINGS.reasoningEffort,
    promptTemplate:
      typeof input?.promptTemplate === 'string' ? input.promptTemplate : '',
  };
}

/** 每次使用前实时读取，保证设置页保存后立即生效 */
export function loadAiSettings(): AiSettings {
  try {
    const raw = localStorage.getItem(AI_SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_AI_SETTINGS };
    return normalizeAiSettings(JSON.parse(raw) as Partial<AiSettings>);
  } catch {
    return { ...DEFAULT_AI_SETTINGS };
  }
}

export function saveAiSettings(settings: AiSettings) {
  const normalized = normalizeAiSettings(settings);
  localStorage.setItem(AI_SETTINGS_STORAGE_KEY, JSON.stringify(normalized));
  return normalized;
}

export function isHttpUrl(value: string) {
  return /^https?:\/\/\S+$/i.test(value.trim());
}

/** 缺失项检测：设置页状态与请求前校验共用，避免两处口径不一致 */
export function getAiConfigStatus(settings: AiSettings): AiConfigStatus {
  const missingFields: string[] = [];
  const baseUrl = settings.baseUrl.trim();
  if (!baseUrl) {
    missingFields.push('API 地址');
  } else if (!isHttpUrl(baseUrl)) {
    missingFields.push('API 地址（需以 http:// 或 https:// 开头）');
  }
  if (!settings.model.trim()) missingFields.push('模型名称');
  if (!settings.apiKey.trim()) missingFields.push('API Key');
  return { configured: missingFields.length === 0, missingFields };
}

/** 生效的提示词模板：空白模板回退到内置默认 */
export function getEffectivePromptTemplate(settings: AiSettings) {
  const custom = settings.promptTemplate.trim();
  return custom || DEFAULT_AI_PROMPT;
}

/** 判断当前模板是否为自定义（供设置页展示状态） */
export function hasCustomPrompt(settings: AiSettings) {
  return settings.promptTemplate.trim().length > 0;
}
