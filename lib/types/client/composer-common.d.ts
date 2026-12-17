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
export declare function createComposerStore<T = unknown>(): ComposerStoreApi<T>;
/** 订阅开合存储（useState + 手动订阅，等价于 mini useSyncExternalStore）。 */
export declare function useComposerStore<T>(store: ComposerStoreApi<T>): ComposerStoreState<T>;
/**
 * 项目作用域（.agents/skills、.mcp.json 等）跟随当前工作区或面板里的钉选：
 * 订阅工作区变化并触发重渲染（数据源是 SnapshotStore，本身不具备响应性）。
 */
export declare function useWorkspaceLabel(api: CapabilityPanelApi): string;
/**
 * 打开期间的关闭交互：
 *   - Esc 关闭弹层；
 *   - 点击弹层外部关闭：捕获阶段的 pointerdown 只关弹层、不拦截事件
 *     （不用全屏遮罩，该次点击照常落到目标元素上）。落在弹层内部或本触发
 *     按钮上的点击不处理——按钮自身的 onClick 负责开合切换；点其它按钮
 *     （如 MCP 按钮）时本弹层照常关闭且该次点击立即生效。
 */
export declare function useComposerDismiss<T>(store: ComposerStoreApi<T>, open: boolean, popRef: {
    current: HTMLElement | null;
}, ownButtonClass: string): void;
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
export declare function composerPopBaseStyle(anchor: ComposerAnchor | undefined, width?: number): CSSProperties | undefined;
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
export declare function useComposerPopStyle(popRef: RefObject<HTMLElement | null>, anchor: ComposerAnchor | undefined, width?: number): CSSProperties | undefined;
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
export declare function findComposerEditor(from: Element | null | undefined): ComposerEditor | undefined;
/** 聚焦草稿编辑器并把光标移到草稿末尾（textarea 与 contenteditable 两种形态都覆盖）。 */
export declare function focusComposerEditor(editor: ComposerEditor | undefined): void;
/**
 * 从存储快照取"当前修订号 + 当前工作区"对应的数据（过期返回 undefined）。
 * 供按钮侧消费弹层拉取的结果，避免两棵树各拉一次同一份列表：
 * 快照来自 `useComposerStore`（存储每次变更都会触发重渲染），这里做纯派生即可。
 */
export declare function useComposerData<T>(state: ComposerStoreState<T>, workspace: string): T | undefined;
