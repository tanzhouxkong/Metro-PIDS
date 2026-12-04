<template>
  <div class="ui1-frame" :style="vars">
    <ShenzhenHeader :line="line" :terminus-cn="line.terminus.cn" :terminus-en="line.terminus.en" />
    <div class="ui1-content">
      <slot />
    </div>
  </div>
</template>

<script setup>
import ShenzhenHeader from './ShenzhenHeader.vue'
import { ui1Vars } from './ui1Tokens.js'

defineProps({
  /** resolveUi1Line() 的返回值 */
  line: { type: Object, required: true }
})

const vars = ui1Vars()
</script>

<style scoped>
.ui1-frame {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  background: var(--ui1-panel-bg);
  color: var(--ui1-text);
  font-family: "Microsoft YaHei", "PingFang SC", "Segoe UI", Arial, sans-serif;
  -webkit-font-smoothing: antialiased;
  overflow: hidden;
}

.ui1-content {
  position: relative;
  flex: 1;
  min-height: 0;
  background: var(--ui1-panel-bg);
}
</style>
