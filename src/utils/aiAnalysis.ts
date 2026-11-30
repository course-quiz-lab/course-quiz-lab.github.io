import type { QuestionItem } from '../types/bank';
import type { AiSettings } from '../types/settings';
import { formatAnswerText } from './answer';
import {
  getAiConfigStatus,
  getEffectivePromptTemplate,
  loadAiSettings,
} from './aiSettings';
import { QUESTION_TYPE_LABELS } from './questionType';

export type AiErrorCode =
  | 'not-configured'
  | 'unauthorized'
  | 'not-found'
  | 'rate-limit'
  | 'bad-request'
  | 'server-error'
  | 'request-failed'
  | 'network'
  | 'timeout'
  | 'aborted'
  | 'empty-response'
  | 'invalid-response';

/** 携带可读原因与状态码的错误，供 UI 直接展示与分支处理 */
export class AiAnalysisError extends Error {
  readonly code: AiErrorCode;
  readonly status?: number;
  readonly missingFields?: string[];
  readonly detail?: string;

  constructor(
    code: AiErrorCode,
    message: string,
    options: { status?: number; missingFields?: string[]; detail?: string } = {},
  ) {
    super(message);
    this.name = 'AiAnalysisError';
    this.code = code;
    this.status = options.status;
    this.missingFields = options.missingFields;
    this.detail = options.detail;
  }
}

export interface AiChatMessage {
  role: 'system' | 'user';
  content: string;
}

export interface RequestAiAnalysisOptions {
  question: QuestionItem;
  selected: string[];
  settings?: AiSettings;
  /** 组件卸载时中断请求 */
  signal?: AbortSignal;
  timeoutMs?: number;
  /** 连接测试等场景可关闭 reasoning_effort */
  includeReasoningEffort?: boolean;
}

const DEFAULT_TIMEOUT_MS = 90_000;
const MAX_DETAIL_LENGTH = 240;

/** 允许用户填写 .../v1 或完整 .../chat/completions */
export function resolveChatCompletionsUrl(baseUrl: string) {
  const trimmed = baseUrl.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  return /\/chat\/completions$/i.test(trimmed)
    ? trimmed
    : `${trimmed}/chat/completions`;
}

/** 组装固定结构的题目上下文：题型、题干、全部选项、用户所选、正确答案 */
export function buildQuestionContext(
  question: QuestionItem,
  selected: string[],
) {
  const lines: string[] = [
    `【题型】${QUESTION_TYPE_LABELS[question.type] ?? '未知题型'}`,
    `【题干】${question.stem}`,
  ];

  if (question.options.length > 0) {
    lines.push('【全部选项】');
    for (const option of question.options) {
      const marks: string[] = [];
      if (question.answer.includes(option.id)) marks.push('正确答案');
      if (selected.includes(option.id)) marks.push('用户所选');
      lines.push(
        `${option.id}. ${option.text}${marks.length ? `（${marks.join('，')}）` : ''}`,
      );
    }
  }

  lines.push(
    `【用户所选】${selected.length ? formatAnswerText(question, selected) : '未作答'}`,
    `【正确答案】${formatAnswerText(question)}`,
    '请按要求输出这道题的解析。',
  );

  return lines.join('\n');
}

export function buildMessages(
  question: QuestionItem,
  selected: string[],
  settings: AiSettings,
): AiChatMessage[] {
  return [
    { role: 'system', content: getEffectivePromptTemplate(settings) },
    { role: 'user', content: buildQuestionContext(question, selected) },
  ];
}

function truncateDetail(text: string) {
  const normalized = text.replace(/\s+/g, ' ').trim();
  return normalized.length > MAX_DETAIL_LENGTH
    ? `${normalized.slice(0, MAX_DETAIL_LENGTH)}…`
    : normalized;
}

async function readErrorDetail(response: Response) {
  try {
    const text = await response.text();
    try {
      const parsed = JSON.parse(text) as {
        error?: { message?: string };
        message?: string;
      };
      const message = parsed.error?.message || parsed.message;
      if (message) return truncateDetail(message);
    } catch {
      return truncateDetail(text);
    }
    return truncateDetail(text);
  } catch {
    return '';
  }
}

function mapHttpError(status: number, detail: string) {
  const suffix = detail ? `（服务端说明：${detail}）` : '';
  if (status === 401 || status === 403) {
    return new AiAnalysisError(
      'unauthorized',
      `API Key 无效或没有访问权限（HTTP ${status}）。请检查 Key 是否正确、是否已过期。${suffix}`,
      { status, detail },
    );
  }
  if (status === 404) {
    return new AiAnalysisError(
      'not-found',
      '接口地址不存在（HTTP 404）。请检查 API 地址是否包含版本路径，例如 https://api.openai.com/v1。',
      { status, detail },
    );
  }
  if (status === 429) {
    return new AiAnalysisError(
      'rate-limit',
      '请求过于频繁或额度已用尽（HTTP 429）。请稍后重试，或检查账户余额。',
      { status, detail },
    );
  }
  if (status >= 500) {
    return new AiAnalysisError(
      'server-error',
      `AI 服务暂时不可用（HTTP ${status}），请稍后重试。`,
      { status, detail },
    );
  }
  if (status === 400) {
    return new AiAnalysisError(
      'bad-request',
      `请求被拒绝（HTTP 400）：${detail || '请检查模型名称与接口地址是否正确。'}`,
      { status, detail },
    );
  }
  return new AiAnalysisError(
    'request-failed',
    `请求失败（HTTP ${status}）${detail ? `：${detail}` : ''}`,
    { status, detail },
  );
}

interface ChatCompletionPayload {
  choices?: {
    message?: { content?: unknown; reasoning_content?: unknown };
  }[];
}

function normalizeContent(value: unknown): string {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) {
    return value
      .map((part) => {
        if (typeof part === 'string') return part;
        if (part && typeof part === 'object' && 'text' in part) {
          const text = (part as { text?: unknown }).text;
          return typeof text === 'string' ? text : '';
        }
        return '';
      })
      .join('');
  }
  return '';
}

function extractContent(raw: string) {
  let payload: ChatCompletionPayload;
  try {
    payload = JSON.parse(raw) as ChatCompletionPayload;
  } catch {
    throw new AiAnalysisError(
      'invalid-response',
      'AI 接口返回的不是合法 JSON，请确认 API 地址指向 OpenAI 兼容接口。',
    );
  }

  const message = payload.choices?.[0]?.message;
  const content =
    normalizeContent(message?.content) ||
    normalizeContent(message?.reasoning_content);
  if (!content.trim()) {
    throw new AiAnalysisError(
      'empty-response',
      'AI 返回了空内容，请更换模型或稍后重试。',
    );
  }
  return content.trim();
}

interface PostChatParams {
  url: string;
  apiKey: string;
  model: string;
  messages: AiChatMessage[];
  reasoningEffort: AiSettings['reasoningEffort'];
  includeReasoningEffort: boolean;
  timeoutMs: number;
  signal?: AbortSignal;
}

async function postChatCompletion(params: PostChatParams): Promise<string> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, params.timeoutMs);

  const external = params.signal;
  const onAbort = () => controller.abort();
  if (external) {
    if (external.aborted) {
      clearTimeout(timer);
      throw new AiAnalysisError('aborted', '请求已取消。');
    }
    external.addEventListener('abort', onAbort);
  }

  const body: Record<string, unknown> = {
    model: params.model,
    messages: params.messages,
    temperature: 0.3,
    stream: false,
  };
  if (params.includeReasoningEffort) {
    body.reasoning_effort = params.reasoningEffort;
  }

  try {
    const response = await fetch(params.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${params.apiKey}`,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    if (!response.ok) {
      const detail = await readErrorDetail(response);
      throw mapHttpError(response.status, detail);
    }

    return extractContent(await response.text());
  } catch (error) {
    if (error instanceof AiAnalysisError) throw error;
    if (timedOut) {
      throw new AiAnalysisError(
        'timeout',
        '请求超时（90 秒内没有响应），请检查网络或稍后重试。',
      );
    }
    if (external?.aborted || (error as Error)?.name === 'AbortError') {
      throw new AiAnalysisError('aborted', '请求已取消。');
    }
    throw new AiAnalysisError(
      'network',
      '无法连接 AI 接口：请检查网络、API 地址是否正确，以及服务商是否允许浏览器跨域（CORS）访问。',
    );
  } finally {
    clearTimeout(timer);
    external?.removeEventListener('abort', onAbort);
  }
}

/** 发起一次解析请求，返回纯文本解析 */
export async function requestAiAnalysis(
  options: RequestAiAnalysisOptions,
): Promise<string> {
  const settings = options.settings ?? loadAiSettings();
  const status = getAiConfigStatus(settings);
  if (!status.configured) {
    throw new AiAnalysisError(
      'not-configured',
      `AI 尚未配置完成，请先在设置页补充：${status.missingFields.join('、')}。`,
      { missingFields: status.missingFields },
    );
  }

  const base = {
    url: resolveChatCompletionsUrl(settings.baseUrl),
    apiKey: settings.apiKey,
    model: settings.model,
    reasoningEffort: settings.reasoningEffort,
    timeoutMs: options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    signal: options.signal,
  };
  const messages = buildMessages(options.question, options.selected, settings);
  const includeEffort =
    options.includeReasoningEffort !== false &&
    settings.reasoningEffort !== undefined;

  try {
    return await postChatCompletion({
      ...base,
      messages,
      includeReasoningEffort: includeEffort,
    });
  } catch (error) {
    // 部分第三方接口不支持 reasoning_effort，会在 400 中明确报错；此时去掉参数重试一次
    if (
      includeEffort &&
      error instanceof AiAnalysisError &&
      error.code === 'bad-request' &&
      /reasoning/i.test(error.detail ?? '')
    ) {
      return postChatCompletion({
        ...base,
        messages,
        includeReasoningEffort: false,
      });
    }
    throw error;
  }
}

/** 设置页「测试连接」：最小请求，成功返回耗时（毫秒） */
export async function testAiConnection(
  settings: AiSettings,
  timeoutMs = 30_000,
): Promise<number> {
  const status = getAiConfigStatus(settings);
  if (!status.configured) {
    throw new AiAnalysisError(
      'not-configured',
      `配置不完整，请补充：${status.missingFields.join('、')}。`,
      { missingFields: status.missingFields },
    );
  }

  const startedAt = Date.now();
  await postChatCompletion({
    url: resolveChatCompletionsUrl(settings.baseUrl),
    apiKey: settings.apiKey,
    model: settings.model,
    messages: [{ role: 'user', content: '这是一次连接测试，请只回复 ok。' }],
    reasoningEffort: settings.reasoningEffort,
    includeReasoningEffort: false,
    timeoutMs,
  });
  return Date.now() - startedAt;
}
