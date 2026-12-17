/**
 * MCP 管理服务（挂载为 `ctx.capabilityPanel.mcp`）：对项目/全局 MCP 配置
 * 文件的 CRUD，叠加 loader 报告的实时挂载状态。
 *
 * 每次成功写入都会触发一次针对性的 loader reload，让改动无需重启即可在
 * 存活 session 中生效（项目写入只重挂该项目根的 session；全局写入重挂全部）。
 * 重挂为 fire-and-forget：写操作在落盘后立即返回，重挂由 loader 的会话级
 * 串行队列在后台完成（reload 内部 allSettled，不会产生未处理的 rejection）。
 *
 * @module dsh-plugin-capability-panel/mcp/manager
 */
import type { OverridesManager } from "../overrides/manager.js";
import type { ImportsManager } from "../imports/manager.js";
import type { McpListResult, McpScope, McpServerEntry, McpStatusView, McpToolsResult } from "./types.js";
import type { McpLoader } from "./loader.js";
/** 管理服务的构造依赖。 */
export interface McpManagerDeps {
    dshHome?: string;
    agentsHome?: string;
    /**
     * 探测宿主懒工厂（index.ts 接线）：返回宿主 dsh-mcp-client 的
     * `McpClientHost` 实例（探测不注册工具、不占 serverName）。缺省或工厂
     * reject 时 tools() 报 unavailable，不抛异常。
     */
    probeHost?: () => Promise<any>;
}
/** 一次写操作的最小入参（scope + 目标文件定位）。 */
export interface McpWriteInput {
    scope: McpScope;
    /** 项目作用域必填：工作区目录。 */
    cwd?: string;
    key: string;
}
/** upsert 的入参：在 McpWriteInput 之上多一个完整条目。 */
export interface McpUpsertInput extends McpWriteInput {
    entry: McpServerEntry;
}
/** 写操作的结果：成功或带错误信息列表。 */
export type McpOpResult = {
    ok: true;
} | {
    ok: false;
    errors: string[];
};
/** 创建管理服务；loader 由 index.ts 注入（自动挂载与状态共用同一实例）。 */
export declare function createMcpManager(deps: McpManagerDeps, loader: McpLoader, overrides?: OverridesManager, imports?: ImportsManager): {
    list: (cwd?: string) => Promise<McpListResult>;
    upsert: (input: McpUpsertInput) => Promise<McpOpResult>;
    upsertMany: (input: {
        scope: McpScope;
        cwd?: string;
        entries: Array<{
            key: string;
            entry: McpServerEntry;
        }>;
    }) => Promise<Array<McpOpResult & {
        key: string;
    }>>;
    remove: (input: McpWriteInput) => Promise<McpOpResult>;
    setEnabled: (input: McpWriteInput & {
        enabled: boolean;
    }) => Promise<McpOpResult>;
    importToProject: (input: {
        cwd?: string;
        key: string;
        overwrite?: boolean;
    }) => Promise<McpOpResult & {
        existed?: boolean;
    }>;
    status: (cwd?: string) => McpStatusView[];
    tools: (input: McpWriteInput) => Promise<McpToolsResult>;
    reconnect: (input: McpWriteInput) => Promise<McpOpResult>;
};
/** 管理服务的完整类型（构造函数的返回值）。 */
export type McpManager = ReturnType<typeof createMcpManager>;
