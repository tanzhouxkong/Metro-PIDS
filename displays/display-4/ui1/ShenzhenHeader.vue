<template>
  <header class="ui1-header">
    <div class="ui1-brand">
      <MetroLogo class="ui1-brand-logo" />
      <div class="ui1-brand-text">
        <div class="ui1-brand-cn">{{ ui1Cn('metro') }}</div>
        <div class="ui1-brand-en">{{ ui1En('metro') }}</div>
      </div>
    </div>

    <div class="ui1-line-badge" :style="{ background: line.color }">
      <span class="ui1-line-badge-cn">{{ line.badgeCn || line.no }}</span>
      <span class="ui1-line-badge-en">{{ line.nameEn }}</span>
    </div>

    <div class="ui1-terminus">
      <div class="ui1-terminus-label">
        <span class="ui1-terminus-label-cn">{{ ui1Cn('terminus') }}</span>
        <span class="ui1-terminus-label-en">{{ ui1En('terminus') }}</span>
      </div>
      <div class="ui1-terminus-value">
        <span class="ui1-terminus-value-cn">{{ terminusCn }}</span>
        <span class="ui1-terminus-value-en">{{ terminusEn }}</span>
      </div>
    </div>
  </header>
</template>

<script setup>
import MetroLogo from './MetroLogo.vue'
import { ui1Cn, ui1En } from './ui1Text.js'

defineProps({
  /** { no: '17', name: '17号线', nameEn: 'Line 17', color: '#EFC9D9' } */
  line: {
    type: Object,
    default: () => ({ no: '17', name: '17号线', nameEn: 'Line 17', color: '#EFC9D9' })
  },
  terminusCn: { type: String, default: '火车站' },
  terminusEn: { type: String, default: 'Railway Station' }
})
</script>

<style scoped>
.ui1-header {
  position: relative;
  height: 112px;
  flex: 0 0 112px;
  display: flex;
  align-items: center;
  gap: 26px;
  padding: 0 28px;
  box-sizing: border-box;
  background: var(--ui1-header-bg);
  border-bottom: 3px solid var(--ui1-header-border);
  overflow: hidden;
}

.ui1-brand {
  display: flex;
  align-items: center;
  gap: 12px;
  flex: 0 0 auto;
}

.ui1-brand-logo {
  width: 52px;
  height: 52px;
}

.ui1-brand-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  line-height: 1;
}

.ui1-brand-cn {
  font-size: 30px;
  font-weight: 900;
  letter-spacing: 3px;
  color: var(--ui1-text);
}

.ui1-brand-en {
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 2.2px;
  color: #6b6b6b;
}

.ui1-line-badge {
  flex: 0 0 auto;
  height: 70px;
  min-width: 300px;
  display: flex;
  align-items: baseline;
  justify-content: center;
  gap: 16px;
  padding: 0 30px;
  box-sizing: border-box;
  border-radius: 6px;
  color: #fff;
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.12);
}

.ui1-line-badge-cn {
  font-size: 42px;
  font-weight: 900;
  letter-spacing: 2px;
  line-height: 70px;
}

.ui1-line-badge-en {
  font-size: 26px;
  font-weight: 700;
  font-style: italic;
  line-height: 70px;
}

.ui1-terminus {
  margin-left: auto;
  align-self: stretch;
  width: 46%;
  display: flex;
  align-items: center;
  gap: 34px;
  padding-left: 64px;
  box-sizing: border-box;
  background: var(--ui1-terminus-bar);
  /* 左侧斜边，与参考稿一致 */
  clip-path: polygon(28px 0, 100% 0, 100% 100%, 0 100%);
  color: #fff;
}

.ui1-terminus-label {
  display: flex;
  align-items: baseline;
  gap: 10px;
  flex: 0 0 auto;
}

.ui1-terminus-label-cn {
  font-size: 28px;
  font-weight: 800;
  letter-spacing: 1px;
}

.ui1-terminus-label-en {
  font-size: 14px;
  font-weight: 600;
  opacity: 0.92;
}

.ui1-terminus-value {
  display: flex;
  align-items: baseline;
  gap: 12px;
  min-width: 0;
}

.ui1-terminus-value-cn {
  font-size: 34px;
  font-weight: 900;
  letter-spacing: 2px;
  white-space: nowrap;
}

.ui1-terminus-value-en {
  font-size: 15px;
  font-weight: 600;
  opacity: 0.92;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
</style>
