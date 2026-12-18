"""Exercise the CLI against disposable plugin copies and isolated home directories."""

import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest


ROOT = Path(__file__).resolve().parents[1]


class InstallerTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name).resolve()
        self.home = self.root / "test home"
        self.home.mkdir()
        self.target = self.home / ".gemini/config/plugins/ai-team-workflow"
        self.script = self.root / "install.py"
        self.plugin = self.root / "plugin"
        shutil.copyfile(ROOT / "install.py", self.script)
        shutil.copytree(ROOT / "plugin", self.plugin, symlinks=True)
        self.node = self.root / "node"
        self.node.write_text("#!/bin/sh\nexit 1\n")
        self.node.chmod(0o700)

    def cli(self, *args, success=True):
        result = subprocess.run(
            [sys.executable, "-I", str(self.script), *args], cwd=self.root,
            env=dict(os.environ, HOME=str(self.home), PATH=str(self.root)),
            capture_output=True, text=True, timeout=15,
        )
        self.assertEqual(result.returncode == 0, success, result.stdout + result.stderr)
        return result.stdout if success else result.stderr

    def test_preview(self):
        output = self.cli()
        self.assertIn("Dry run", output)
        self.assertIn(str(self.node), output)
        self.assertEqual(list(self.home.iterdir()), [])

    def test_fresh_install_and_refuse_reinstall(self):
        powertools = self.target.parent / "agy-powertools/plugin.json"
        instructions = self.home / ".codex/AGENTS.md"
        for path in (powertools, instructions):
            path.parent.mkdir(parents=True)
            path.write_text("untouched")
        source = self.plugin / "mcp_config.json"
        original = source.read_bytes()
        override = self.root / "custom node"
        self.node.rename(override)
        self.assertIn("uninstall", self.cli("--apply", "--node", str(override)))
        expected = json.loads(original)
        expected["mcpServers"]["team"]["command"] = str(override)
        installed = self.target / "mcp_config.json"
        self.assertEqual(json.loads(installed.read_bytes()), expected)
        self.assertEqual(source.read_bytes(), original)
        self.assertTrue((self.target / "hooks/team_hook.py").is_file())
        installed.write_text("customized")
        self.assertIn("overwrite", self.cli("--apply", "--node", str(override), success=False))
        self.assertEqual(installed.read_text(), "customized")
        self.assertEqual(powertools.read_text(), "untouched")
        self.assertEqual(instructions.read_text(), "untouched")
        self.assertEqual(list(self.target.parent.glob(".ai-team-*")), [])

    def test_refuse_empty_directory_and_dangling_link(self):
        self.target.mkdir(parents=True)
        self.assertIn("overwrite", self.cli("--apply", success=False))
        self.target.rmdir()
        self.target.symlink_to(self.root / "missing")
        self.assertIn("symlink", self.cli("--apply", success=False))
        self.assertTrue(self.target.is_symlink())

    def test_refuse_linked_parent(self):
        redirected = self.root / "redirected"
        redirected.mkdir()
        (self.home / ".gemini").symlink_to(redirected)
        self.assertIn("symlink", self.cli("--apply", success=False))
        self.assertEqual(list(redirected.iterdir()), [])

    def test_refuse_nested_source_symlink(self):
        (self.plugin / "bin/link").symlink_to(self.node)
        self.assertIn("symlink", self.cli("--apply", success=False))
        self.assertEqual(list(self.home.iterdir()), [])

    def test_invalid_node_path(self):
        for path in ("node", str(self.root / "missing"), str(self.script)):
            self.assertIn("--node", self.cli("--node", path, "--apply", success=False))
        self.assertEqual(list(self.home.iterdir()), [])

    def test_invalid_template(self):
        (self.plugin / "mcp_config.json").write_text("{}")
        self.cli("--apply", success=False)
        self.assertEqual(list(self.home.iterdir()), [])


if __name__ == "__main__":
    unittest.main()
