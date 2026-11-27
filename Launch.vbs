Option Explicit
Dim shell, fso, root, exe
Set shell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
root = fso.GetParentFolderName(WScript.ScriptFullName)
exe = root & "\node_modules\electron\dist\electron.exe"
If Not fso.FileExists(exe) Or Not fso.FileExists(root & "\dist\index.html") Then
  shell.Run "powershell.exe -NoProfile -ExecutionPolicy Bypass -File " & Chr(34) & root & "\scripts\setup.ps1" & Chr(34), 1, False
  WScript.Quit 0
End If
shell.Environment("PROCESS").Remove "ELECTRON_RUN_AS_NODE"
shell.CurrentDirectory = root
shell.Run Chr(34) & exe & Chr(34) & " " & Chr(34) & root & Chr(34), 1, False
