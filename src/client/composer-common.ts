/**
 * 输入框工具行三个弹层的共用存储与交互辅助（composer-quick /
 * composer-skills / composer-mcp 各自建一份独立实例，互不影响）。
 *
 * 三个弹层原本各自复制了一份等价的模块级"开合存储"（listeners +
 * openState + openToken + anchorRect）、Esc/外部点击关闭逻辑与锚定样式
 * 计算；这里把三种模式收敛成一套：
 *
 *   - `createComposerStore`：开合状态 + 数据修订号 + 视口锚点 + 可选的分
 *     享数据槽（见 setData 说明）；
 *   - `useComposerStore`：订阅存储（useState + 手动订阅，等价于 mini
 *     useSyncExternalStore）；
 *   - `useWorkspaceLabel`：项目作用域跟随当前工作区或面板钉选；
 *   - `useComposerDismiss`：打开期间的 Esc / 点击弹层外部关闭（捕获阶段
 *     只关闭、不拦截该次点击）；
 *   - `useComposerPopStyle`：弹层贴能力工具组向上展开的定位样式（左侧放
 *     不下时自动向右展开；位置靠实测 getBoundingClientRect 修正）。
 *
 * 共享数据槽（setData / isFresh）用来消除"按钮与弹层对同一份列表各拉一次"
 * 的重复 RPC：弹层打开时拉取并写回数据槽，按钮直接读这份数据（数据修订
 * 号 + 工作区都命中时才算新鲜），只有弹层关闭且数据过期时才自行兜底拉取。
 *
 * @module dsh-plugin-capability-panel/client/composer-common
 */

import { useEffect, useLayoutEffect, useState } from "react";
import type { CSSProperties, RefObject } from "react";
import type { CapabilityPanelApi } from "./api.js";

/** 能力工具组的视口坐标（弹层锚点）：右对齐用它，放不下时用 left 向右展开。 */
export interface ComposerAnchor {
  left: number;
  right: number;
  top: number;
}

/** 存储对外快照。 */
export interface ComposerStoreState<T> {
  /** 弹层是否打开。 */
  open: boolean;
  /** 数据修订号：打开弹层、显式刷新时递增，订阅方据此重拉。 */
  token: number;
  /** 打开弹层时能力工具组的视口位置（undefined = 无锚点，退化为 CSS 兜底位）。 */
  anchor: ComposerAnchor | undefined;
  /** 最近一次成功拉取的数据（弹层写入，按钮复用）。 */
  data: T | undefined;
  /** data 对应的修订号（dataToken !== token 表示过期）。 */
  dataToken: number;
  /** data 对应的工作区标签（跨工作区切换时数据不作数）。 */
  dataWorkspace: string | undefined;
}

/** 存储实例（每个弹层模块建一份）。 */
export interface ComposerStoreApi<T = unknown> {
  getState(): ComposerStoreState<T>;
  /** 切换（或显式设置）弹层开合；打开时 bump token 触发订阅方重拉。 */
  setOpen(open?: boolean): void;
  /** 记录能力工具组的视口位置（在打开弹层前调用）。 */
  setAnchor(rect: ComposerAnchor): void;
  /** 数据已变化（写配置等）：bump token，让按钮与弹层立即重拉。 */
  refresh(): void;
  /** 写入一份与当前修订号绑定的数据（供其它订阅方复用，如按钮读弹层的列表）。 */
  setData(workspace: string, data: T): void;
  /** 数据槽是否对应当前修订号与工作区（新鲜才可直接消费）。 */
  isFresh(workspace: string): boolean;
  subscribe(listener: () => void): () => void;
}

/** 建一份独立的开合存储。 */
export function createComposerStore<T = unknown>(): ComposerStoreApi<T> {
  const listeners = new Set<() => void>();
  let open = false;
  let token = 0;
  let anchor: ComposerAnchor | undefined;
  let data: T | undefined;
  let dataToken = -1;
  let dataWorkspace: string | undefined;

  function emit(): void {
    for (const listener of [...listeners]) {
      try {
        listener();
      } catch {
        /* 单个监听器的失败不能影响其它监听器 */
      }
    }
  }

  return {
    getState: () => ({ open, token, anchor, data, dataToken, dataWorkspace }),
    setOpen(next) {
      const value = next ?? !open;
      if (value === open) return;
      open = value;
      if (value) token += 1;
      emit();
    },
    setAnchor(rect) {
      anchor = { left: rect.left, right: rect.right, top: rect.top };
    },
    refresh() {
      token += 1;
      emit();
    },
    setData(workspace, value) {
      data = value;
      dataToken = token;
      dataWorkspace = workspace;
      emit();
    },
    isFresh(workspace) {
      return data !== undefined && dataToken === token && dataWorkspace === workspace;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

/** 订阅开合存储（useState + 手动订阅，等价于 mini useSyncExternalStore）。 */
export function useComposerStore<T>(store: ComposerStoreApi<T>): ComposerStoreState<T> {
  const [, force] = useState(0);
  useEffect(() => store.subscribe(() => force((n) => n + 1)), [store]);
  return store.getState();
}

/**
 * 项目作用域（.agents/skills、.mcp.json 等）跟随当前工作区或面板里的钉选：
 * 订阅工作区变化并触发重渲染（数据源是 SnapshotStore，本身不具备响应性）。
 */
export function useWorkspaceLabel(api: CapabilityPanelApi): string {
  const [workspace, setWorkspace] = useState<string>(() => api.workspaceLabel());
  useEffect(() => api.subscribeWorkspace(() => setWorkspace(api.workspaceLabel())), [api]);
  return workspace;
}

/**
 * 打开期间的关闭交互：
 *   - Esc 关闭弹层；
 *   - 点击弹层外部关闭：捕获阶段的 pointerdown 只关弹层、不拦截事件
 *     （不用全屏遮罩，该次点击照常落到目标元素上）。落在弹层内部或本触发
 *     按钮上的点击不处理——按钮自身的 onClick 负责开合切换；点其它按钮
 *     （如 MCP 按钮）时本弹层照常关闭且该次点击立即生效。
 */
export function useComposerDismiss<T>(store: ComposerStoreApi<T>, open: boolean, popRef: { current: HTMLElement | null }, ownButtonClass: string): void {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") store.setOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (popRef.current?.contains(target) === true) return;
      if (target instanceof Element && target.closest(ownButtonClass) !== null) return;
      store.setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown, true);
    };
  }, [open, store, popRef, ownButtonClass]);
}

/**
 * 弹层定位的**基准**样式（不含最终位移，见 useComposerPopStyle）。
 *
 * 为什么要有"基准 + 实测位移"两段式：弹层是 `position: fixed`，但宿主在
 * 输入框外层有 transform 祖先，fixed 的包含块因此不是视口而是那个祖先——
 * 直接按 `window.innerWidth/innerHeight` 算出来的 left/bottom 会整体偏移
 * （实测偏 ~200px），且偏移量随宿主布局变化，写死修正值不可靠。
 *
 * 所以这里只给一个稳定的基准位（相对包含块左上/下），真正的位置由
 * `useComposerPopStyle` 在布局阶段用 `getBoundingClientRect()` 实测后，以
 * transform 位移补正到目标视口坐标。transform 位移与 getBoundingClientRect
 * 在同一套视口坐标系里，因此与包含块是谁无关。
 */
export function composerPopBaseStyle(anchor: ComposerAnchor | undefined, width = 280): CSSProperties | undefined {
  if (anchor === undefined) return undefined;
  const margin = 8;
  const vw = window.innerWidth;
  const w = Math.min(width, Math.max(200, vw - margin * 2));
  return {
    position: "fixed",
    left: 0,
    right: "auto",
    bottom: 0,
    width: w,
    maxHeight: Math.max(120, Math.min(320, anchor.top - 12)),
  };
}

/**
 * 弹层定位（实测修正版）：返回基准样式 + 实测得到的 transform 位移。
 *
 * 目标位置（视口坐标）：
 *   - 水平：默认右对齐（右缘贴锚点右缘）；但左缘**不得越过锚点左缘**——
 *     左侧放不下就整体右移到锚点左缘（等价于"往右展开"，不会钻进左侧栏
 *     底下；侧栏在更高层叠上下文里，抬 z-index 也盖不回来）。向右展开后
 *     右缘若溢出视口则退回右对齐，最后钳进视口（左右各留 8px）。
 *   - 垂直：底边贴锚点上方 4px 向上展开；上下越界时往回收。
 *
 * 为什么需要实测：弹层是 `position: fixed`，但宿主在输入框外层有 transform
 * 祖先，fixed 的包含块因此不是视口而是那个祖先——直接按 window 尺寸算出的
 * left/bottom 会整体偏移（实测偏 ~200px），且偏移量随宿主布局变化，写死
 * 修正值不可靠。`getBoundingClientRect()` 与 transform 位移同属一套视口坐标
 * 系，所以"先按视口算出目标位、再量出实际偏差、用 transform 补差"与包含块
 * 是谁无关。
 *
 * 无锚点返回 undefined，由 CSS 类兜底。
 */
export function useComposerPopStyle(popRef: RefObject<HTMLElement | null>, anchor: ComposerAnchor | undefined, width = 280): CSSProperties | undefined {
  const [shift, setShift] = useState<{ x: number; y: number } | undefined>(undefined);

  useLayoutEffect(() => {
    const pop = popRef.current;
    if (pop === null || anchor === undefined) {
      setShift(undefined);
      return;
    }

    /**
     * 实测一次并算出最终位移。
     *
     * 做法：先摘掉 transform 量出弹层的基准位置（基准样式把 left/bottom 固定
     * 在 0，所以基准位置与视口无关），再按目标视口坐标反推需要的 translate。
     * 全程不用 hit-test：宿主侧栏的毛玻璃层带 pointer-events:none，
     * elementFromPoint / elementsFromPoint 都探不到它，靠命中测试判断"是否
     * 被遮挡"并不可靠，几何计算才是确定的。
     */
    const measure = (): { x: number; y: number } | undefined => {
      const previous = pop.style.transform;
      pop.style.transform = "none";
      const base = pop.getBoundingClientRect();
      pop.style.transform = previous;
      if (base.width === 0 || base.height === 0) return undefined;

      const margin = 8;
      const vw = window.innerWidth;
      const vh = window.innerHeight;

      // 水平：默认右对齐（弹层右缘贴锚点右缘）；但左缘**不得越过锚点左缘**。
      // 锚点（能力工具组）位于输入框内、天然在左侧栏右侧，因此"左侧放不下
      // 就退到锚点左缘"等价于"整块往右展开"，不会再钻到侧栏底下。
      const rightAligned = anchor.right - base.width;
      let targetLeft = Math.max(rightAligned, anchor.left);
      // 向右展开后若右缘溢出视口，则尽量右对齐（放不下时才左移），最后钳进视口。
      if (targetLeft + base.width > vw - margin) targetLeft = Math.max(margin, Math.min(rightAligned, vw - base.width - margin));
      targetLeft = Math.min(Math.max(targetLeft, margin), Math.max(margin, vw - base.width - margin));

      // 垂直：底边贴锚点上方 4px 向上展开；上下越界时往回收。
      let targetBottom = anchor.top - 4;
      if (targetBottom - base.height < margin) targetBottom = base.height + margin;
      if (targetBottom > vh - margin) targetBottom = vh - margin;

      return { x: targetLeft - base.left, y: targetBottom - base.bottom };
    };

    const place = (): void => {
      const next = measure();
      if (next !== undefined) setShift(next);
    };

    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [popRef, anchor, width]);

  const base = composerPopBaseStyle(anchor, width);
  if (base === undefined || shift === undefined) return base;
  return { ...base, transform: `translate(${shift.x}px, ${shift.y}px)` };
}

/**
 * 草稿编辑器的元素类型：DSH 0.2 的 composer 是 `textarea`，0.3 起换成了
 * `contenteditable` 富文本节点（没有 textarea 了）。两个形态都要支持，
 * 否则"插入后把焦点还给输入框"在 0.3 上会静默失效。
 */
export type ComposerEditor = HTMLTextAreaElement | HTMLElement;

/**
 * 从弹层自身向上逐级找 composer 的草稿编辑器：弹层锚点挂在 InputBar 子树
 * 内，第一个包含编辑器（textarea 或 contenteditable）的祖先即 composer
 * 卡片。相对自身元素的作用域查询（只按标签名/属性，不依赖宿主类名），
 * 比全局选择器稳健。
 */
export function findComposerEditor(from: Element | null | undefined): ComposerEditor | undefined {
  let node: Element | null = from?.parentElement ?? null;
  while (node !== null) {
    const textarea = node.querySelector("textarea");
    if (textarea instanceof HTMLTextAreaElement) return textarea;
    const editable = node.querySelector('[contenteditable]:not([contenteditable="false"])');
    if (editable instanceof HTMLElement) return editable;
    node = node.parentElement;
  }
  return undefined;
}

/** 聚焦草稿编辑器并把光标移到草稿末尾（textarea 与 contenteditable 两种形态都覆盖）。 */
export function focusComposerEditor(editor: ComposerEditor | undefined): void {
  if (editor === undefined) return;
  editor.focus();
  if (editor instanceof HTMLTextAreaElement) {
    const end = editor.value.length;
    editor.setSelectionRange(end, end);
    return;
  }
  const selection = window.getSelection();
  if (selection === null) return;
  const range = document.createRange();
  range.selectNodeContents(editor);
  range.collapse(false);
  selection.removeAllRanges();
  selection.addRange(range);
}

/**
 * 从存储快照取"当前修订号 + 当前工作区"对应的数据（过期返回 undefined）。
 * 供按钮侧消费弹层拉取的结果，避免两棵树各拉一次同一份列表：
 * 快照来自 `useComposerStore`（存储每次变更都会触发重渲染），这里做纯派生即可。
 */
export function useComposerData<T>(state: ComposerStoreState<T>, workspace: string): T | undefined {
  return state.dataToken === state.token && state.dataWorkspace === workspace ? state.data : undefined;
}
