#!/bin/bash
# 双击这个文件即可启动「Hydrogen」。第一次打开若被 macOS 拦截，
# 请右键 → 打开，或在终端运行：bash start.command
cd "$(dirname "$0")" || exit 1
exec python3 server.py --open
