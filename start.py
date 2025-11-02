#!/usr/bin/env python3
"""
XDoc-Typora2 开发和部署管理脚本
一键启动开发服务器或构建应用
"""

import os
import sys
import subprocess
import signal
import shutil
import platform
from pathlib import Path


# ANSI 颜色代码
class Colors:
    HEADER = '\033[95m'
    BLUE = '\033[94m'
    CYAN = '\033[96m'
    GREEN = '\033[92m'
    YELLOW = '\033[93m'
    RED = '\033[91m'
    END = '\033[0m'
    BOLD = '\033[1m'


def print_header(text):
    """打印标题"""
    print(f"\n{Colors.BOLD}{Colors.CYAN}{'=' * 60}{Colors.END}")
    print(f"{Colors.BOLD}{Colors.CYAN}{text:^60}{Colors.END}")
    print(f"{Colors.BOLD}{Colors.CYAN}{'=' * 60}{Colors.END}\n")


def print_success(text):
    """打印成功信息"""
    print(f"{Colors.GREEN}✓ {text}{Colors.END}")


def print_error(text):
    """打印错误信息"""
    print(f"{Colors.RED}✗ {text}{Colors.END}")


def print_warning(text):
    """打印警告信息"""
    print(f"{Colors.YELLOW}⚠ {text}{Colors.END}")


def print_info(text):
    """打印信息"""
    print(f"{Colors.BLUE}ℹ {text}{Colors.END}")


def get_port_process(port=1420):
    """获取占用指定端口的进程 ID"""
    try:
        if platform.system() == "Windows":
            # Windows: netstat -ano | findstr :PORT
            result = subprocess.run(
                ['netstat', '-ano'],
                capture_output=True,
                text=True
            )
            for line in result.stdout.split('\n'):
                if f':{port}' in line and 'LISTENING' in line:
                    parts = line.split()
                    return parts[-1]
        else:
            # macOS/Linux: lsof -ti:PORT
            result = subprocess.run(
                ['lsof', '-ti', f':{port}'],
                capture_output=True,
                text=True
            )
            if result.returncode == 0 and result.stdout.strip():
                return result.stdout.strip()
    except Exception as e:
        print_error(f"检查端口时出错: {e}")
    return None


def kill_port_process(port=1420):
    """结束占用指定端口的进程"""
    pid = get_port_process(port)
    if pid:
        try:
            print_info(f"发现端口 {port} 被进程 {pid} 占用")
            if platform.system() == "Windows":
                subprocess.run(['taskkill', '/F', '/PID', pid], check=True)
            else:
                os.kill(int(pid), signal.SIGKILL)
            print_success(f"已结束进程 {pid}")
            return True
        except Exception as e:
            print_error(f"结束进程失败: {e}")
            return False
    else:
        print_success(f"端口 {port} 未被占用")
        return True


def check_command_exists(command):
    """检查命令是否存在"""
    try:
        if platform.system() == "Windows":
            subprocess.run(
                ['where', command],
                capture_output=True,
                check=True
            )
        else:
            subprocess.run(
                ['which', command],
                capture_output=True,
                check=True
            )
        return True
    except subprocess.CalledProcessError:
        return False


def check_dependencies():
    """检查依赖工具是否安装"""
    print_header("检查依赖工具")

    dependencies = {
        'node': 'Node.js',
        'deno': 'Deno',
        'cargo': 'Rust Cargo'
    }

    all_ok = True
    for cmd, name in dependencies.items():
        if check_command_exists(cmd):
            try:
                result = subprocess.run(
                    [cmd, '--version'],
                    capture_output=True,
                    text=True
                )
                version = result.stdout.strip().split('\n')[0]
                print_success(f"{name}: {version}")
            except:
                print_success(f"{name}: 已安装")
        else:
            print_error(f"{name}: 未安装")
            all_ok = False

    return all_ok


def start_dev_mode():
    """启动开发模式"""
    print_header("启动开发模式")

    # 检查并结束占用端口的进程
    print_info("检查端口占用情况...")
    if not kill_port_process(1420):
        print_error("无法释放端口 1420，请手动处理")
        return False

    # 启动 Tauri 开发服务器
    print_info("正在启动 Tauri 开发服务器...")
    print_warning("按 Ctrl+C 可以停止服务器\n")

    try:
        subprocess.run(['deno', 'task', 'tauri', 'dev'], check=True)
    except subprocess.CalledProcessError as e:
        print_error(f"启动失败: {e}")
        return False
    except KeyboardInterrupt:
        print_info("\n开发服务器已停止")
        return True

    return True


def build_app():
    """构建应用"""
    print_header("构建应用")

    print_info("正在构建应用，这可能需要几分钟...")

    try:
        subprocess.run(['deno', 'task', 'tauri', 'build'], check=True)
        print_success("构建成功！")
        print_info("构建文件位于: src-tauri/target/release/")
        return True
    except subprocess.CalledProcessError as e:
        print_error(f"构建失败: {e}")
        return False


def clean_project():
    """清理项目构建文件"""
    print_header("清理项目")

    dirs_to_clean = [
        'dist',
        'src-tauri/target'
    ]

    total_size = 0
    for dir_path in dirs_to_clean:
        full_path = Path(dir_path)
        if full_path.exists():
            # 计算目录大小
            size = sum(f.stat().st_size for f in full_path.rglob('*') if f.is_file())
            total_size += size

            print_info(f"删除 {dir_path}/ ({size / 1024 / 1024:.2f} MB)")
            shutil.rmtree(full_path)
            print_success(f"已删除 {dir_path}/")
        else:
            print_warning(f"{dir_path}/ 不存在，跳过")

    if total_size > 0:
        print_success(f"清理完成，释放了 {total_size / 1024 / 1024:.2f} MB 空间")
    else:
        print_info("没有需要清理的文件")

    return True


def check_status():
    """检查项目状态"""
    print_header("项目状态")

    # 检查端口
    print(f"{Colors.BOLD}端口状态:{Colors.END}")
    pid = get_port_process(1420)
    if pid:
        print_warning(f"  端口 1420: 被进程 {pid} 占用")
    else:
        print_success(f"  端口 1420: 空闲")

    print()

    # 检查构建目录
    print(f"{Colors.BOLD}构建文件:{Colors.END}")
    build_dirs = {
        'dist': '前端构建输出',
        'src-tauri/target': 'Rust 构建输出'
    }

    for dir_path, description in build_dirs.items():
        full_path = Path(dir_path)
        if full_path.exists():
            size = sum(f.stat().st_size for f in full_path.rglob('*') if f.is_file())
            print_info(f"  {description}: {size / 1024 / 1024:.2f} MB")
        else:
            print_warning(f"  {description}: 不存在")

    print()

    # 检查依赖
    check_dependencies()


def show_menu():
    """显示主菜单"""
    print_header("XDoc-Typora2 管理工具")

    menu_items = [
        ("1", "开发模式", "启动 Tauri 开发服务器"),
        ("2", "打包应用", "构建桌面应用安装包"),
        ("3", "清理项目", "删除构建文件释放空间"),
        ("4", "检查状态", "查看端口和依赖状态"),
        ("0", "退出", "")
    ]

    for num, title, desc in menu_items:
        if desc:
            print(f"  {Colors.BOLD}{num}.{Colors.END} {Colors.GREEN}{title}{Colors.END} - {desc}")
        else:
            print(f"  {Colors.BOLD}{num}.{Colors.END} {Colors.RED}{title}{Colors.END}")

    print()


def main():
    """主函数"""
    # 确保在项目根目录运行
    script_dir = Path(__file__).parent
    os.chdir(script_dir)

    while True:
        show_menu()
        choice = input(f"{Colors.BOLD}请选择操作 [{Colors.GREEN}1-4{Colors.END}{Colors.BOLD}] 或 [{Colors.RED}0{Colors.END}{Colors.BOLD}] 退出: {Colors.END}").strip()

        if choice == '1':
            start_dev_mode()
        elif choice == '2':
            build_app()
        elif choice == '3':
            clean_project()
        elif choice == '4':
            check_status()
        elif choice == '0':
            print_info("再见！")
            sys.exit(0)
        else:
            print_error("无效的选择，请重试")

        # 等待用户按键继续
        if choice != '0':
            input(f"\n{Colors.BOLD}按 Enter 继续...{Colors.END}")


if __name__ == '__main__':
    try:
        main()
    except KeyboardInterrupt:
        print_info("\n\n程序已退出")
        sys.exit(0)
