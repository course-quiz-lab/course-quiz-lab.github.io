import { openDB, type DBSchema } from 'idb';
import { toRaw } from 'vue';
import { ensureUniqueQuestionIds } from './questionIds';
import type { AttemptState } from '../types/quiz';
import type { Bank, BankMeta, BankMetaEntry } from '../types/bank';
import type { Paper, PaperAttempt } from '../types/quiz';
import type { AiAnalysisCacheEntry } from '../types/settings';

interface QuizDb extends DBSchema {
  banks: {
    key: string;
    value: Bank;
  };
  'bank-metas': {
    key: string;
    value: BankMetaEntry;
  };
  attempts: {
    key: string;
    value: AttemptState;
  };
  papers: {
    key: string;
    value: Paper;
  };
  'paper-attempts': {
    key: string;
    value: PaperAttempt;
    indexes: { 'by-paper': string };
  };
  'ai-analyses': {
    key: string;
    value: AiAnalysisCacheEntry;
  };
  meta: {
    key: string;
    value: string;
  };
}

const DB_NAME = 'quiz-lab';
const DB_VERSION = 5;
const LAST_BANK_KEY = 'last-bank-id';

let dbPromise: ReturnType<typeof openDB<QuizDb>> | null = null;

function getDb() {
  if (!dbPromise) {
    dbPromise = openDB<QuizDb>(DB_NAME, DB_VERSION, {
      upgrade(db, _oldVersion, _newVersion, _transaction) {
        // Use contains() checks to safely create missing stores regardless of version history
        if (!db.objectStoreNames.contains('banks')) {
          db.createObjectStore('banks');
        }
        if (!db.objectStoreNames.contains('attempts')) {
          db.createObjectStore('attempts');
        }
        if (!db.objectStoreNames.contains('meta')) {
          db.createObjectStore('meta');
        }
        if (!db.objectStoreNames.contains('bank-metas')) {
          db.createObjectStore('bank-metas');
        }
        if (!db.objectStoreNames.contains('papers')) {
          db.createObjectStore('papers');
        }
        if (!db.objectStoreNames.contains('paper-attempts')) {
          const paperAttemptsStore = db.createObjectStore('paper-attempts');
          paperAttemptsStore.createIndex('by-paper', 'paperId');
        }
        if (!db.objectStoreNames.contains('ai-analyses')) {
          db.createObjectStore('ai-analyses');
        }
      },
    });
  }
  return dbPromise;
}

// ── Banks ────────────────────────────────────────────────

export async function saveBank(bankId: string, bank: Bank) {
  const db = await getDb();
  const raw = JSON.parse(JSON.stringify(toRaw(bank)));
  await db.put('banks', raw, bankId);
  await db.put('meta', bankId, LAST_BANK_KEY);
  await saveBankMeta(bankId, bank.meta);
}

export async function loadBank(bankId: string) {
  const db = await getDb();
  return db.get('banks', bankId);
}

export async function clearBank(bankId: string) {
  const db = await getDb();
  await db.delete('banks', bankId);
  await db.delete('bank-metas', bankId);
  await clearAttempt(bankId);
}

export async function getLastBankId() {
  const db = await getDb();
  return db.get('meta', LAST_BANK_KEY);
}

// ── Bank Metas (lightweight listing) ─────────────────────

export async function saveBankMeta(bankId: string, meta: BankMeta) {
  const db = await getDb();
  const entry: BankMetaEntry = {
    bankId,
    meta: JSON.parse(JSON.stringify(toRaw(meta))),
    importedAt: Date.now(),
  };
  await db.put('bank-metas', entry, bankId);
}

export async function listBankMetas(): Promise<BankMetaEntry[]> {
  const db = await getDb();
  const entries = await db.getAll('bank-metas');
  entries.sort((a, b) => b.importedAt - a.importedAt);
  return entries;
}

export async function deleteBankMeta(bankId: string) {
  const db = await getDb();
  await db.delete('bank-metas', bankId);
}

export async function bankMetaExists(bankId: string): Promise<boolean> {
  const db = await getDb();
  const entry = await db.get('bank-metas', bankId);
  return !!entry;
}

// ── Attempts (one per bank) ────────────────────────────

export async function saveAttempt(attempt: AttemptState) {
  const db = await getDb();
  await db.put(
    'attempts',
    JSON.parse(JSON.stringify(toRaw(attempt))),
    attempt.bankId,
  );
}

export async function loadAttempt(
  bankId: string,
): Promise<AttemptState | undefined> {
  const db = await getDb();
  return db.get('attempts', bankId);
}

export async function clearAttempt(bankId: string) {
  const db = await getDb();
  await db.delete('attempts', bankId);
}

/** 列出所有有作答记录的题库 ID */
export async function listAttemptBankIds(): Promise<string[]> {
  const db = await getDb();
  const keys = await db.getAllKeys('attempts');
  return keys.filter((k): k is string => typeof k === 'string');
}

// ── Papers ────────────────────────────────────────────────

export async function savePaper(paper: Paper) {
  const db = await getDb();
  await db.put('papers', JSON.parse(JSON.stringify(toRaw(paper))), paper.id);
}

export async function loadPaper(paperId: string): Promise<Paper | undefined> {
  const db = await getDb();
  const stored = await db.get('papers', paperId);
  if (!stored) return undefined;
  return await migratePaperQuestionIds(stored);
}

export async function listPapers(): Promise<Paper[]> {
  const db = await getDb();
  const stored = await db.getAll('papers');
  const papers: Paper[] = [];
  for (const item of stored) {
    papers.push(await migratePaperQuestionIds(item));
  }
  papers.sort((a, b) => b.createdAt - a.createdAt);
  return papers;
}

/**
 * 惰性修复旧试卷：早期组卷未给题目 id 加题库前缀，同一试卷里可能有重复 id，
 * 导致按 id 记录的作答串题。读到就修正并写回。
 */
async function migratePaperQuestionIds(paper: Paper): Promise<Paper> {
  const { paper: normalized, changed } = ensureUniqueQuestionIds(paper);
  if (!changed) return paper;
  await savePaper(normalized);
  return normalized;
}

/** 试卷数量（不触发旧试卷 id 迁移） */
export async function countPapers(): Promise<number> {
  const db = await getDb();
  return db.count('papers');
}

export async function deletePaper(paperId: string) {
  const db = await getDb();
  await db.delete('papers', paperId);
  // Delete associated attempts
  const attempts = await listPaperAttempts(paperId);
  for (const attempt of attempts) {
    await db.delete('paper-attempts', attempt.id);
  }
}

// ── Paper Attempts ────────────────────────────────────────

export async function savePaperAttempt(attempt: PaperAttempt) {
  const db = await getDb();
  await db.put(
    'paper-attempts',
    JSON.parse(JSON.stringify(toRaw(attempt))),
    attempt.id,
  );
}

export async function loadPaperAttempt(
  attemptId: string,
): Promise<PaperAttempt | undefined> {
  const db = await getDb();
  return db.get('paper-attempts', attemptId);
}

export async function listPaperAttempts(
  paperId?: string,
): Promise<PaperAttempt[]> {
  const db = await getDb();
  let attempts: PaperAttempt[] = [];
  if (paperId) {
    attempts = await db.getAllFromIndex('paper-attempts', 'by-paper', paperId);
  } else {
    attempts = await db.getAll('paper-attempts');
  }
  attempts.sort((a, b) => b.startedAt - a.startedAt);
  return attempts;
}

export async function deletePaperAttempt(attemptId: string) {
  const db = await getDb();
  await db.delete('paper-attempts', attemptId);
}

// ── AI 解析缓存 ──────────────────────────────────────────

export async function getAiAnalysisCache(
  key: string,
): Promise<AiAnalysisCacheEntry | undefined> {
  const db = await getDb();
  return db.get('ai-analyses', key);
}

export async function putAiAnalysisCache(entry: AiAnalysisCacheEntry) {
  const db = await getDb();
  await db.put(
    'ai-analyses',
    JSON.parse(JSON.stringify(toRaw(entry))),
    entry.key,
  );
}

export async function countAiAnalysisCache(): Promise<number> {
  const db = await getDb();
  return db.count('ai-analyses');
}

export async function clearAiAnalysisCacheStore() {
  const db = await getDb();
  await db.clear('ai-analyses');
}

// ── 用户数据备份 ────────────────────────────────────────

export interface DatabaseRecords {
  banks: { bankId: string; bank: Bank }[];
  bankMetas: BankMetaEntry[];
  papers: Paper[];
  paperAttempts: PaperAttempt[];
}

/** 读取原始记录（不触发试卷 id 迁移，保证备份与库内数据一致） */
export async function exportDatabaseRecords(): Promise<DatabaseRecords> {
  const db = await getDb();

  const bankKeys = await db.getAllKeys('banks');
  const banks: DatabaseRecords['banks'] = [];
  for (const key of bankKeys) {
    const bank = await db.get('banks', key);
    if (bank) banks.push({ bankId: String(key), bank });
  }

  return {
    banks,
    bankMetas: await db.getAll('bank-metas'),
    papers: await db.getAll('papers'),
    paperAttempts: await db.getAll('paper-attempts'),
  };
}

const clonePlain = <T>(value: T): T =>
  JSON.parse(JSON.stringify(toRaw(value))) as T;

/**
 * 在单个事务中写入备份数据。
 * merge：同 id 覆盖，保留其余记录；replace：先清空四个 store 再写入。
 */
export async function importDatabaseRecords(
  records: DatabaseRecords,
  mode: 'merge' | 'replace',
) {
  const db = await getDb();
  const tx = db.transaction(
    ['banks', 'bank-metas', 'papers', 'paper-attempts'],
    'readwrite',
  );

  if (mode === 'replace') {
    await tx.objectStore('banks').clear();
    await tx.objectStore('bank-metas').clear();
    await tx.objectStore('papers').clear();
    await tx.objectStore('paper-attempts').clear();
  }

  for (const { bankId, bank } of records.banks) {
    await tx.objectStore('banks').put(clonePlain(bank), bankId);
  }
  for (const meta of records.bankMetas) {
    await tx.objectStore('bank-metas').put(clonePlain(meta), meta.bankId);
  }
  for (const paper of records.papers) {
    await tx.objectStore('papers').put(clonePlain(paper), paper.id);
  }
  for (const attempt of records.paperAttempts) {
    await tx.objectStore('paper-attempts').put(clonePlain(attempt), attempt.id);
  }

  await tx.done;
}
