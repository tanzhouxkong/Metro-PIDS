<template>
  <section
    class="mpids-next"
    :class="`mpids-next--${variant}`"
    :style="{ '--nsp-theme': themeColor }"
  >
    <span class="mpids-next-accent" aria-hidden="true"></span>
    <div class="mpids-next-body">
      <div v-if="showLabel" class="mpids-next-label">
        <span class="mpids-next-label-cn">{{ labelCn }}</span>
        <span v-if="labelEn" class="mpids-next-label-en">{{ labelEn }}</span>
      </div>
      <div class="mpids-next-cn">{{ cn }}</div>
      <div v-if="en" class="mpids-next-en">{{ en }}</div>
    </div>
    <div v-if="$slots.side" class="mpids-next-side">
      <slot name="side" />
    </div>
  </section>
</template>

<script setup>
defineProps({
  /** 站名（中文） */
  cn: { type: String, default: '--' },
  /** 英文站名 */
  en: { type: String, default: '' },
  labelCn: { type: String, default: '下一站' },
  labelEn: { type: String, default: 'Next Station' },
  themeColor: { type: String, default: '#00b894' },
  /** hero=大屏主视觉 / card=卡片（显示器1 风格）/ compact=小号行内 */
  variant: { type: String, default: 'card' },
  showLabel: { type: Boolean, default: true }
})
</script>

<style scoped>
.mpids-next {
  position: relative;
  display: flex;
  align-items: center;
  gap: 24px;
  color: #111;
  background: #fff;
  border-radius: 16px;
  box-shadow: 0 10px 26px rgba(0, 0, 0, 0.18);
  overflow: hidden;
}

.mpids-next-accent {
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  width: 8px;
  background: var(--nsp-theme);
}

.mpids-next-body {
  display: flex;
  flex-direction: column;
  justify-content: center;
  min-width: 0;
  flex: 1;
}

.mpids-next-label {
  display: flex;
  align-items: baseline;
  gap: 10px;
  color: #757575;
  font-weight: 700;
}

.mpids-next-label-en {
  font-size: 0.55em;
  font-weight: 600;
  opacity: 0.8;
}

.mpids-next-cn {
  color: #111;
  font-weight: 900;
  line-height: 1.08;
  letter-spacing: 2px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.mpids-next-en {
  color: #5b6470;
  font-weight: 700;
  letter-spacing: 1px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.mpids-next-side {
  display: flex;
  align-items: center;
  gap: 16px;
  flex-shrink: 0;
}

/* 大屏主视觉 */
.mpids-next--hero {
  padding: 28px 44px 30px 56px;
  border-radius: 22px;
}
.mpids-next--hero .mpids-next-label { font-size: 28px; }
.mpids-next--hero .mpids-next-cn { font-size: 112px; }
.mpids-next--hero .mpids-next-en { font-size: 34px; margin-top: 6px; }

/* 卡片（显示器1 顶栏那种） */
.mpids-next--card {
  padding: 16px 30px 18px 38px;
}
.mpids-next--card .mpids-next-label { font-size: 20px; }
.mpids-next--card .mpids-next-cn { font-size: 64px; }
.mpids-next--card .mpids-next-en { font-size: 22px; margin-top: 2px; }

/* 行内小号 */
.mpids-next--compact {
  padding: 0;
  background: transparent;
  box-shadow: none;
  color: inherit;
}
.mpids-next--compact .mpids-next-accent { display: none; }
.mpids-next--compact .mpids-next-label { font-size: 14px; }
.mpids-next--compact .mpids-next-cn { font-size: 38px; letter-spacing: 1px; }
.mpids-next--compact .mpids-next-en { font-size: 14px; }
</style>
