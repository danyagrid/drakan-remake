#!/usr/bin/env python3
"""Ask a Retrokit MCP server from the command line, over the same JSON-RPC that Claude Code speaks.

Use it to test the servers, or when .mcp.json is not loaded in the current session.

    <py> pipeline/tools/re/mcp_call.py exe workspace_info
    <py> pipeline/tools/re/mcp_call.py exe get_function "{\"functions\": [\"0x00403580\"]}" --out pipeline/tmp/re/f.txt
    <py> pipeline/tools/re/mcp_call.py rfl --list
    <py> pipeline/tools/re/mcp_call.py exe --batch pipeline/tmp/re/calls.json --out pipeline/tmp/re/results.txt

<py> is pipeline/tmp/tools/rkenv/Scripts/python.exe. The first argument is exe, rfl or a workspace folder. A batch file
is a JSON list of [tool, arguments]. Decompiled code belongs to the game's owner: send it to pipeline/tmp/ with --out,
never into git or documentation.
"""
import argparse
import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
SPACES = ROOT / "pipeline" / "tmp" / "reverse-engineering" / "retrokit"
SHORT = {"exe": "drakan_exe_retail_analysis", "rfl": "dragon_rfl_retail_analysis"}


class Server:
    def __init__(self, workspace):
        self.process = subprocess.Popen([sys.executable, str(Path(__file__).with_name("rk.py")), "mcp", str(workspace)],
                                        stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, encoding="utf-8")
        self.number = 0
        self.ask("initialize", {"protocolVersion": "2024-11-05", "capabilities": {},
                                "clientInfo": {"name": "mcp_call", "version": "1"}})
        self.send({"jsonrpc": "2.0", "method": "notifications/initialized"})

    def send(self, message):
        self.process.stdin.write(json.dumps(message) + "\n")
        self.process.stdin.flush()

    def ask(self, method, params):
        self.number += 1
        self.send({"jsonrpc": "2.0", "id": self.number, "method": method, "params": params})
        for line in self.process.stdout:
            if not line.lstrip().startswith("{"):
                continue
            answer = json.loads(line)
            if answer.get("id") == self.number:
                if "error" in answer:
                    raise RuntimeError(answer["error"])
                return answer["result"]
        raise RuntimeError("the server stopped without an answer")

    def tool(self, name, arguments):
        result = self.ask("tools/call", {"name": name, "arguments": arguments})
        return "\n".join(part.get("text", "") for part in result.get("content", []))

    def close(self):
        self.process.stdin.close()
        self.process.wait(20)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("workspace")
    ap.add_argument("tool", nargs="?")
    ap.add_argument("arguments", nargs="?", default="{}")
    ap.add_argument("--list", action="store_true", help="list the server's tools")
    ap.add_argument("--batch", help="JSON file with a list of [tool, arguments]")
    ap.add_argument("--out", help="write the answers here instead of the screen")
    a = ap.parse_args()
    if a.batch:
        calls = json.loads(Path(a.batch).read_text(encoding="utf-8-sig"))
    elif a.tool:
        calls = [[a.tool, json.loads(a.arguments)]]
    elif a.list:
        calls = []
    else:
        ap.error("give a tool, --list or --batch")
    server = Server(SPACES / SHORT[a.workspace] if a.workspace in SHORT else a.workspace)
    try:
        parts = []
        if a.list:
            parts += ["%s: %s" % (t["name"], t["description"].split("\n")[0]) for t in server.ask("tools/list", {})["tools"]]
        for name, arguments in calls:
            parts.append("=== %s %s\n%s" % (name, json.dumps(arguments), server.tool(name, arguments)))
    finally:
        server.close()
    text = "\n".join(parts) + "\n"
    if a.out:
        Path(a.out).parent.mkdir(parents=True, exist_ok=True)
        Path(a.out).write_text(text, encoding="utf-8")
        print("%d characters -> %s" % (len(text), a.out))
    else:
        sys.stdout.reconfigure(encoding="utf-8")
        sys.stdout.write(text)


if __name__ == "__main__":
    main()
