import { invoke } from "@tauri-apps/api/core";
import type { ExplorerState } from "../types";
import { log } from "./logger";

/**
 * 资源管理器状态存储服务
 * 负责保存和加载资源管理器的展开状态、选中项和滚动位置
 */
export class ExplorerStateStore {
  /**
   * 加载资源管理器状态
   *
   * @param workspaceRoot - 工作区根目录路径
   * @returns Promise<ExplorerState | null> - 加载的状态，如果不存在则返回 null
   */
  async load(workspaceRoot: string): Promise<ExplorerState | null> {
    try {
      const state = await invoke<ExplorerState | null>("load_explorer_state", {
        workspaceRoot,
      });

      if (state) {
        log.info("ExplorerStateStore", "加载资源管理器状态成功", {
          expandedCount: state.expandedPaths.length,
          selectedPath: state.selectedPath,
          scrollTop: state.scrollTop,
        });
      } else {
        log.info("ExplorerStateStore", "首次打开工作区，无状态文件");
      }

      return state;
    } catch (error) {
      log.error("ExplorerStateStore", "加载资源管理器状态失败", error);
      // 返回 null 而不是抛出异常，允许应用正常启动
      return null;
    }
  }

  /**
   * 保存资源管理器状态
   *
   * @param state - 要保存的状态
   * @returns Promise<boolean> - 是否保存成功
   */
  async save(state: ExplorerState): Promise<boolean> {
    try {
      await invoke("save_explorer_state", { state });

      log.info("ExplorerStateStore", "保存资源管理器状态成功", {
        expandedCount: state.expandedPaths.length,
        selectedPath: state.selectedPath,
        scrollTop: state.scrollTop,
      });

      return true;
    } catch (error) {
      log.error("ExplorerStateStore", "保存资源管理器状态失败", error);
      return false;
    }
  }
}
