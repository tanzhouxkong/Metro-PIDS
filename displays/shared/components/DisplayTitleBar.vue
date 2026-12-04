<template>
  <!--
    共用「任务栏 / 标题栏」：无边框窗口顶部的 35px 拖动条。
    显示器1（createStatusBar）与显示器3（#display-titlebar）原本各自实现，这里收敛成组件。
    样式由 titleBarStyles.js 注入（与 createTitleBar.js 原生工厂共用同一份 CSS）。
  -->
  <div
    class="mpids-titlebar"
    :class="`mpids-titlebar--${variant}`"
    :style="{ height: `${height}px` }"
  >
    <div class="mpids-titlebar-inner">
      <div v-if="showBrand" class="mpids-titlebar-brand">
        <i :class="icon" aria-hidden="true"></i>
        <span>{{ title }}</span>
        <span v-if="subtitle" class="mpids-titlebar-sub">{{ subtitle }}</span>
      </div>
      <div v-if="$slots.center" class="mpids-titlebar-center">
        <slot name="center" />
      </div>
      <div class="mpids-titlebar-actions">
        <slot name="right" />
        <slot />
      </div>
    </div>
  </div>
</template>

<script setup>
import { ensureTitleBarStyles } from './titleBarStyles.js'

defineProps({
  /** 品牌文案，默认 Metro PIDS */
  title: { type: String, default: 'Metro PIDS' },
  /** 次级文案，如「Display 4」 */
  subtitle: { type: String, default: '' },
  /** Font Awesome 图标类名 */
  icon: { type: String, default: 'fas fa-subway' },
  /** plain=透明（显示器1 风格）/ glass=毛玻璃（显示器3 风格）/ dark=深色 */
  variant: { type: String, default: 'plain' },
  height: { type: Number, default: 35 },
  showBrand: { type: Boolean, default: true }
})

ensureTitleBarStyles()
</script>
