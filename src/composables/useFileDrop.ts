import { ref } from 'vue';

export interface FileDropOptions {
  /** 类型校验：不通过的文件不交给 onFile，而是走 onReject */
  accept: (file: File) => boolean;
  onFile: (file: File) => void | Promise<void>;
  onReject?: (file: File) => void;
}

/**
 * 给上传区域加拖拽投放能力。
 *
 * - 只有拖动「文件」时才进入高亮态，拖动文字 / 链接不会触发；
 * - 用 dragenter / dragleave 计数抵消子元素造成的 enter/leave 抖动，
 *   否则鼠标划过图标、文字时高亮会不停闪烁；
 * - 只取第一个文件，与原生 file input 的单选行为一致。
 */
export function useFileDrop(options: FileDropOptions) {
  const isDragging = ref(false);
  let dragDepth = 0;

  function hasFiles(event: DragEvent) {
    return Array.from(event.dataTransfer?.types ?? []).includes('Files');
  }

  function reset() {
    dragDepth = 0;
    isDragging.value = false;
  }

  function onDragEnter(event: DragEvent) {
    if (!hasFiles(event)) return;
    event.preventDefault();
    dragDepth += 1;
    isDragging.value = true;
  }

  function onDragOver(event: DragEvent) {
    if (!hasFiles(event)) return;
    // 不 preventDefault 的话浏览器会拒绝 drop 事件
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
  }

  function onDragLeave(event: DragEvent) {
    if (!hasFiles(event)) return;
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) isDragging.value = false;
  }

  async function onDrop(event: DragEvent) {
    if (!hasFiles(event)) return;
    event.preventDefault();
    reset();

    const file = event.dataTransfer?.files?.[0];
    if (!file) return;

    if (!options.accept(file)) {
      options.onReject?.(file);
      return;
    }
    await options.onFile(file);
  }

  return {
    isDragging,
    onDragEnter,
    onDragOver,
    onDragLeave,
    onDrop,
    reset,
  };
}
