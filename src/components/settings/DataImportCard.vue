<script setup lang="ts">
import { ref } from 'vue';
import { confirmDialog } from '../../composables/useConfirm';
import { useFileDrop } from '../../composables/useFileDrop';
import type {
  BackupImportMode,
  BackupSummary,
  UserDataBackup,
} from '../../types/settings';
import {
  applyUserDataBackup,
  buildBackupSummary,
  readBackupFile,
} from '../../utils/dataBackup';

const toast = useToast();

const isImporting = ref(false);
const importErrors = ref<string[]>([]);
const pendingBackup = ref<UserDataBackup | null>(null);
const pendingSummary = ref<BackupSummary | null>(null);
const importMode = ref<BackupImportMode>('merge');

const importModeOptions = [
  {
    value: 'merge',
    label: '合并导入',
    description: '同 id 记录会被备份覆盖，其余本地数据保留',
  },
  {
    value: 'replace',
    label: '清空后恢复',
    description: '先清空本地题库、试卷与作答，再写入备份内容',
  },
];

async function handleImportFile(file: File) {
  importErrors.value = [];
  pendingBackup.value = null;
  pendingSummary.value = null;
  importMode.value = 'merge';

  const result = await readBackupFile(file);
  if (result.errors.length > 0 || !result.backup) {
    importErrors.value =
      result.errors.length > 0 ? result.errors : ['无法解析该备份文件。'];
    return;
  }
  pendingBackup.value = result.backup;
  pendingSummary.value = buildBackupSummary(result.backup, file.name);
}

const { isDragging, onDragEnter, onDragOver, onDragLeave, onDrop } =
  useFileDrop({
    accept: (file) => file.name.toLowerCase().endsWith('.json'),
    onFile: handleImportFile,
    onReject: () => {
      importErrors.value = ['仅支持 .json 备份文件。'];
    },
  });

function openFilePicker() {
  document.getElementById('backup-file-input')?.click();
}

async function handleFileInput(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  await handleImportFile(file);
}

function cancelPending() {
  pendingBackup.value = null;
  pendingSummary.value = null;
  importErrors.value = [];
}

async function confirmImport() {
  if (!pendingBackup.value || isImporting.value) return;

  const mode = importMode.value;
  const ok = await confirmDialog({
    title: mode === 'replace' ? '清空后恢复数据' : '合并导入数据',
    description:
      mode === 'replace'
        ? '本地现有的题库、试卷与作答记录都会被清空，然后写入备份内容，此操作不可撤销。'
        : '备份中同 id 的题库、试卷与作答会覆盖本地记录，其余数据保留。',
    confirmText: mode === 'replace' ? '清空并导入' : '开始导入',
    color: mode === 'replace' ? 'error' : 'primary',
  });
  if (!ok) return;

  isImporting.value = true;
  importErrors.value = [];
  try {
    await applyUserDataBackup(pendingBackup.value, mode);
    toast.add({
      title: '导入完成',
      description: '页面即将刷新以加载新的数据',
      icon: 'i-lucide-check',
      color: 'success',
      duration: 2000,
    });
    window.setTimeout(() => window.location.reload(), 800);
  } catch (error) {
    console.error('[数据备份] 导入失败', error);
    importErrors.value = [
      '导入失败：' + (error instanceof Error ? error.message : '未知错误'),
    ];
  } finally {
    isImporting.value = false;
  }
}
</script>

<template>
  <UCard :ui="{ body: 'p-5 sm:p-6' }">
    <template #header>
      <div>
        <h2
          class="flex items-center gap-2 text-sm font-semibold text-highlighted"
        >
          <UIcon name="i-lucide-download" class="size-4 text-primary" />
          导入数据
        </h2>
        <p class="mt-1 text-xs text-muted">
          选择或拖入之前导出的 .json 备份文件，先预览统计，再决定导入方式。
        </p>
      </div>
    </template>

    <div class="space-y-4">
      <input
        id="backup-file-input"
        type="file"
        accept="application/json,.json"
        class="hidden"
        @change="handleFileInput"
      />

      <button
        type="button"
        class="w-full cursor-pointer rounded-xl border border-dashed px-4 py-6 text-center transition-colors duration-150"
        :class="
          isDragging
            ? 'border-primary bg-primary/5 ring-1 ring-primary/30'
            : 'border-default bg-elevated hover:border-primary/40'
        "
        @click="openFilePicker"
        @dragenter.prevent="onDragEnter"
        @dragover.prevent="onDragOver"
        @dragleave="onDragLeave"
        @drop.prevent="onDrop"
      >
        <UIcon
          name="i-lucide-file-json"
          class="mx-auto size-7"
          :class="isDragging ? 'text-primary' : 'text-muted'"
        />
        <span class="mt-2 block text-sm font-medium text-highlighted">
          {{ isDragging ? '松开即可读取' : '点击选择或拖入备份文件' }}
        </span>
        <span class="mt-0.5 block text-xs text-muted">
          支持 .json，文件上限 50MB
        </span>
      </button>

      <div
        v-if="importErrors.length > 0"
        class="rounded-lg border border-error/30 bg-error/5 p-3 text-sm text-error"
      >
        <p class="font-medium">无法导入</p>
        <ul class="mt-1 grid gap-1 text-xs">
          <li v-for="(item, index) in importErrors" :key="index">
            {{ item }}
          </li>
        </ul>
      </div>

      <div
        v-if="pendingSummary && pendingBackup"
        class="space-y-4 rounded-lg border border-default p-4"
      >
        <div class="flex flex-wrap items-start justify-between gap-2">
          <div class="min-w-0">
            <p class="truncate text-sm font-medium text-highlighted">
              {{ pendingSummary.fileName }}
            </p>
            <p class="mt-1 text-xs text-muted">
              导出时间
              {{ new Date(pendingSummary.exportedAt).toLocaleString('zh-CN') }}
            </p>
          </div>
          <UButton
            size="xs"
            variant="ghost"
            color="neutral"
            icon="i-lucide-x"
            label="取消"
            @click="cancelPending"
          />
        </div>

        <div class="grid grid-cols-3 gap-2 text-center">
          <div class="rounded-lg bg-elevated p-2">
            <p class="text-lg font-semibold text-highlighted">
              {{ pendingSummary.bankCount }}
            </p>
            <p class="text-xs text-muted">题库</p>
          </div>
          <div class="rounded-lg bg-elevated p-2">
            <p class="text-lg font-semibold text-highlighted">
              {{ pendingSummary.paperCount }}
            </p>
            <p class="text-xs text-muted">试卷</p>
          </div>
          <div class="rounded-lg bg-elevated p-2">
            <p class="text-lg font-semibold text-highlighted">
              {{ pendingSummary.attemptCount }}
            </p>
            <p class="text-xs text-muted">作答</p>
          </div>
        </div>

        <URadioGroup
          v-model="importMode"
          :items="importModeOptions"
          variant="card"
          size="md"
          :ui="{
            fieldset: 'gap-2',
            item: 'p-3 has-data-[state=checked]:border-primary has-data-[state=checked]:bg-primary/5',
          }"
        />

        <div class="flex flex-wrap items-center gap-2">
          <UButton
            :color="importMode === 'replace' ? 'error' : 'primary'"
            icon="i-lucide-upload"
            :label="importMode === 'replace' ? '清空并导入' : '开始导入'"
            :loading="isImporting"
            @click="confirmImport"
          />
          <span class="text-xs text-muted">
            导入包含 {{ pendingSummary.questionCount }} 道题目
          </span>
        </div>
      </div>
    </div>
  </UCard>
</template>
