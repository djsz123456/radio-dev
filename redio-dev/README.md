# 视频资料库

零依赖的单页静态站点：以表格列出本地视频，点击后在页内弹层播放。纯原生 HTML5 + CSS3 + ES6，无框架、无构建工具、无 CDN，双击 `index.html`（file:// 协议）即可运行，也兼容任意本地 HTTP 服务。

## 目录结构

```
redio/
├── index.html            # 页面结构（表格 / 工具条 / 播放弹层）
├── scan-videos.ps1       # 扫描视频目录，自动生成清单
├── README.md
├── assets/
│   ├── style.css         # 全部样式（主题变量 / 表格 / 弹层 / 响应式）
│   ├── app.js            # 渲染、搜索筛选排序、弹层播放、深链等逻辑
│   └── videos.js         # 视频清单（唯一需要日常维护的文件，脚本也会自动更新它）
└── redio/                # 视频目录（.mp4 / .mov）
    └── 宠物日常物理app设计.mp4
```

> 注意：视频引用的是相对路径（如 `./redio/宠物日常物理app设计.mp4`），中文与空格直接写，浏览器会自动编码，不要手写 `%XX` 转义。

## 如何新增视频

1. 把 `.mp4` / `.mov` 文件放进 `redio\` 目录（文件名即主题，支持中文和空格）。
2. 在站点根目录运行一次脚本：

   ```powershell
   powershell -ExecutionPolicy Bypass -File .\scan-videos.ps1
   ```

3. 刷新页面，新视频自动出现在列表里，无需改任何 HTML/CSS/逻辑代码。

脚本说明：

- 按「文件相对路径」匹配旧清单，已有条目的 `id / title / category / cover / desc / duration` 会保留，只重新计算大小和日期；
- 新文件自动生成稳定 `id`（纯中文名时用文件名 MD5 兜底，每次运行结果一致，深链不会失效）；
- 安装了 ffmpeg（`ffprobe` 在 PATH 中）时会自动读取时长，否则该字段留空；
- 新条目默认分类为空（页面显示「未分类」），可手动在 `assets/videos.js` 里改；也可以 `powershell ... -File .\scan-videos.ps1 -DefaultCategory "App 设计"` 指定默认分类；
- 视频目录不叫 `redio` 时用参数切换：`.\scan-videos.ps1 -VideoDir "其他目录"`。

也可以完全手动维护：直接编辑 `assets/videos.js`，按数组里已有条目的格式追加即可。

## 如何换主色调

打开 `assets/style.css`，只改 `:root` 里的四个变量（深色模式会自动跟随）：

```css
:root {
  --accent: #c2410c;        /* 主色：文字、链接、选中态 */
  --btn-bg: #c2410c;        /* 主按钮底色（上面是白字，选深一点的颜色保证对比度） */
  --btn-bg-hover: #9a3412;  /* 主按钮悬停色 */
  --accent-soft: #ffefe4;   /* 主色浅底：分类标签、hover、选中背景 */
}
```

例如换成青绿主题：`--accent: #0f766e; --btn-bg: #0f766e; --btn-bg-hover: #115e59; --accent-soft: #e6f5f3;`。
注意所选颜色与白底的对比度应 ≥ 4.5:1（无障碍要求）。

## 功能速览

- 表格视图；搜索（200ms 防抖）、分类筛选、按标题/日期/大小/时长升降序排序。
- 播放：点「▶ 播放」、双击行、行上按回车；页内弹层播放，不跳转不开新标签。
- 弹层关闭：关闭按钮 / 点遮罩 / ESC，三种都生效；关闭时会 `pause()`、`currentTime=0`、移除 `src` 并 `load()`，不残留播放与内存。
- 弹层内「上一个 / 下一个」按钮与 ←/→ 快捷键；URL 深链 `index.html#video=petcare-demo` 可直接打开指定视频。
- 封面为空时用 `<video preload="metadata">` 取首帧做缩略图，失败则显示「文件名首字 + 渐变底」占位；缩略图进入视口才加载（IntersectionObserver）。
- 大文件只用 `preload="metadata"`，首屏不会自动下载整段视频。
- 响应式：≥1024px 完整表格；768–1024px 隐藏大小/日期列；<768px 自动变卡片列表，弹层铺满全屏，触控目标 ≥ 44px。
- 深色模式跟随系统（首次），右上角可手动切换并记忆。

## 常见问题

- **双击打开看不到视频？** 确认视频路径与 `assets/videos.js` 里 `file` 字段一致；加载失败时弹层会显示实际路径并给出「在新标签页打开」兜底链接。
- **脚本提示「禁止运行脚本」？** 用 `powershell -ExecutionPolicy Bypass -File .\scan-videos.ps1` 运行。
- **时长一直是空的？** 说明没装 ffmpeg，装上后重跑脚本即可自动读取。
