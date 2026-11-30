import type {
  BackupImportMode,
  BackupSummary,
  UserDataBackup,
} from '../types/settings';
import type { PaperAttempt } from '../types/quiz';
import { useTheme } from '../composables/useTheme';
import { loadAiSettings, saveAiSettings } from './aiSettings';
import { exportDatabaseRecords, importDatabaseRecords } from './idb';

const BACKUP_APP = 'quiz-lab';
const BACKUP_VERSION = 1;
const MAX_BACKUP_SIZE = 50 * 1024 * 1024;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

/** 汇总备份内容，供导出与导入前展示 */
export function buildBackupSummary(
  backup: UserDataBackup,
  fileName = '',
): BackupSummary {
  return {
    fileName,
    exportedAt: backup.exportedAt,
    bankCount: backup.banks.length,
    questionCount: backup.banks.reduce(
      (sum, item) => sum + (item.bank.questions?.length ?? 0),
      0,
    ),
    paperCount: backup.papers.length,
    attemptCount: backup.paperAttempts.length,
  };
}

/** 未作答（未选任何选项）的题目不写入备份，减少无效记录 */
function stripUnansweredAnswers(attempt: PaperAttempt): PaperAttempt {
  const answers = Object.fromEntries(
    Object.entries(attempt.answers).filter(
      ([, entry]) => (entry?.selected.length ?? 0) > 0,
    ),
  );
  return { ...attempt, answers };
}

/** 生成备份对象：不含 API Key，避免导出文件泄露凭据 */
export async function createUserDataBackup(): Promise<UserDataBackup> {
  const records = await exportDatabaseRecords();
  const { primary, colorMode } = useTheme();
  const { apiKey: _apiKey, ...aiWithoutKey } = loadAiSettings();

  return {
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    banks: records.banks,
    bankMetas: records.bankMetas,
    papers: records.papers,
    paperAttempts: records.paperAttempts.map(stripUnansweredAnswers),
    settings: {
      ai: aiWithoutKey,
      theme: {
        primary: primary.value,
        colorMode: colorMode.value === 'system' ? 'auto' : colorMode.value,
      },
    },
  };
}

function validateBackupEntries(data: Record<string, unknown>, errors: string[]) {
  const banks = data.banks as unknown[];
  banks.forEach((item, index) => {
    if (
      !isRecord(item) ||
      typeof item.bankId !== 'string' ||
      !isRecord(item.bank) ||
      !Array.isArray((item.bank as Record<string, unknown>).questions)
    ) {
      errors.push(`第 ${index + 1} 个题库记录结构不完整。`);
    }
  });

  (data.bankMetas as unknown[]).forEach((item, index) => {
    if (!isRecord(item) || typeof item.bankId !== 'string') {
      errors.push(`第 ${index + 1} 个题库元信息结构不完整。`);
    }
  });

  (data.papers as unknown[]).forEach((item, index) => {
    if (
      !isRecord(item) ||
      typeof item.id !== 'string' ||
      !Array.isArray(item.questions)
    ) {
      errors.push(`第 ${index + 1} 份试卷结构不完整。`);
    }
  });

  (data.paperAttempts as unknown[]).forEach((item, index) => {
    if (
      !isRecord(item) ||
      typeof item.id !== 'string' ||
      typeof item.paperId !== 'string' ||
      !isRecord(item.answers)
    ) {
      errors.push(`第 ${index + 1} 条作答记录结构不完整。`);
    }
  });
}

/** 校验备份结构，返回可直接使用的备份对象或具体错误 */
export function parseUserDataBackup(raw: unknown): {
  backup?: UserDataBackup;
  errors: string[];
} {
  if (!isRecord(raw)) {
    return { errors: ['文件内容不是有效的 JSON 对象。'] };
  }

  const errors: string[] = [];
  if (raw.app !== BACKUP_APP) {
    errors.push('这不是刷题小站的备份文件，缺少应用标识。');
  }
  if (raw.version !== BACKUP_VERSION) {
    errors.push(
      `备份版本不受支持（${String(raw.version)}），当前仅支持版本 ${BACKUP_VERSION}。`,
    );
  }
  for (const field of ['banks', 'bankMetas', 'papers', 'paperAttempts']) {
    if (!Array.isArray(raw[field])) {
      errors.push(`备份缺少「${field}」列表。`);
    }
  }
  if (errors.length > 0) return { errors };

  validateBackupEntries(raw, errors);
  if (errors.length > 0) return { errors };

  return { backup: raw as unknown as UserDataBackup, errors: [] };
}

/** 读取并校验备份文件，限制过大的文件避免占用内存 */
export async function readBackupFile(file: File): Promise<{
  backup?: UserDataBackup;
  errors: string[];
}> {
  if (file.size > MAX_BACKUP_SIZE) {
    return { errors: ['备份文件超过 50MB，无法导入。'] };
  }

  let raw: unknown;
  try {
    raw = JSON.parse(await file.text());
  } catch {
    return { errors: ['文件不是合法的 JSON，请确认选择的是备份文件。'] };
  }
  return parseUserDataBackup(raw);
}

/** 应用备份：写入数据，并恢复主题与 AI 配置（保留本地 API Key） */
export async function applyUserDataBackup(
  backup: UserDataBackup,
  mode: BackupImportMode,
) {
  await importDatabaseRecords(
    {
      banks: backup.banks,
      bankMetas: backup.bankMetas,
      papers: backup.papers,
      paperAttempts: backup.paperAttempts,
    },
    mode,
  );

  const { setPrimary, setColorMode } = useTheme();
  const theme = backup.settings?.theme;
  if (theme?.primary) setPrimary(theme.primary);
  if (theme?.colorMode) {
    setColorMode(theme.colorMode === 'auto' ? 'system' : theme.colorMode);
  }

  if (backup.settings?.ai) {
    const current = loadAiSettings();
    saveAiSettings({ ...current, ...backup.settings.ai });
  }
}

/** 触发浏览器下载 */
export function downloadUserDataBackup(backup: UserDataBackup) {
  // 紧凑输出：备份文件不追求可读性，去掉缩进与空格以减小体积
  const json = JSON.stringify(backup);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, '0');
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;

  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `quiz-lab-backup-${stamp}.json`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
