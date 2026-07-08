' Hidden launcher for the EXTRA daytime "matchday" batch during the tournament.
' Catches matches that finished overnight/late so reaction shorts ship faster.
' Triggered by Windows Task Scheduler (WC2026-Shorts-Matchday, daily 09:00,
' starts 2026-06-11). Smaller batch (--count 2) to keep daily volume sensible.
Set sh = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")

projectDir = fso.GetParentFolderName(fso.GetParentFolderName(WScript.ScriptFullName))
node = "C:\Program Files\nodejs\node.exe"

sh.CurrentDirectory = projectDir
logFile = projectDir & "\output\matchday.out.log"

' 0 = hidden window, False = do not wait
sh.Run "cmd /c """"" & node & """ src\orchestrate.mjs --count 2 >> """ & logFile & """ 2>&1""", 0, False
