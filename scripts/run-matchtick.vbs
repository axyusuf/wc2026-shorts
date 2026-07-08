' Hidden launcher for the World Cup matchday watcher tick.
' Triggered every ~30 min by Windows Task Scheduler (see register-matchday.ps1).
' Most ticks do nothing (cheap); a tick only produces a short when a match's
' fire time has passed and it hasn't been reacted to yet.
Set sh = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")

projectDir = fso.GetParentFolderName(fso.GetParentFolderName(WScript.ScriptFullName))
node = "C:\Program Files\nodejs\node.exe"

sh.CurrentDirectory = projectDir
logFile = projectDir & "\output\matchtick.out.log"

' 0 = hidden window, False = do not wait
sh.Run "cmd /c """"" & node & """ scripts\matchday-tick.mjs >> """ & logFile & """ 2>&1""", 0, False
