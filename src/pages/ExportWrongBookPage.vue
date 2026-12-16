<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import PageLayout from '../components/ui/PageLayout.vue';
import type { QuestionType } from '../types/core';
import type { PaperAttempt } from '../types/quiz';
import { listBankMetas, listPaperAttempts, listPapers, saveBank } from '../utils/idb';
import {
  buildWrongBookBank,
  defaultWrongBookExportName,
  filterWrongBookForExport,
} from '../utils/wrongbookExport';
import {
  buildWrongBookFilterOptions,
  buildWrongBookItems,
  type WrongBookItem,
} from '../utils/wrongbook';

const router = useRouter();
const toast = useToast();

const wrongItems = ref<WrongBookItem[]>([]);
const isLoading = ref(true);
const isSubmitting = ref(false);

const exportName = ref(defaultWrongBookExportName());
const selectedCourses = ref<string[]>([]);
const selectedTypes = ref<string[]>([]);
const minWrongCount = ref(1);

const options = computed(() => buildWrongBookFilterOptions(wrongItems.value));

/** 课程/题型筛选后的候选题目（尚未按错误次数过滤），用于确定次数滑块范围 */
const poolItems = computed(() =>
  filterWrongBookForExport(wrongItems.value, {
    courses: selectedCourses.value,
    types: selectedTypes.value as QuestionType[],
    minWrongCount: 1,
  }),
);

const maxWrongCount = computed(() =>
  poolItems.value.reduce((max, item) => Math.max(max, item.wrongCount), 1),
);

/** 候选题目最高也只错过 1 次时，按次数筛选没有意义，禁用滑块 */
const isWrongCountFilterDisabled = computed(() => maxWrongCount.value <= 1);

// 切换课程/题型后候选范围收窄时，把下限拉回合法范围，避免误导出 0 题
watch(maxWrongCount, (max) => {
  if (minWrongCount.value > max) minWrongCount.value = max;
});

const courseItems = computed(() =>
  options.value.courses.map((option) => ({
    value: option.value,
    label: `${option.label}（${option.count}）`,
  })),
);

const typeItems = computed(() =>
  options.value.types.map((option) => ({
    value: option.value,
    label: `${option.label}（${option.count}）`,
  })),
);

const exportItems = computed(() =>
  filterWrongBookForExport(wrongItems.value, {
    courses: selectedCourses.value,
    types: selectedTypes.value as QuestionType[],
    minWrongCount: minWrongCount.value,
  }),
);

const canExport = computed(
  () => exportItems.value.length > 0 && exportName.value.trim().length > 0,
);

onMounted(async () => {
  const [papers, attempts, metas] = await Promise.all([
    listPapers(),
    listPaperAttempts(),
    listBankMetas(),
  ]);

  const attemptsByPaper = new Map<string, PaperAttempt[]>();
  for (const attempt of attempts) {
    const list = attemptsByPaper.get(attempt.paperId) ?? [];
    list.push(attempt);
    attemptsByPaper.set(attempt.paperId, list);
  }

  wrongItems.value = buildWrongBookItems(
    papers,
    attemptsByPaper,
    new Map(metas.map((entry) => [entry.bankId, entry])),
  );
  isLoading.value = false;
});

async function handleExport() {
  if (!canExport.value || isSubmitting.value) return;
  isSubmitting.value = true;

  try {
    const bank = buildWrongBookBank(wrongItems.value, {
      name: exportName.value,
      courses: selectedCourses.value,
      types: selectedTypes.value as QuestionType[],
      minWrongCount: minWrongCount.value,
    });
    await saveBank(`wrongbook-${Date.now()}`, bank);

    toast.add({
      title: '已导出为题库',
      description: `「${bank.meta.name}」共 ${bank.questions.length} 道题目`,
      icon: 'i-lucide-check',
      color: 'success',
      duration: 3000,
    });
    await router.push('/banks/manage');
  } catch (error) {
    console.error('[错题导出] 生成题库失败', error);
    toast.add({
      title: '导出失败',
      description: '保存题库时出错，请稍后重试。',
      icon: 'i-lucide-circle-alert',
      color: 'error',
      duration: 3000,
    });
  } finally {
    isSubmitting.value = false;
  }
}
</script>

<template>
  <PageLayout
    title="导出错题本"
    description="自定义名称与范围，把错题生成一个新的题库，可在题库管理与组卷中使用。"
    max-width="820px"
    show-back
  >
    <div v-if="isLoading" class="space-y-3">
      <USkeleton class="h-16 w-full rounded-xl" />
      <USkeleton class="h-64 w-full rounded-xl" />
    </div>

    <UEmpty
      v-else-if="wrongItems.length === 0"
      icon="i-lucide-party-popper"
      title="错题本为空"
      description="没有可导出的错题，先去做几套题吧。"
      variant="naked"
      class="rounded-xl border border-dashed border-default py-16"
    >
      <template #actions>
        <UButton
          icon="i-lucide-play"
          label="去做题"
          @click="router.push('/papers')"
        />
      </template>
    </UEmpty>

    <div v-else class="space-y-6">
      <UCard :ui="{ body: 'p-5 sm:p-6' }">
        <template #header>
          <div>
            <h2 class="text-sm font-semibold text-highlighted">导出设置</h2>
            <p class="mt-0.5 text-xs text-muted">
              当前错题本共 {{ wrongItems.length }} 道错题，按以下条件生成新题库。
            </p>
          </div>
        </template>

        <div class="space-y-5">
          <UFormField label="导出名称" required>
            <UInput
              v-model="exportName"
              size="lg"
              icon="i-lucide-file-text"
              placeholder="如：高数错题精选"
              class="w-full"
            />
            <p class="mt-1 text-xs text-muted">将作为新题库的名称。</p>
          </UFormField>

          <UFormField label="课程范围">
            <USelectMenu
              v-model="selectedCourses"
              :items="courseItems"
              multiple
              value-key="value"
              placeholder="全部课程"
              icon="i-lucide-book-open"
              size="md"
              :search-input="false"
              class="w-full"
            />
            <p class="mt-1 text-xs text-muted">不选表示导出全部课程。</p>
          </UFormField>

          <UFormField label="题型范围">
            <USelectMenu
              v-model="selectedTypes"
              :items="typeItems"
              multiple
              value-key="value"
              placeholder="全部题型"
              icon="i-lucide-list-checks"
              size="md"
              :search-input="false"
              class="w-full"
            />
            <p class="mt-1 text-xs text-muted">不选表示导出全部题型。</p>
          </UFormField>

          <UFormField label="错误次数">
            <div
              class="space-y-2"
              :class="isWrongCountFilterDisabled ? 'opacity-50' : ''"
            >
              <div class="flex items-center justify-between text-sm">
                <span class="text-muted">至少累计答错</span>
                <span class="font-medium text-highlighted">
                  {{ minWrongCount }} 次
                </span>
              </div>
              <USlider
                v-model="minWrongCount"
                :min="1"
                :max="maxWrongCount"
                :step="1"
                :disabled="isWrongCountFilterDisabled"
                aria-label="按累计答错次数筛选"
              />
              <div class="flex items-center justify-between text-xs text-dimmed">
                <span>1 次</span>
                <span>最高 {{ maxWrongCount }} 次</span>
              </div>
            </div>
            <p class="mt-1 text-xs text-muted">
              <template v-if="poolItems.length === 0">
                当前范围内没有符合条件的错题。
              </template>
              <template v-else-if="isWrongCountFilterDisabled">
                当前范围内的错题都只答错过 1 次，无需按次数筛选。
              </template>
              <template v-else>
                只导出累计答错次数不少于 {{ minWrongCount }} 次的错题。
              </template>
            </p>
          </UFormField>

          <div
            class="flex items-center justify-between rounded-lg bg-elevated px-4 py-3 text-sm"
          >
            <span class="text-muted">将生成的新题库</span>
            <span>
              <span class="font-semibold text-primary">
                {{ exportItems.length }}
              </span>
              <span class="text-muted"> / {{ wrongItems.length }} 道题目</span>
            </span>
          </div>
        </div>
      </UCard>

      <div class="flex flex-wrap items-center justify-end gap-2">
        <UButton
          icon="i-lucide-library"
          label="导出为题库"
          :loading="isSubmitting"
          :disabled="!canExport"
          @click="handleExport"
        />
      </div>
    </div>
  </PageLayout>
</template>
