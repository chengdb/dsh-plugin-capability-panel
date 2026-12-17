/**
 * MCP 域在客户端面板与输入框快捷弹层之间共用的挂载状态模型。
 *
 * mcp-panel.tsx 与 composer-mcp.tsx 原本各复制了一份：
 *   - `MountInfo` 类型与 `MOUNT_LABEL` 文案（仅冲突文案差一小截）；
 *   - 把多个 session 的挂载状态按 server.key 聚合、取"最差"状态的循环
 *     （conflict > failed > mounted）。
 * 这里收敛成一份，两处加载逻辑共用同一口径，避免将来改语义时漏改一处。
 *
 * @module dsh-plugin-capability-panel/client/mcp-common
 */
import type { ClientMcpStatus, ClientMcpTools } from "./api.js";
/** 面板内聚的挂载状态（脱去 session 维度，按 key 聚合最差状态）。
 *  同名 serverName 被占用（宿主常驻条目或先挂的实例）在 loader 已按
 *  挂载成功计——占用者向所有会话提供同一份工具，对用户就是可用。 */
export type MountInfo = {
    state: "mounted" | "failed";
    error?: string;
};
/** 挂载状态的展示文案（详情卡"状态"字段与弹层行 tooltip 共用）。 */
export declare const MOUNT_LABEL: Record<MountInfo["state"], string>;
/**
 * 聚合多个 session 的挂载状态：同名 server（不同 session）——
 * **任一 session 已挂载即视为"已挂载"**；没有任何 session 挂载成功时
 * 才取失败状态（failed > mounted），数字越大代表越需要关注。
 *
 * 同名 serverName 被占用（宿主常驻条目、先挂载的实例）在 loader 已按
 * 挂载成功计——占用者向所有会话提供同一份工具，对用户就是可用，不产生
 * 任何警示文案；这里聚合的是纯粹的挂载成败。
 *
 * @param statuses 各 session 的挂载状态视图（来自 api.mcp.status()）
 * @returns server.key → 聚合后的状态
 */
export declare function aggregateMounts(statuses: readonly ClientMcpStatus[]): Record<string, MountInfo>;
/** 探测失败阶段的展示文案（面板详情卡与 composer 弹层共用）。 */
export declare const PROBE_STAGE_LABEL: Record<Exclude<ClientMcpTools, {
    ok: true;
}>["stage"], string>;
/** 探测视图的渲染状态机：idle（未探测）/ loading / 成功 / 失败。 */
export type ProbeView = {
    phase: "idle";
} | {
    phase: "loading";
} | {
    phase: "ok";
    serverInfo?: {
        name: string;
        version: string;
    };
    toolNames: string[];
    truncated: boolean;
    durationMs: number;
} | {
    phase: "fail";
    stage: Exclude<ClientMcpTools, {
        ok: true;
    }>["stage"];
    message: string;
    durationMs: number;
};
