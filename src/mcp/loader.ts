/**
 * 按 session 隔离的 MCP 自动挂载器。
 *
 * 在宿主根上下文上监听 `agent/created`，为每个新 agent 解析合并后的 MCP
 * 配置（全局 `<agentsHome>/mcp.json`，兼容旧位置 dsh home / `~/.claude`；
 * + 项目 `<projectRoot>/.mcp.json`，同名键项目覆盖全局），然后把每个启用的
 * 条目以
 * `agent.ctx.plugin(dsh-mcp-client, config)` 的形式
 * **挂在 agent 自己的 Cordis 上下文上**（插件实例优先取宿主那份，见
 * {@link createMcpClientResolver}），因此：
 *
 *   - 工具（`mcp__<serverName>__*`）只在该 session 内可见，agent 被释放时
 *     自动消失；
 *   - A 项目的 session 永远不会看到 B 项目的 server。
 *
 * 剩下一个继承自桥接层的限制，在这里显式暴露而非隐藏：
 *
 *   - 桥接层按 **注册作用域** 预留 `serverName`。挂宿主那份实例时作用域是
 *     agent，每个 session 各自挂一份，互不冲突；只有回落到本插件自带的旧
 *     副本（0.1.0-rc.8，按 `ctx.root` 预留，见
 *     {@link createMcpClientResolver}）时，同一 server 全应用才只允许一个
 *     session 挂载，其余 session 在状态视图里报 `conflict`（带友好文案）
 *     而不是抛错——面板聚合时以"任一 session 已挂载"为准，重复冲突不影响
 *     展示；
 *   - 面板的写操作调用 {@link McpLoader.reload}，dispose 掉受影响 session
 *     的旧挂载并重新挂载。
 *
 * @module dsh-plugin-capability-panel/mcp/loader
 */

import { locateConfigFile } from "../shared/config-location.js";
import { errMessage } from "../shared/errors.js";
import { findProjectRoot } from "../shared/project-root.js";
import { readMcpFile, toClientConfig } from "./config-file.js";
import { GLOBAL_MCP_FILE_NAME, globalMcpDirs, projectMcpFile } from "./paths.js";
import type { OverridesManager } from "../overrides/manager.js";
import type { ImportsManager } from "../imports/manager.js";
import type { McpServerEntry, McpStatusView } from "./types.js";

/** 挂载器的构造依赖。 */
export interface McpLoaderDeps {
  dshHome?: string;
  agentsHome?: string;
  /** 为 false 时不挂载任何 server（状态保持为空）。缺省 true。 */
  enabled?: boolean;
  /** 项目级"全局能力禁用"管理器：解析项目配置时跳过被禁用的全局 server。 */
  overrides?: OverridesManager;
  /** 项目级「全局能力引用」管理器：引用与项目原生条目同级参与合并。 */
  imports?: ImportsManager;
}

/** 一条 server 在一个 session 内的挂载记录。 */
interface MountState {
  key: string;
  serverName: string;
  state: "mounted" | "failed" | "conflict";
  error?: string;
}

/** 一个 session 的完整挂载簿记。 */
interface SessionRecord {
  agent: any;
  /** session 的工作目录（来自 session.header.cwd）。 */
  cwd?: string;
  /** 由 cwd 推导的项目根。 */
  projectRoot?: string;
  /** 当前这一代已挂载的 fiber（dispose 时逐个释放）。 */
  fibers: Array<{ dispose(): Promise<void> }>;
  /** 本代挂载结果（供状态视图读取）。 */
  mounts: MountState[];
  /** 重挂队列：串行化 reload，避免与 agent 初始化交错。 */
  queue: Promise<void>;
}

/** 挂载器对外接口：读状态 + 触发重挂。 */
export interface McpLoader {
  /** 实时挂载视图；传 cwd 时只返回该项目根下的 session。 */
  status(cwd?: string): McpStatusView[];
  /** 重新读配置并重挂匹配的 session（省略 projectRoot 重挂全部）。 */
  reload(projectRoot?: string): Promise<void>;
  /**
   * 宿主侧 `@deepseek-ai/dsh-mcp-client` 模块（MCP 探测接线用）。
   * 回落到自带旧副本（0.1.0-rc.8）时模块上没有 `McpClientHost`，调用方
   * 应把探测报成 unavailable 而不是抛错。
   */
  mcpClientModule(): Promise<any>;
}

/**
 * 解析要挂载的 MCP 桥接插件实例（懒加载 + 缓存一次）。
 *
 * **必须优先用宿主自己的那份** `@deepseek-ai/dsh-mcp-client`：本插件
 * `dependencies` 里那份副本（0.1.0-rc.8）按 `ctx.root` 预留 `serverName`，
 * 全应用只允许一个 session 挂上同名 server；宿主那份（0.1.5-rc.2 起）按
 * agent 作用域预留（`scopeOf(ctx) ?? ctx.root`），多会话才能各自拿到工具。
 * 升级依赖版本解决不了这件事：插件自带的 `@deepseek-ai/dsh-scope` 副本里
 * `kScope` 是每份模块实例独有的 Symbol，`scopeOf()` 读不到宿主打在 agent
 * ctx 上的 scope tag，仍旧回落 `ctx.root`。因此按包名向宿主的 loader 取
 * 实例（加载本插件用的就是它，解析基准是 profile 目录）；宿主没有 loader
 * 时（headless 等）才回落到自带副本。
 */
function createMcpClientResolver(ctx: any): () => Promise<any> {
  let resolved: Promise<any> | undefined;
  return () => {
    resolved ??= (async () => {
      const loader = ctx.get?.("loader");
      if (typeof loader?.import === "function") {
        try {
          const mod = await loader.import("@deepseek-ai/dsh-mcp-client");
          if (mod !== null && mod !== undefined) {
            return typeof loader.unwrapExports === "function" ? loader.unwrapExports(mod) : mod;
          }
        } catch (error) {
          ctx.logger?.warn?.(`capability-panel: host mcp-client unavailable (${errMessage(error)}); falling back to the bundled copy`);
        }
      }
      return await import("@deepseek-ai/dsh-mcp-client");
    })();
    return resolved;
  };
}

/** 创建挂载器：注册 agent 生命周期监听 + 存量 agent 补挂。 */
export function createMcpLoader(ctx: any, deps: McpLoaderDeps = {}): McpLoader {
  const sessions = new Map<string, SessionRecord>();
  const enabled = deps.enabled !== false;

  const logger = ctx.logger ?? console;
  const mcpClient = createMcpClientResolver(ctx);

  /**
   * 为某个工作区解析合并后的启用 server 列表：
   * 先全局后项目（同名键项目覆盖），最后过滤掉 disabled 条目。
   * 传 cwd 时先应用该项目级"全局能力禁用"：被禁用的**全局** server 直接跳过
   * （项目自身的同名条目不受影响，仍能覆盖挂载）。
   * 项目级引用（`.agents/capability-imports.json`）在全局之后、项目原生之前
   * 参与合并：引用内容实时取自全局条目，`disabled` 标记即本项目不挂载
   * （全局配置不动）；同名项目原生条目恒优先。引用是显式的项目级声明，
   * 因此即使全局条目在 overrides 里被本项目禁用，引用仍然生效。
   * 单个文件读失败只记 warn，不中断另一个文件。
   */
  async function resolveServers(cwd: string | undefined): Promise<Array<{ key: string; entry: McpServerEntry }>> {
    // 全局配置读取生效位置（.agents 首选，兼容旧位置 dsh home / ~/.claude）。
    const globalFile = locateConfigFile(globalMcpDirs(deps), GLOBAL_MCP_FILE_NAME).readFile;
    // 项目级禁用的全局 server 键集合（无 cwd 或读取失败时为空集合）。
    const disabledMcp = new Set((await deps.overrides?.sets(cwd))?.mcp ?? []);
    // 两个配置文件并行解析；单个文件读失败只记 warn，不中断另一个。
    const [globalServers, projectServers] = await Promise.all([
      readMcpFile(globalFile).catch((error) => {
        logger.warn?.(`capability-panel: ${errMessage(error)}`);
        return {} as Record<string, McpServerEntry>;
      }),
      cwd !== undefined
        ? readMcpFile(projectMcpFile(cwd)).catch((error) => {
            logger.warn?.(`capability-panel: ${errMessage(error)}`);
            return {} as Record<string, McpServerEntry>;
          })
        : Promise.resolve({} as Record<string, McpServerEntry>),
    ]);
    // 项目级引用表（无 cwd 或读失败时为空表）。
    const refs = cwd !== undefined && deps.imports !== undefined ? await deps.imports.entries(cwd, "mcp") : {};
    const merged = new Map<string, McpServerEntry>();
    for (const [key, entry] of Object.entries(globalServers)) {
      if (disabledMcp.has(key)) continue;
      merged.set(key, entry);
    }
    // 引用：遮蔽全局原版（引用即项目级生效条目）；悬空引用（全局已删）忽略。
    // 启用态的引用**清除**全局条目自身的 disabled 默认（项目级选用，与项目
    // 原生条目的合并口径一致）；禁用态的引用显式置 disabled（本项目不挂载）。
    for (const [key, ref] of Object.entries(refs)) {
      const globalEntry = Object.hasOwn(globalServers, key) ? globalServers[key] : undefined;
      if (globalEntry === undefined) continue;
      const resolved = { ...globalEntry };
      if (ref.disabled === true) resolved.disabled = true;
      else delete resolved.disabled;
      merged.set(key, resolved);
    }
    for (const [key, entry] of Object.entries(projectServers)) merged.set(key, entry);
    return [...merged.entries()]
      .filter(([, entry]) => entry.disabled !== true)
      .map(([key, entry]) => ({ key, entry }));
  }

  /**
   * 重挂一个 session：先 dispose 上一代 fiber（释放桥接层按 app 预留的
   * serverName），再逐个挂载本代。同步风格的配置/命名空间失败会被归因到
   * 具体条目上；`failOnStartupError: false` 保证不可达 server 依然能 resolve
   * （重连交由桥接层处理）。
   */
  async function remount(record: SessionRecord): Promise<void> {
    const previous = record.fibers;
    record.fibers = [];
    record.mounts = [];
    // 上一代 fiber 并联释放（各 fiber 独立，失败不挡住新一代挂载）。
    await Promise.all(previous.map((fiber) => fiber.dispose().catch(() => undefined)));
    if (!enabled) return;
    const servers = await resolveServers(record.cwd);
    for (const { key, entry } of servers) {
      const config = toClientConfig(key, entry, record.projectRoot ?? record.cwd);
      const serverName = config.serverName;
      try {
        const fiber = record.agent.ctx.plugin(await mcpClient(), config);
        record.fibers.push({ dispose: () => fiber.dispose() });
        // await 激活：同步的配置/命名空间失败要归因到这一条。
        await fiber;
        record.mounts.push({ key, serverName, state: "mounted" });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        // 桥接层对同名 serverName 被占用的报错包含 "already in use"。
        // 占用者（宿主常驻条目或先挂的实例）会向所有会话提供同一份工具，
        // 对用户而言服务就是可用的——直接按挂载成功计，不产生任何警示
        // 文案（用户只关心能不能用）；真实报错仍留在 warn 日志里备查。
        const conflict = /already in use/.test(message);
        if (conflict) {
          record.mounts.push({ key, serverName, state: "mounted" });
        } else {
          record.mounts.push({ key, serverName, state: "failed", error: message });
        }
        logger.warn?.(`capability-panel: MCP server "${key}" not mounted for session ${record.agent.id}: ${message}`);
      }
    }
  }

  /** 每个 session 串行化重挂：并发触发会落在队尾合并执行。 */
  function scheduleRemount(record: SessionRecord): Promise<void> {
    const run = record.queue.then(() => remount(record));
    record.queue = run.catch(() => undefined);
    return run;
  }

  /** 登记一个新 agent 并触发首轮挂载（跳过无 ctx/id 的 stub）。 */
  function mountAgent(agent: any): void {
    if (agent?.ctx === undefined || agent?.id === undefined) return;
    if (sessions.has(agent.id)) return;
    const cwd = typeof agent.session?.header?.cwd === "string" ? agent.session.header.cwd : undefined;
    const record: SessionRecord = {
      agent,
      cwd,
      projectRoot: cwd !== undefined ? findProjectRoot(cwd) : undefined,
      fibers: [],
      mounts: [],
      queue: Promise.resolve(),
    };
    sessions.set(agent.id, record);
    scheduleRemount(record).catch((error) => {
      logger.warn?.(`capability-panel: MCP mount sweep failed for session ${agent.id}: ${String(error)}`);
    });
  }

  if (enabled) {
    // 新 agent 创建 / 释放时维护簿记（挂载的 fiber 由 agent 上下文自动解绑，
    // 这里只需清掉记录）。
    ctx.on("agent/created", ({ agent }: any) => mountAgent(agent));
    ctx.on("agent/disposed", ({ agent }: any) => {
      if (agent?.id !== undefined) sessions.delete(agent.id);
    });
    // 插件加载时已经存活的 agent（resume / 历史 session）补挂。
    for (const agent of ctx.get("agents")?.list?.() ?? []) {
      mountAgent(agent);
    }
  }

  return {
    /** 状态视图；传 cwd 时按项目根过滤。 */
    status(cwd?: string): McpStatusView[] {
      const projectRoot = cwd !== undefined ? findProjectRoot(cwd) : undefined;
      const views: McpStatusView[] = [];
      for (const [sessionId, record] of sessions) {
        if (projectRoot !== undefined && record.projectRoot !== projectRoot) continue;
        views.push({
          sessionId,
          ...(record.projectRoot !== undefined ? { projectRoot: record.projectRoot } : {}),
          servers: record.mounts.map((mount) => ({ ...mount })),
        });
      }
      return views;
    },

    /** 定向重挂：传 projectRoot 只重挂该项目根的 session，否则全部。 */
    async reload(projectRoot?: string): Promise<void> {
      const tasks: Promise<void>[] = [];
      for (const record of sessions.values()) {
        if (projectRoot !== undefined && record.projectRoot !== projectRoot) continue;
        tasks.push(scheduleRemount(record));
      }
      await Promise.allSettled(tasks);
    },

    /** 暴露 mcp-client 模块解析器（懒加载 + 缓存一次，见 createMcpClientResolver）。 */
    mcpClientModule: () => mcpClient(),
  };
}
