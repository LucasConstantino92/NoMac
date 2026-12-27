@echo off
setlocal DisableDelayedExpansion
node "%~dp0nomac.mjs" xcodebuild %*
