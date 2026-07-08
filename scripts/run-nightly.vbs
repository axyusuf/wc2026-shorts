' Hidden launcher for the nightly World Cup Shorts batch.
' Triggered by Windows Task Scheduler (see register-task.ps1).
Set sh = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")

projectDir = fso.GetParentFolderName(fso.GetParentFolderName(WScript.ScriptFullName))
node = "C:\Program Files\nodejs\node.exe"

sh.CurrentDirectory = projectDir
logFile = projectDir & "\output\nightly.out.log"

' 0 = hidden window, False = do not wait
sh.Run "cmd /c """"" & node & """ src\orchestrate.mjs >> """ & logFile & """ 2>&1""", 0, False
