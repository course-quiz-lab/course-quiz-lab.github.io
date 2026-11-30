<script setup lang="ts">
import { onMounted, ref } from 'vue';
import {
  buildBackupSummary,
  createUserDataBackup,
  downloadUserDataBackup,
} from '../../utils/dataBackup';
import {
  countPapers,
  listBankMetas,
  listPaperAttempts,
} from '../../utils/idb';

const toast = useToast();

const stats = ref({ banks: 0, papers: 0, attempts: 0 });
const isExporting = ref(false);

async function refreshStats() {
  const [metas, papers, attempts] = await Promise.all([
    listBankMetas(),
    countPapers(),
    listPaperAttempts(),
  ]);
  stats.value = {
    banks: metas.length,
    papers,
    attempts: attempts.length,
  };
}

onMounted(refreshStats);

async function handleExport() {
  if (isExporting.value) return;
  isExporting.value = true;
  try {
    const backup = await createUserDataBackup();
    downloadUserDataBackup(backup);
    const summary = buildBackupSummary(backup);
    toast.add({
      title: '备份已导出',
      description: `${summary.bankCount} 个题库 · ${summary.paperCount} 份试卷 · ${summary.attemptCount} 条作答`,
      icon: 'i-lucide-download',
      color: 'success',
      duration: 3000,
    });
  } catch (error) {
    console.error('[数据备份] 导出失败', error);
    toast.add({
      title: '导出失败',
      description: '读取本地数据时出错，请稍后重试。',
      icon: 'i-lucide-circle-alert',
      color: 'error',
      duration: 3000,
    });
  } finally {
    isExporting.value = false;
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
          <UIcon name="i-lucide-upload" class="size-4 text-primary" />
          导出数据
        </h2>
        <p class="mt-1 text-xs text-muted">
          把题库、题库元信息、试卷与作答记录打包成一个 JSON 备份文件，便于迁移或恢复。
        </p>
      </div>
    </template>

    <div class="grid grid-cols-3 gap-3 text-center">
      <div class="rounded-lg border border-default bg-elevated px-3 py-4">
        <p class="text-2xl font-semibold leading-none text-highlighted">
          {{ stats.banks }}
        </p>
        <p class="mt-1 text-xs text-muted">题库</p>
      </div>
      <div class="rounded-lg border border-default bg-elevated px-3 py-4">
        <p class="text-2xl font-semibold leading-none text-highlighted">
          {{ stats.papers }}
        </p>
        <p class="mt-1 text-xs text-muted">试卷</p>
      </div>
      <div class="rounded-lg border border-default bg-elevated px-3 py-4">
        <p class="text-2xl font-semibold leading-none text-highlighted">
          {{ stats.attempts }}
        </p>
        <p class="mt-1 text-xs text-muted">作答记录</p>
      </div>
    </div>

    <div class="mt-4 flex flex-wrap items-center justify-between gap-3">
      <p class="text-xs text-muted">
        导出文件包含主题与 AI 配置，但不含 API Key；需要恢复时到左侧「数据导入」。
      </p>
      <UButton
        icon="i-lucide-download"
        label="导出数据"
        :loading="isExporting"
        @click="handleExport"
      />
    </div>
  </UCard>
</template>
