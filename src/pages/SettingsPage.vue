<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';
import AiConfigCard from '../components/settings/AiConfigCard.vue';
import DataExportCard from '../components/settings/DataExportCard.vue';
import DataImportCard from '../components/settings/DataImportCard.vue';
import PageLayout from '../components/ui/PageLayout.vue';
import { confirmDialog } from '../composables/useConfirm';
import {
  clearCachedAiAnalyses,
  countCachedAiAnalyses,
} from '../utils/aiAnalysisCache';

type SectionKey = 'ai' | 'export' | 'import' | 'cache';

interface SettingsSection {
  key: SectionKey;
  label: string;
  icon: string;
  description: string;
}

const sections: SettingsSection[] = [
  {
    key: 'ai',
    label: 'AI 接口配置',
    icon: 'i-lucide-sparkles',
    description: '地址、Key、模型与提示词',
  },
  {
    key: 'cache',
    label: '缓存管理',
    icon: 'i-lucide-database',
    description: '清理 AI 解析缓存',
  },
  {
    key: 'export',
    label: '数据导出',
    icon: 'i-lucide-upload',
    description: '下载本地数据备份',
  },
  {
    key: 'import',
    label: '数据导入',
    icon: 'i-lucide-download',
    description: '从备份文件恢复',
  },
];

const toast = useToast();

const activeSection = ref<SectionKey>('ai');

const cacheCount = ref(0);
const isClearing = ref(false);

async function refreshCacheCount() {
  cacheCount.value = await countCachedAiAnalyses();
}

onMounted(refreshCacheCount);

watch(activeSection, (key) => {
  if (key === 'cache') void refreshCacheCount();
});

async function handleClearCache() {
  const ok = await confirmDialog({
    title: '清除 AI 解析缓存',
    description: `将删除 ${cacheCount.value} 条已缓存的解析结果，之后需要重新请求（会再次消耗 token）。`,
    confirmText: '清除缓存',
    color: 'error',
  });
  if (!ok) return;

  isClearing.value = true;
  try {
    await clearCachedAiAnalyses();
    cacheCount.value = 0;
    toast.add({
      title: '缓存已清除',
      description: '下次使用 AI 解析时会重新请求',
      icon: 'i-lucide-trash-2',
      color: 'success',
      duration: 2500,
    });
  } catch (error) {
    console.error('[AI 解析] 清除缓存失败', error);
    toast.add({
      title: '清除失败',
      description: '请刷新页面后重试',
      icon: 'i-lucide-circle-alert',
      color: 'error',
      duration: 3000,
    });
  } finally {
    isClearing.value = false;
  }
}
</script>

<template>
  <PageLayout
    title="设置"
    description="配置 AI 解析接口，管理本地数据与备份。"
    max-width="1080px"
    show-back
  >
    <div
      class="grid gap-4 lg:grid-cols-[248px_minmax(0,1fr)] lg:items-start lg:gap-6"
    >
      <!-- 左侧分类 -->
      <aside class="min-w-0 lg:sticky lg:top-20">
        <UCard :ui="{ body: 'p-2' }">
          <nav
            class="flex gap-1 overflow-x-auto lg:flex-col"
            aria-label="设置分类"
          >
            <button
              v-for="section in sections"
              :key="section.key"
              type="button"
              class="flex min-w-fit shrink-0 cursor-pointer items-center gap-2 rounded-lg px-3 py-2.5 text-left transition-colors duration-150 lg:w-full"
              :class="
                activeSection === section.key
                  ? 'bg-primary/10 text-primary'
                  : 'text-muted hover:bg-elevated hover:text-highlighted'
              "
              :aria-current="
                activeSection === section.key ? 'page' : undefined
              "
              @click="activeSection = section.key"
            >
              <UIcon :name="section.icon" class="size-4 shrink-0" />
              <span class="min-w-0 flex-1">
                <span class="block text-sm font-medium">
                  {{ section.label }}
                </span>
                <span class="hidden truncate text-xs text-dimmed lg:block">
                  {{ section.description }}
                </span>
              </span>
              <UBadge
                v-if="section.key === 'cache' && cacheCount > 0"
                color="neutral"
                variant="soft"
                size="md"
                class="shrink-0"
              >
                {{ cacheCount }}
              </UBadge>
            </button>
          </nav>
        </UCard>
      </aside>

      <!-- 右侧内容：用 v-show 保留未保存的表单与导入进度 -->
      <section class="min-w-0">
        <div v-show="activeSection === 'ai'">
          <AiConfigCard />
        </div>

        <div v-show="activeSection === 'export'">
          <DataExportCard />
        </div>

        <div v-show="activeSection === 'import'">
          <DataImportCard />
        </div>

        <div v-show="activeSection === 'cache'">
          <UCard :ui="{ body: 'p-5 sm:p-6' }">
            <template #header>
              <div>
                <h2
                  class="flex items-center gap-2 text-sm font-semibold text-highlighted"
                >
                  <UIcon
                    name="i-lucide-database"
                    class="size-4 text-primary"
                  />
                  AI 解析缓存
                </h2>
                <p class="mt-1 text-xs text-muted">
                  同一题目、相同作答与相同模型配置会直接复用缓存，避免重复消耗 token。
                </p>
              </div>
            </template>

            <div class="flex flex-wrap items-center justify-between gap-3">
              <div class="flex items-baseline gap-2">
                <span
                  class="text-3xl font-semibold leading-none text-highlighted"
                >
                  {{ cacheCount }}
                </span>
                <span class="text-sm text-muted">条已缓存的解析</span>
              </div>
              <UButton
                variant="ghost"
                color="error"
                icon="i-lucide-trash-2"
                label="清除缓存"
                :loading="isClearing"
                :disabled="cacheCount === 0"
                @click="handleClearCache"
              />
            </div>
          </UCard>
        </div>
      </section>
    </div>
  </PageLayout>
</template>
