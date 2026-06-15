@echo off
cd /d D:\codex-workspace\myteacher
npm.cmd run dev:renderer -- --host 127.0.0.1 >> build\ui-review-logs\dev-renderer.out.log 2>> build\ui-review-logs\dev-renderer.err.log
