"""Preview or install a fresh Antigravity AI Team Workflow plugin on macOS."""

import argparse
import ctypes
import json
import os
from pathlib import Path
import shutil
import stat
import sys
import tempfile


SOURCE = Path(__file__).resolve().parent / "plugin"
NAME = "ai-team-workflow"
LOCATION = Path(".gemini/config/plugins") / NAME
ENTRY = "runtime/scripts/external-agent-mcp.mjs"
BUNDLED_NODE = "/Applications/ChatGPT.app/Contents/Resources/node"
UNINSTALL = (f"To uninstall, quit Antigravity, move ~/{LOCATION} out of the "
             "plugins folder, then restart Antigravity. Keep project .team data.")


def find_node(requested):
    node = Path(requested if requested is not None else shutil.which("node") or BUNDLED_NODE)
    if not node.is_absolute() or not node.is_file() or not os.access(node, os.X_OK):
        raise ValueError("Pass --node with the absolute path to an executable Node.js binary.")
    return node


def destination():
    home = Path.home()
    if not home.is_absolute() or not home.is_dir() or home.is_symlink():
        raise ValueError(f"Expected an absolute home directory without a symlink: {home}")
    path = home
    for part in LOCATION.parts:
        path /= part
        if path.is_symlink():
            raise ValueError(f"Refusing destination symlink: {path}")
        if path.exists() and (path == home / LOCATION or not path.is_dir()):
            raise ValueError(f"Already exists, refusing to overwrite: {path}")
    return path


def check_tree(path):
    mode = path.lstat().st_mode
    if stat.S_ISDIR(mode):
        for child in path.iterdir():
            check_tree(child)
    elif not stat.S_ISREG(mode):
        raise ValueError(f"Refusing symlink or special file: {path}")


def config(root, node):
    check_tree(root)
    for relative in (ENTRY, "hooks/team_hook.py", "bin/team.py", "rules/AGENTS.md"):
        if not (root / relative).is_file():
            raise ValueError(f"Missing plugin file: {relative}")
    if json.loads((root / "plugin.json").read_text(encoding="utf-8"))["name"] != NAME:
        raise ValueError("Unexpected plugin name.")
    data = json.loads((root / "mcp_config.json").read_text(encoding="utf-8"))
    server = data["mcpServers"]["team"]
    if server["args"] != ["${PLUGIN_ROOT}/" + ENTRY]:
        raise ValueError("Unexpected MCP entry point.")
    server["command"] = str(node)
    return json.dumps(data, indent=2, ensure_ascii=False) + "\n"


def publish(staged, target):
    # Ordinary rename can silently replace an empty directory created during staging.
    libc = ctypes.CDLL(None, use_errno=True)
    src, dst = os.fsencode(staged), os.fsencode(target)
    if sys.platform == "darwin":
        result = libc.renamex_np(src, dst, 0x4)  # RENAME_EXCL
    elif sys.platform == "linux" and hasattr(libc, "renameat2"):
        result = libc.renameat2(-100, src, -100, dst, 1)  # AT_FDCWD, RENAME_NOREPLACE
    else:
        raise OSError("Exclusive directory rename unavailable on this platform.")
    if result != 0:
        code = ctypes.get_errno()
        raise OSError(code, os.strerror(code), str(target))


def main():
    parser = argparse.ArgumentParser(description=__doc__, epilog=UNINSTALL)
    parser.add_argument("--apply", action="store_true", help="Install after checks. Default is a read-only preview.")
    parser.add_argument("--node", help="Absolute Node.js executable path. Defaults to PATH, then ChatGPT.app.")
    args = parser.parse_args()
    try:
        target = destination()
        node = find_node(args.node)
        config(SOURCE, node)
        print(f"Plugin: {target}\nNode: {node}")
        if not args.apply:
            print("Dry run. No files changed. Add --apply to install.")
            return
        target.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(dir=target.parent, prefix=".ai-team-") as tmp:
            staged = Path(tmp) / NAME
            shutil.copytree(SOURCE, staged, symlinks=True,
                            ignore=shutil.ignore_patterns("__pycache__", "*.pyc", ".DS_Store"))
            rendered = config(staged, node)
            (staged / "mcp_config.json").write_text(rendered, encoding="utf-8")
            if destination() != target:
                raise ValueError("Home directory changed during installation.")
            publish(staged, target)
        print("Installed. Restart Antigravity.")
        print(UNINSTALL)
    except (OSError, ValueError, TypeError, KeyError, shutil.Error) as exc:
        parser.exit(1, f"Installation stopped: {exc}\n")


if __name__ == "__main__":
    main()
