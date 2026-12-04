# 云端线路音频：上传炸内存 / 播放延迟高的原因与修复

> 适用版本：Worker `cloudflare/src/index.js` + 管理后台 `cloudflare/admin.html` + 客户端 `src/composables/useStationAudio.js`
> 本文说明旧实现的根因、新实现的结构，以及重新部署时需要注意的事项。

## 1. 结论先说

这不是“缺一个播放库”的问题，而是**存储结构**的问题：

- 旧实现把每条音频转成 base64，塞进 `line.meta.cloudAudioFiles`，再把整个 JSON 切片写进 Worker KV。
- 上传时浏览器要同时持有：整个 ZIP + 所有音频的 base64 + 完整 JSON 字符串（还要重复 stringify 多次）。
- 播放时 Worker 每次都要把整条线路的所有 KV 分片读出来、全部合并、base64 解码，才取出一条音频。

所以内存会炸、延迟会高。正确做法是**音频与线路元数据分离**：音频按文件独立存二进制，线路里只放一个很小的索引；上传/播放都变成“一次只处理一个音频”。

任何单个库都无法解决这个问题，需要组合：

| 环节 | 使用的库 / 能力 | 作用 |
| --- | --- | --- |
| 解压 MPL | `@zip.js/zip.js`（已随项目依赖，后台使用 `cloudflare/vendor/zip.min.js`） | 按条目流式解压，不再把整包读入内存 |
| 上传 | 浏览器原生 `fetch` + `Blob` 请求体、Worker 的 `env.LINES.put(key, arrayBuffer)` | 一次一个文件，无 base64、无大 JSON |
| 播放 | 原生 `Audio(url)` 流式播放 + HTTP `Cache-Control` + `Cache API` | 首包即播，重复请求命中边缘缓存 |
| 预取 | 客户端播报队列的“下一首”后台预取 | 播完上一条时，下一条已经在本地缓存里 |
| 可选进阶 | Cloudflare R2 + `@aws-sdk/client-s3` 分片上传 / `tus-js-client` 断点续传 | 需要单个文件 > 24MB、或想用 CDN Range 时才需要 |

不需要 `hls.js` 之类的流媒体框架：站名播报是几秒的短音频，直链 + 缓存 + 预取就够了。

## 2. 旧实现为什么炸内存

`cloudflare/admin.html`（旧版）：

1. `file.arrayBuffer()` 把整个 `.mpl` 读进内存（几百 MB 的包直接翻倍）。
2. `zip.files[entry].async('base64')` 为**每个**音频生成 base64，全部保留在 `cloudAudioFiles` 对象里（体积 ×1.33）。
3. `JSON.stringify(json)` 计算 payload 大小，`splitCloudAudioFilesBySize()` 里**每加一个音频就整体 stringify 一次**，复杂度 O(n²)。
4. `JSON.parse(JSON.stringify(json))` 再复制一份完整线路。
5. 上传完成后还把 `JSON.stringify(json, null, 2)` 塞进 `<textarea id="runtime-line-json">`，再来一份几百 MB 的字符串。

客户端 `src/composables/useStationAudio.js` 播放时，Worker 的 `GET /runtime/lines/:lineName/audio` 会走
`hydrateRuntimeLineCloudAudio(includeCloudAudioFiles: true)`：把**所有分片**逐个 `KV.get`、`JSON.parse`、合并成一个巨大的 `cloudAudioFiles`，再 base64 解码其中一条。分片越多，延迟越恐怖（串行 KV 读 + 全量合并）。

## 3. 新实现结构

### 3.1 线路 JSON（始终很小）

```jsonc
{
  "meta": {
    "lineName": "1号线",
    "cloudAudioIndex": {
      "audio/cmn/天安门东_到站.mp3": {
        "key": "runtime-audio-object:1号线:3f2a...:9c1b...", // 独立 KV 对象
        "hash": "9c1b...",                                  // 内容哈希，用于缓存/版本
        "size": 183424,
        "contentType": "audio/mpeg"
      }
    },
    "cloudAudioCount": 1,
    "cloudAudioBytes": 183424,
    "cloudAudioSource": "objects",
    "cloudAudioAvailable": true,
    "audioStorage": "objects"
  },
  "stations": [ /* ... */ ]
}
```

索引约 100~200 字节/条，300 条音频也只增加约 50KB；线路本体不再包含任何音频数据。

### 3.2 Worker 端点

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| `PUT` | `/runtime/lines/:lineName/audio?path=audio/xx.mp3` | 请求体为**原始二进制**，需 `Authorization: Bearer CLOUD_TOKEN`。写入单个 KV 对象，返回 `{ key, hash, size, contentType }` |
| `GET` | `/runtime/lines/:lineName/audio?path=audio/xx.mp3` | 只读线路索引 + 单个 KV 对象；先查 `Cache API`，支持 `Range`，`Cache-Control: immutable` |
| `PUT` | `/runtime/lines` | 接收带 `cloudAudioIndex` 的线路；自动清理本次未引用的旧音频对象 |
| `POST` | `/runtime/lines/:lineName/find-audio` | 只用索引里的路径做匹配，不再读取任何音频二进制 |

老数据（内嵌 base64 / `cloudAudioShardKeys` 分片）保持兼容：`GET .../audio` 会**逐个分片查找、命中即返回**，不再全量合并。

### 3.3 管理后台上传流程

`parseRuntimeLineFile()` 用 zip.js 打开 MPL → 读 `line.json` → **只列出**音频条目（延迟解压）。
上传循环里对每个音频：`entry.getData(new zip.BlobWriter(mime))` → `fetch(PUT .../audio, { body: blob })`。

因此浏览器内存峰值 ≈ `line.json` + 单个最大音频，而不是“整条线路”。

### 3.4 客户端播放

- 有 `meta.cloudAudioIndex` 时：直接拼出音频 URL，**不再逐候选探测**；命中预取缓存就直接用 `blob:`，否则用直链流式播放。
- 播报队列在播放当前条目时后台预取**下一条**（`prefetchPlaylistItem`），播完即用。
- URL 带 `&v=<hash>`，内容变化自动换缓存键，不会播到旧音频。

## 4. 部署步骤

1. **Worker**（必须先部署，否则后台上传会报 404/405）：

   ```bash
   cd cloudflare
   npm run cf:deploy      # 或在仓库根目录执行 npm run cf:deploy
   ```

2. **管理后台（Cloudflare Pages）**：

   ```bash
   cd cloudflare
   npx wrangler pages deploy . --project-name=<你的后台项目名>
   ```

   注意确认 `vendor/zip.min.js` 被一起上传（`wrangler pages deploy .` 会带上该目录；若用了其他打包方式，请把 `vendor/` 一并复制）。

3. **客户端**：重新构建/发布桌面端（`npm run build:win` 等），使新的播放与预取逻辑生效。

4. 打开后台 → 运控线路 → 选择 `.mpl` → “解析并上传”，观察状态栏 “正在上传 xxx 的音频 12/86”，完成后线路体积应只有几十 KB。

## 4.1 本地验证

不连接 Cloudflare 也能跑一遍 Worker 的音频接口回归测试（模拟 KV / Cache API）：

```bash
npm run test:cloud-audio
```

覆盖：二进制上传、精简线路、单对象读取、边缘缓存、Range、旧分片/内嵌 base64 兼容、find-audio、列表瘦身、旧对象清理与跨线路复用保护。

## 5. 兼容性与回滚

- 新 Worker 能读老线路（内嵌/分片），老线路可以继续播放，只是首次播放需要逐分片查找。
- 新格式线路（只有 `cloudAudioIndex`）**不能被旧 Worker 播放**。回滚 Worker 前，需要保留旧 Worker 版本，或把线路重新按旧格式上传。
- 重新上传同一条线路时，Worker 会根据新索引清理未引用的旧音频对象；删除线路也会清理其音频对象。
- 单文件上限 **24MB**（KV 单值 25MiB 限制）。超过会在后台上传前直接报错，请先压缩。

## 6. 性能/成本建议

- **压缩音频**：WAV 换成 Opus 24~32kbps 或 AAC，文件体积通常缩小 20~50 倍，播放延迟和 KV 读流量同比例下降。项目已依赖 `@ffmpeg-installer/ffmpeg`，可批量转码后再打包 MPL。
- **KV 写入**：上传 N 个音频≈N 次写；免费额度 1000 次/天，批量上传大线路时注意分批。
- **KV 读取**：边缘缓存命中后不再读 KV；重复播报同一站名会非常快。
- **需要更大文件 / CDN Range**：把音频对象迁到 R2（Worker 绑定 `AUDIO_BUCKET`），上传改用 R2 的 S3 分片接口（`@aws-sdk/client-s3` 的 `Upload`）或 `tus-js-client` 断点续传；播放侧换成 R2 自定义域 + 同样的预取策略即可，客户端接口不需要改。

## 7. 相关代码位置

- Worker 音频对象：`cloudflare/src/index.js` 的 `RuntimeLinesHandler.putAudioObject` / `getAudioObject` / `getAudio`
- 索引规范化与清理：`normalizeCloudAudioIndex`、`collectCloudAudioObjectKeys`
- 管理后台流式上传：`cloudflare/admin.html` 的 `parseRuntimeLineFile`、`uploadRuntimeAudioObject`、“解析并上传”按钮处理
- 客户端解析与预取：`src/composables/useStationAudio.js` 的 `__findCloudAudioIndexEntry`、`__prefetchCloudAudioBlobUrl`、`prefetchPlaylistItem`
