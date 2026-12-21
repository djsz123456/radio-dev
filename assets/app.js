"use strict";
/* ============================================================
 * 视频资料库 主逻辑（原生 ES6，无任何依赖）
 * 数据来源：assets/videos.js 中的 VIDEO_LIST，页面完全数据驱动
 * ============================================================ */

/* ---------- 小工具 ---------- */
const $ = (sel, root = document) => root.querySelector(sel);

/** HTML 转义：文件名等动态内容统一转义后再插入 DOM */
function escapeHtml(str) {
  return String(str == null ? "" : str)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/** 从路径中取文件名（兼容 / 和 \） */
function getFileName(path) {
  return String(path || "").split(/[\\/]/).pop();
}

/** "300.0 MB" -> 字节数，用于按大小排序；无法解析返回 0 */
function parseSize(str) {
  const m = String(str || "").match(/([\d.]+)\s*(B|KB|MB|GB)/i);
  if (!m) return 0;
  const unit = { B: 1, KB: 1024, MB: 1048576, GB: 1073741824 }[m[2].toUpperCase()];
  return parseFloat(m[1]) * unit;
}

/** "1:23:45" / "12:34" -> 秒数，用于按时长排序；无法解析返回 0 */
function parseDuration(str) {
  const parts = String(str || "").split(":").map(Number);
  if (!parts.length || parts.some(isNaN)) return 0;
  return parts.reduce((acc, n) => acc * 60 + n, 0);
}

/* ---------- 全局状态（搜索 / 筛选 / 排序共用一份） ---------- */
const state = {
  keyword: "",
  category: "all",
  sortKey: "date",
  sortDir: "desc"
};

/* ---------- DOM 引用 ---------- */
const els = {
  count: $("#videoCount"),
  themeToggle: $("#themeToggle"),
  search: $("#searchInput"),
  category: $("#categorySelect"),
  sortSelect: $("#sortSelect"),
  sortDirBtn: $("#sortDirBtn"),
  table: $("#videoTable"),
  tableBody: $("#tableBody"),
  tableEmpty: $("#tableEmpty"),
  tableEmptyHint: $("#tableEmptyHint"),
  modal: $("#playerModal"),
  modalBox: $("#modalBox"),
  modalClose: $("#modalClose"),
  playerVideo: $("#playerVideo"),
  playerLoading: $("#playerLoading"),
  playerError: $("#playerError"),
  errorPath: $("#errorPath"),
  errorLink: $("#errorLink"),
  modalTitle: $("#modalTitle"),
  modalMeta: $("#modalMeta"),
  prevBtn: $("#prevBtn"),
  nextBtn: $("#nextBtn"),
  toast: $("#toast")
};

/* ---------- 数据规范化 ---------- */
/** category 为空归为「未分类」，并补充文件名字段 */
const VIDEO_DATA = (typeof VIDEO_LIST === "undefined" ? [] : VIDEO_LIST).map(v => ({
  ...v,
  fileName: getFileName(v.file),
  category: v.category || "未分类"
}));

function findItem(id) {
  return VIDEO_DATA.find(v => v.id === id);
}

/** 搜索 + 分类筛选 + 排序，表格与弹层「上一个下一个」共用同一结果 */
function getViewList() {
  const kw = state.keyword.trim().toLowerCase();
  const list = VIDEO_DATA.filter(v => {
    const hitKw = !kw
      || v.title.toLowerCase().includes(kw)
      || v.fileName.toLowerCase().includes(kw);
    const hitCat = state.category === "all" || v.category === state.category;
    return hitKw && hitCat;
  });
  const dir = state.sortDir === "asc" ? 1 : -1;
  list.sort((a, b) => {
    let r = 0;
    if (state.sortKey === "title") r = a.title.localeCompare(b.title, "zh-Hans-CN");
    else if (state.sortKey === "date") r = String(a.date || "").localeCompare(String(b.date || ""));
    else if (state.sortKey === "size") r = parseSize(a.size) - parseSize(b.size);
    else if (state.sortKey === "duration") r = parseDuration(a.duration) - parseDuration(b.duration);
    return r * dir;
  });
  return list;
}

/* ---------- 缩略图（懒加载） ---------- */
/** 行进入视口后再设置 src，避免首屏同时拉取多个大视频的元数据 */
const thumbIO = ("IntersectionObserver" in window)
  ? new IntersectionObserver((entries, obs) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const el = entry.target;
        if (el.dataset.src) { el.src = el.dataset.src; delete el.dataset.src; }
        obs.unobserve(el);
      }
    }, { rootMargin: "240px" })
  : null;

function observeThumb(el) {
  if (thumbIO) thumbIO.observe(el);
  else if (el.dataset.src) { el.src = el.dataset.src; delete el.dataset.src; } // 老浏览器直接加载
}

/**
 * 封面构建：
 * 1) cover 有值 -> 用 <img>；
 * 2) cover 为空 -> <video preload="metadata"> 取首帧（#t=0.1 让浏览器定位一帧）；
 * 3) 加载失败 -> 「文件名首字 + 渐变底」占位，绝不出现灰白破图
 */
function buildThumb(v) {
  const wrap = document.createElement("div");
  wrap.className = "thumb";

  const fallback = () => {
    const first = (v.fileName || v.title || "视").trim().charAt(0).toUpperCase() || "视";
    // 用 id 的字符码算出色相，让不同视频占位色稳定且有区分
    const hue = [...(v.id || "v")].reduce((acc, c) => acc + c.charCodeAt(0), 0) % 360;
    const ph = document.createElement("div");
    ph.className = "thumb-fallback";
    ph.style.background = "linear-gradient(135deg, hsl(" + hue + ",68%,46%), hsl(" + ((hue + 46) % 360) + ",70%,34%))";
    ph.textContent = first;
    wrap.innerHTML = "";
    wrap.appendChild(ph);
  };

  if (v.cover) {
    const img = document.createElement("img");
    img.alt = v.title + " 封面";
    img.loading = "lazy";
    img.onerror = fallback;
    img.src = v.cover;
    wrap.appendChild(img);
    return wrap;
  }

  const vid = document.createElement("video");
  vid.className = "thumb-video";
  vid.preload = "metadata";       // 只取元数据/首帧，绝不 preload="auto"
  vid.muted = true;
  vid.playsInline = true;
  vid.setAttribute("aria-hidden", "true");
  vid.tabIndex = -1;
  vid.dataset.src = v.file + "#t=0.1";  // 懒加载：进入视口才真正赋值 src
  vid.onerror = fallback;
  wrap.appendChild(vid);
  return wrap;
}

/* ---------- 表格渲染 ---------- */
function renderTable(list) {
  els.tableBody.innerHTML = "";
  const frag = document.createDocumentFragment();
  list.forEach((v, i) => {
    const tr = document.createElement("tr");
    tr.tabIndex = 0;                       // 行可聚焦，支持回车播放
    tr.dataset.id = v.id;
    tr.title = "双击行或按回车播放";
    tr.innerHTML =
      '<td class="col-index">' + (i + 1) + "</td>" +
      '<td class="col-cover" data-label="封面"></td>' +
      '<td class="col-title"><div class="v-title">' + escapeHtml(v.title) +
      '</div><div class="v-file">' + escapeHtml(v.fileName) + "</div></td>" +
      '<td class="col-category" data-label="分类"><span class="chip">' + escapeHtml(v.category) + "</span></td>" +
      '<td class="col-duration" data-label="时长">' + (v.duration ? escapeHtml(v.duration) : "—") + "</td>" +
      '<td class="col-size" data-label="大小">' + (v.size ? escapeHtml(v.size) : "—") + "</td>" +
      '<td class="col-date" data-label="更新日期">' + (v.date ? escapeHtml(v.date) : "—") + "</td>" +
      '<td class="col-actions">' +
        '<button type="button" class="btn btn-primary btn-play" aria-label="播放：' + escapeHtml(v.title) + '">▶ 播放</button>' +
        '<button type="button" class="btn btn-ghost btn-copy" data-orig="⧉ 复制文件名" aria-label="复制文件名：' + escapeHtml(v.fileName) + '">⧉ 复制文件名</button>' +
      "</td>";
    tr.querySelector(".col-cover").appendChild(buildThumb(v));
    frag.appendChild(tr);
  });
  els.tableBody.appendChild(frag);
  els.tableBody.querySelectorAll("video.thumb-video[data-src]").forEach(observeThumb);
}

/* ---------- 总渲染入口 ---------- */
function renderAll() {
  const list = getViewList();
  renderTable(list);

  const empty = list.length === 0;
  els.table.hidden = empty;            // 空时隐藏表头，只留空状态
  els.tableEmpty.hidden = !empty;

  // 区分「清单为空」和「筛选无结果」两种空状态文案
  const hint = VIDEO_DATA.length === 0
    ? "清单里还没有视频。把 .mp4 放入 redio 目录，运行 scan-videos.ps1 后刷新页面即可。"
    : "没有符合条件的视频，试试更换关键词或切换分类。";
  els.tableEmptyHint.textContent = hint;
  els.count.textContent = "共 " + VIDEO_DATA.length + " 个视频";
}

/* ---------- 分类下拉 ---------- */
function buildCategoryOptions() {
  const cats = [...new Set(VIDEO_DATA.map(v => v.category))];
  els.category.innerHTML =
    '<option value="all">全部分类（' + VIDEO_DATA.length + "）</option>" +
    cats.map(c =>
      '<option value="' + escapeHtml(c) + '">' + escapeHtml(c) +
      "（" + VIDEO_DATA.filter(v => v.category === c).length + "）</option>"
    ).join("");
}

/* ---------- 排序 ---------- */
/** 表头点击：同字段再次点击时翻转方向 */
function setSort(key, dir) {
  if (state.sortKey === key && !dir) {
    state.sortDir = state.sortDir === "asc" ? "desc" : "asc";
  } else {
    state.sortKey = key;
    state.sortDir = dir || (key === "title" ? "asc" : "desc");
  }
  syncSortUI();
  renderAll();
}

function syncSortUI() {
  els.sortSelect.value = state.sortKey;
  const asc = state.sortDir === "asc";
  els.sortDirBtn.textContent = asc ? "↑ 升序" : "↓ 降序";
  els.sortDirBtn.setAttribute("aria-label", asc ? "当前升序，点击切换为降序" : "当前降序，点击切换为升序");
  // 表头箭头 + aria-sort
  document.querySelectorAll("#videoTable thead th[data-key]").forEach(th => {
    const arrow = th.querySelector(".arrow");
    const active = th.dataset.key === state.sortKey;
    arrow.textContent = active ? (asc ? "↑" : "↓") : "↕";
    arrow.classList.toggle("active", active);
    if (active) th.setAttribute("aria-sort", asc ? "ascending" : "descending");
    else th.removeAttribute("aria-sort");
  });
}

/* ---------- 深色 / 浅色主题 ---------- */
function applyTheme(theme) {
  document.documentElement.setAttribute("data-theme", theme);
  els.themeToggle.textContent = theme === "dark" ? "☀" : "☾";
  els.themeToggle.setAttribute("aria-label", theme === "dark" ? "切换到浅色模式" : "切换到深色模式");
  try { localStorage.setItem("vlib-theme", theme); } catch (e) { /* 存储不可用忽略 */ }
}

/* ---------- Toast ---------- */
let toastTimer = null;
function showToast(msg) {
  els.toast.textContent = msg;
  els.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { els.toast.hidden = true; }, 1800);
}

/** 复制文本：优先 Clipboard API，file:// 等非安全上下文回退 execCommand */
async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (e) { /* 落到下方兜底 */ }
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.style.cssText = "position:fixed;top:-999px;opacity:0";
  document.body.appendChild(ta);
  ta.focus();
  ta.select();
  let ok = false;
  try { ok = document.execCommand("copy"); } catch (e) { /* 复制失败 */ }
  ta.remove();
  return ok;
}

async function copyFileName(id, btn) {
  const v = findItem(id);
  if (!v) return;
  const ok = await copyText(v.fileName);
  if (ok) {
    showToast("已复制文件名：" + v.fileName);
    if (btn) {
      btn.textContent = "✓ 已复制";
      setTimeout(() => { btn.textContent = btn.dataset.orig || "⧉ 复制"; }, 1500);
    }
  } else {
    showToast("复制失败，请手动复制");
  }
}

/* ---------- 页内播放弹层（全局单实例） ---------- */
const player = { currentId: null, trigger: null };

function isModalOpen() { return !els.modal.hidden; }

/** 打开弹层并播放（切换视频前先销毁旧实例） */
function openPlayer(id, trigger) {
  const v = findItem(id);
  if (!v) return;
  destroyPlayer();
  player.currentId = id;
  player.trigger = trigger || document.activeElement;

  els.modalTitle.textContent = v.title;
  els.modalMeta.textContent = [v.category, v.fileName, v.size, v.date].filter(Boolean).join(" · ");
  els.errorPath.textContent = v.file;
  els.errorLink.href = v.file;

  els.playerError.hidden = true;
  els.playerLoading.hidden = false;

  els.modal.hidden = false;
  document.body.classList.add("no-scroll");   // 锁定 body 滚动
  els.modalClose.focus();                     // 焦点移入弹层

  // 赋 src 并尝试自动播放；被浏览器自动播放策略拦截时静默降级为手动播放
  els.playerVideo.src = v.file;
  els.playerVideo.load();
  els.playerVideo.play().catch(() => {});

  updateHash(id);
  syncNavButtons();
}

/** 销毁播放器：暂停 -> 归零 -> 移除 src -> load()，不残留播放与内存占用 */
function destroyPlayer() {
  const vid = els.playerVideo;
  player.currentId = null;          // 先清标记，屏蔽销毁过程中误触发的 error UI
  vid.pause();
  try { vid.currentTime = 0; } catch (e) { /* 未加载元数据时可能抛错，忽略 */ }
  vid.removeAttribute("src");
  vid.load();
}

/** 关闭弹层：销毁播放器 + 解锁滚动 + 焦点归还触发按钮 */
function closePlayer() {
  if (!isModalOpen()) return;
  destroyPlayer();
  els.modal.hidden = true;
  document.body.classList.remove("no-scroll");
  if (player.trigger && document.contains(player.trigger)) player.trigger.focus();
  player.trigger = null;
  updateHash(null);
}

/* 播放器状态事件：spinner / 错误兜底 */
els.playerVideo.addEventListener("loadeddata", () => { els.playerLoading.hidden = true; });
els.playerVideo.addEventListener("canplay", () => { els.playerLoading.hidden = true; });
els.playerVideo.addEventListener("waiting", () => { els.playerLoading.hidden = false; });
els.playerVideo.addEventListener("playing", () => { els.playerLoading.hidden = true; });
els.playerVideo.addEventListener("error", () => {
  if (!player.currentId) return;    // 销毁过程中的误报不显示
  els.playerLoading.hidden = true;
  els.playerError.hidden = false;
});

/** 根据当前筛选结果更新上一个/下一个可用状态 */
function syncNavButtons() {
  const list = getViewList();
  const idx = list.findIndex(v => v.id === player.currentId);
  els.prevBtn.disabled = idx <= 0;
  els.nextBtn.disabled = idx === -1 || idx >= list.length - 1;
}

function stepPlayer(delta) {
  const list = getViewList();
  const idx = list.findIndex(v => v.id === player.currentId);
  const next = list[idx + delta];
  if (next) openPlayer(next.id, player.trigger);
}

/* 弹层关闭途径：遮罩点击 / 关闭按钮 / ESC（见全局键盘监听） */
els.modal.querySelector(".modal-mask").addEventListener("click", closePlayer);
els.modalClose.addEventListener("click", closePlayer);
els.prevBtn.addEventListener("click", () => stepPlayer(-1));
els.nextBtn.addEventListener("click", () => stepPlayer(1));

/** Tab 焦点圈定：让焦点在弹层内循环 */
function trapFocus(e) {
  const focusables = els.modalBox.querySelectorAll(
    'button:not([disabled]), a[href], video, [tabindex]:not([tabindex="-1"])'
  );
  if (!focusables.length) return;
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  const active = document.activeElement;
  const inside = els.modalBox.contains(active);
  if (e.shiftKey && (!inside || active === first)) { last.focus(); e.preventDefault(); }
  else if (!e.shiftKey && (!inside || active === last)) { first.focus(); e.preventDefault(); }
}

/* 全局键盘：ESC 关闭；←/→ 切换视频（焦点在视频控件上时让位给原生快进快退）；Tab 圈定 */
document.addEventListener("keydown", e => {
  if (!isModalOpen()) return;
  if (e.key === "Escape") { e.preventDefault(); closePlayer(); }
  else if (e.key === "ArrowLeft" && document.activeElement !== els.playerVideo) { e.preventDefault(); stepPlayer(-1); }
  else if (e.key === "ArrowRight" && document.activeElement !== els.playerVideo) { e.preventDefault(); stepPlayer(1); }
  else if (e.key === "Tab") { trapFocus(e); }
});

/* ---------- URL hash 深链：#video=<id> ---------- */
function updateHash(id) {
  const hash = id ? "#video=" + encodeURIComponent(id) : "";
  try {
    // file:// 下个别浏览器不支持 history API，失败时降级 location.hash
    history.replaceState(null, "", location.pathname + location.search + hash);
  } catch (e) {
    if (hash) location.hash = hash;
    else if (location.hash) location.hash = "";
  }
}

function openFromHash() {
  const m = location.hash.match(/^#video=([^&]+)/);
  if (!m) return;
  const id = decodeURIComponent(m[1]);
  if (findItem(id)) openPlayer(id, null);
}

/* ---------- 事件绑定（列表是动态生成的，用事件委托） ---------- */

/* 表格：点击播放 / 复制；双击行 / 回车播放 */
els.tableBody.addEventListener("click", e => {
  const tr = e.target.closest("tr[data-id]");
  if (!tr) return;
  if (e.target.closest(".btn-play")) openPlayer(tr.dataset.id, e.target.closest(".btn-play"));
  else if (e.target.closest(".btn-copy")) copyFileName(tr.dataset.id, e.target.closest(".btn-copy"));
});
els.tableBody.addEventListener("dblclick", e => {
  const tr = e.target.closest("tr[data-id]");
  if (tr && !e.target.closest("button")) openPlayer(tr.dataset.id, tr.querySelector(".btn-play"));
});
els.tableBody.addEventListener("keydown", e => {
  const tr = e.target.closest("tr[data-id]");
  if (tr && e.key === "Enter" && !e.target.closest("button")) {
    e.preventDefault();
    openPlayer(tr.dataset.id, tr.querySelector(".btn-play"));
  }
});

/* 工具条：搜索（200ms 防抖）/ 分类 / 排序 / 主题 */
let searchTimer = null;
els.search.addEventListener("input", () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    state.keyword = els.search.value;
    renderAll();
  }, 200);
});
els.category.addEventListener("change", () => {
  state.category = els.category.value;
  renderAll();
});
els.sortSelect.addEventListener("change", () => {
  state.sortKey = els.sortSelect.value;
  state.sortDir = state.sortKey === "title" ? "asc" : "desc";  // 换字段时用合理默认方向
  syncSortUI();
  renderAll();
});
els.sortDirBtn.addEventListener("click", () => {
  state.sortDir = state.sortDir === "asc" ? "desc" : "asc";
  syncSortUI();
  renderAll();
});
document.querySelectorAll("#videoTable thead .th-sort-btn").forEach(btn => {
  btn.addEventListener("click", () => setSort(btn.dataset.sort));
});

els.themeToggle.addEventListener("click", () => {
  const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
  applyTheme(next);
});

/* ---------- 初始化 ---------- */
buildCategoryOptions();
syncSortUI();
renderAll();
openFromHash();   // 支持 #video=<id> 直接打开对应视频
