<template>
  <div class="mpids-chips" :class="`mpids-chips--${size}`">
    <span
      v-for="(chip, index) in chips"
      :key="index"
      class="mpids-chip"
      :class="{ 'mpids-chip--suspended': chip.suspended }"
      :style="chip.suspended ? undefined : { background: chip.color }"
      :title="chip.suspended ? `${chip.label}（暂缓）` : chip.label"
    >{{ chip.label }}<sup v-if="chip.suspended" class="mpids-chip-flag">暂</sup></span>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { resolveTransferChips } from './displayData.js'

const props = defineProps({
  /** 规范化站点（含 xfer），与 transfers 二选一 */
  station: { type: Object, default: null },
  /** 直接传入 { label, color, suspended } 数组 */
  transfers: { type: Array, default: null },
  /** 最多显示几个 */
  max: { type: Number, default: 2 },
  /** sm / md */
  size: { type: String, default: 'md' }
})

const chips = computed(() => {
  if (Array.isArray(props.transfers)) return props.transfers
  return resolveTransferChips(props.station, props.max)
})
</script>

<style scoped>
.mpids-chips {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  max-width: 100%;
}

.mpids-chip {
  display: inline-block;
  max-width: calc(100% - 2px);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  border-radius: 3px;
  color: #fff;
  font-weight: 700;
  line-height: 1.25;
  padding: 0 4px;
  text-align: center;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.25);
}

.mpids-chip--suspended {
  background: #b6bcc6;
  color: #fff;
  opacity: 0.9;
}

.mpids-chip-flag {
  margin-left: 1px;
  font-size: 0.72em;
  font-weight: 700;
  vertical-align: baseline;
}

.mpids-chips--md .mpids-chip {
  font-size: clamp(9px, 0.6cqw, 12px);
}

.mpids-chips--sm .mpids-chip {
  font-size: clamp(8px, 0.5cqw, 11px);
  padding: 0 3px;
}
</style>
