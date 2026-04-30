# Durata Estimator Windows Setup

1. Open PowerShell
2. `cd "C:\Users\baird\Documents\Codex\2026-04-29\i-want-you-to-help-me"`
3. `rmdir /s /q .next`
4. `cmd /c "node node_modules\next\dist\bin\next dev"`

Do not use `npm`, `npm.cmd`, or `.\node_modules\.bin\next.cmd` on this machine because they have caused `Access is denied` issues.

Use the direct node command above.
