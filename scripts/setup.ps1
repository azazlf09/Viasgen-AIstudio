param([ValidateSet('official','china','ask')][string]$Source='ask',[switch]$NoLaunch,[switch]$NoShortcut,[switch]$CheckOnly)
$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
$projectRoot=Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $projectRoot
if($CheckOnly){Write-Output 'Viasgen-AI Studio setup syntax OK';exit 0}
if($Source -eq 'ask'){
  Add-Type -AssemblyName System.Windows.Forms
  $choice=[System.Windows.Forms.MessageBox]::Show('是否使用国内下载源？ 是：npmmirror；否：官方源。此步骤仅安装应用依赖，不下载本地 AI 模型。','Viasgen-AI Studio',[System.Windows.Forms.MessageBoxButtons]::YesNoCancel)
  if($choice -eq 'Cancel'){exit 0}
  $Source=if($choice -eq 'Yes'){'china'}else{'official'}
}
try{
  [Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12
  $nodeVersion='24.22.1'
  $expected='d2046d28c2c3dcd211ac5145c0bf30e2047ef9dfb306693c8c6e2eccd8b95fa5'
  $runtime=Join-Path $projectRoot '.runtime'
  $nodeRoot=Join-Path $runtime "node-v$nodeVersion-win-x64"
  $node=Join-Path $nodeRoot 'node.exe'
  if(!(Test-Path -LiteralPath $node)){
    New-Item -ItemType Directory -Force -Path $runtime|Out-Null
    $zip=Join-Path $runtime 'node.zip'
    $base=if($Source -eq 'china'){'https://npmmirror.com/mirrors/node'}else{'https://nodejs.org/dist'}
    Write-Host '正在下载独立 Node.js 运行时…'
    Invoke-WebRequest -UseBasicParsing -Uri "$base/v$nodeVersion/node-v$nodeVersion-win-x64.zip" -OutFile $zip
    if((Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash.ToLower() -ne $expected){throw 'Node.js SHA-256 校验失败，请切换来源重试。'}
    Expand-Archive -LiteralPath $zip -DestinationPath $runtime -Force
  }
  $actual=& $node --version
  if($actual -ne "v$nodeVersion"){throw 'Node.js 运行时版本不匹配。'}
  $env:PATH="$nodeRoot;$env:PATH"
  $npm=Join-Path $nodeRoot 'node_modules/npm/bin/npm-cli.js'
  $registry=if($Source -eq 'china'){'https://registry.npmmirror.com'}else{'https://registry.npmjs.org'}
  $env:ELECTRON_MIRROR=if($Source -eq 'china'){'https://npmmirror.com/mirrors/electron/'}else{'https://github.com/electron/electron/releases/download/'}
  $env:ELECTRON_RUN_AS_NODE=$null
  Write-Host '正在安装应用依赖（不包含 AI 引擎和模型）…'
  & $node $npm install --registry=$registry --no-audit --no-fund
  if($LASTEXITCODE -ne 0){throw '依赖安装失败，请重新运行安装程序重试。'}
  if(!(Test-Path -LiteralPath (Join-Path $projectRoot 'node_modules/electron/dist/electron.exe'))){throw 'Electron 运行时尚未安装完成，请重新运行安装程序。'}
  & $node $npm run build
  if($LASTEXITCODE -ne 0){throw '应用构建失败。'}
  if(!$NoShortcut){
  $shell=New-Object -ComObject WScript.Shell
  $shortcut=$shell.CreateShortcut((Join-Path ([Environment]::GetFolderPath('Desktop')) 'Viasgen-AI Studio.lnk'))
  $shortcut.TargetPath=Join-Path $projectRoot 'Launch.vbs'
  $shortcut.WorkingDirectory=$projectRoot
  $shortcut.IconLocation=Join-Path $projectRoot 'artifacts/studio.ico'
  $shortcut.Save()
  }
  Write-Host '已就绪。打开“设置与连接 → 依赖与安装”选择可选引擎和模型。'
  if(!$NoLaunch){Start-Process -FilePath 'wscript.exe' -ArgumentList ('"'+(Join-Path $projectRoot 'Launch.vbs')+'"') -WindowStyle Hidden}
}catch{
  Write-Host $_.Exception.Message -ForegroundColor Red
  if(!$NoLaunch){Read-Host '按回车关闭，之后可重新运行安装程序重试'}
  exit 1
}
